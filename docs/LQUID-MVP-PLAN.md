# LQUID MVP plan (one page)

Updated 2026-12-03: one shared $10,000 paper portfolio ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md), `portfolio_alloc@1.0.0`). Every locked strategy is a sleeve of it: six daily sleeves and the 1h / 4h range rungs. A news filter (news_v1) applies to entries.

Goal: see [BUSINESS-GOAL.md](BUSINESS-GOAL.md) — make profit on trades by finding an edge and magnifying it.
Related docs: [LQUID-UX-FEATURES.md](LQUID-UX-FEATURES.md), [RANGE-REVERSION-SPEC.md](RANGE-REVERSION-SPEC.md) (draft), [CIPHER-V1.1-PROPOSAL.md](CIPHER-V1.1-PROPOSAL.md) (proposal), [LQUID-PHASE-MODEL-SPEC.md](LQUID-PHASE-MODEL-SPEC.md) (draft, display only), [LQUID-TIMEFRAME-LADDER.md](LQUID-TIMEFRAME-LADDER.md) (exploration), [UNIVERSE.md](UNIVERSE.md).
Mode: **paper only** (`TRADING_MODE=paper`, live trading not built). Single user.

## How we judge the strategies
- **No backtest-driven design.** Every rule set comes from published, well-known work and is locked.
  No parameter tuning on historical data.
- **The registered strategies run in forward paper trading as sleeves of ONE shared $10,000 portfolio**
  (since 2026-12-03, t2327u; before that each had its own $10,000 account, now archived read-only with no trades).
  Per-sleeve results (P&L, win rate, average R, money in use, skipped signals) are the scorecard, shown on
  Overview → Details and on Strategies. The portfolio starts on the 2026-12-02 close.
- There is no headline strategy any more: the headline is the portfolio itself.
- History was used once per rule set, only as a sanity replay to confirm the rules fire at a sane rate.
  Counts only, no P&L, never used to tune:
  - `base_breakout@1.0.0`: 2017–2026, 88 stocks → 1,212 signals (~1.5 per stock-year; every year had signals).
  - `pullback_rsi2@1.0.0`: 2017–2026, 85 stocks → 4,462 signals (~5.7 per stock-year, 2.3% of stock-days;
    1,304 days with ≥1 signal, max 44 on one day; every year and every stock had signals).
  - `cipher_confluence@1.0.0`: 2017–2026, 85 stocks → 73 signals (0.09 per stock-year, ~7 per year across
    the universe, 0.5% of daily green dots; max 2 on one day; 2018–2026 each 5–14; 41 of 85 stocks fired).
    The daily sequence alone matched 688 green dots; the monthly/weekly confluence filters cut that to 73.
  - `pead@1.0.0`: no replay (free earnings history is not available in bulk; checked with unit tests only).
  - 2026-12-03 (t2335u): one counts-only replay of every rule set on the 250-stock universe, 2024-12-02 → 2026-12-02. Results are in [OPPORTUNITY-AUDIT.md](OPPORTUNITY-AUDIT.md). Pullback fired on 88% of sessions; Cipher 1.1 fired about twice a year.
- **New sleeves (2026-12-03, forward from that close):**
  - `double7_pullback@1.0.0`: Connors & Alvarez, "Double 7s".
  - `high52_momentum@1.0.0`: George & Hwang, 52-week high.
  - Both are portfolio sleeves under the same caps. Their rules are in `core/strategies.ts` and the audit doc.
- **history_gate@1.0.0:** Cipher-family signals on stocks with under 2 years of history are vetoed as low confidence and never traded.
- Rule changes ship as a **new version**. Every order/position records `strategyId@version`, so an A/B
  of two versions can be added later (not built now).

## Shared risk rails (all registered strategies)
| | Rule (locked) |
|---|---|
| Account | one shared $10,000 paper portfolio; each strategy is a sleeve (portfolio_alloc@1.0.0); long only, no leverage |
| Entry fill | next session's open (no same-bar fills) |
| Sizing | risk 0.5% of equity per trade with an 8% stop (wants ~6.25%), capped at **5% of equity per trade** |
| Caps | ≤20% of equity per strategy sleeve, ≥20% cash (≤80% in trades), ≤4% total open risk, ≤15% per stock across sleeves, 1 position per stock per sleeve; the 1h / 4h sleeves ≤15% together |
| Drawdown | pause new entries at −10% from the portfolio high-water mark until Jeremy reviews |
| Costs | 0.05% slippage per side; gap through the stop fills at the open; stop beats target on the same bar |

## Strategy A: `pullback_rsi2@1.0.0` — RSI(2) pullback in an uptrend
Source: Larry Connors & Cesar Alvarez, *Short Term Trading Strategies That Work* (2008), "The 2-Period RSI".

| | Rule (locked) |
|---|---|
| Trend | close > 200-day SMA |
| Trigger | 2-period RSI (Wilder) closes below 5 |
| Liquidity | close > $5 |
| Entry | next open (book buys at the close) |
| Exit | sell at next open after a close above the 5-day SMA (book rule) |
| Time stop | sell at next open after 7 sessions held (project rail; book has none) |
| Stop | 8% below fill (project rail; the book tests without stops) |

## Strategy B: `pead@1.0.0` — post-earnings announcement drift
Sources: Ball & Brown (1968); Bernard & Thomas (1989, 1990) — drift after an earnings surprise lasts
~60 trading days; Chan, Jegadeesh & Lakonishok (1996) — drift is strongest when both the surprise and
the 2-day announcement return (vs. market) are positive. Volume and uptrend filters are from Jeremy's
brief, fixed a priori.

| | Rule (locked) |
|---|---|
| Surprise | reported EPS > consensus EPS estimate (no estimate on file → no trade) |
| Reaction | 2-day window: k = first session on/after the report date, so the window close[k−1]→close[k+1] contains the reaction for both pre-market and after-hours reports; stock return close[k−1]→close[k+1] minus SPY over the same window > 0 |
| Volume | max(volume[k], volume[k+1]) ≥ 1.5× 50-day average |
| Trend | close[k+1] > 200-day SMA |
| Entry | next open after the window (k+2) |
| Exit | 60-session time stop (Bernard & Thomas drift horizon); 8% stop |

## Strategy D: `cipher_confluence@1.0.0` — Market Cipher B-style confluence, monthly / weekly / daily
Modeled on Market Cipher B as Jeremy reads it ("every piece looking together… weekly, monthly, daily";
"a red wave with a green dot underneath it that's early, then it dips more, then the red wave starts to
transition up, and you see another green dot or two"). Market Cipher is closed source; nothing is copied.
Built only from open-source equivalents:

| Piece | Definition (locked) | Source |
|---|---|---|
| WaveTrend | ap = (H+L+C)/3; esa = EMA(ap,10); d = EMA(abs(ap−esa),10); ci = (ap−esa)/(0.015·d); wt1 = EMA(ci,21); wt2 = SMA(wt1,4); OB 53/60, OS −53/−60. EMAs seeded with the SMA of the first N values | LazyBear, "WaveTrend Oscillator [WT]", TradingView open source |
| Money-flow wave | mf = SMA(((C−O)/(H−L))·150, 60) − 2.5 (H = L counts as 0); green wave mf > 0, red wave mf < 0 | "RSI+MFI Area" in VuManChu Cipher B + Divergences, TradingView open source |
| "VWAP" | wt1 − wt2 (shown, not a rule) | VuManChu Cipher B |
| Dots | green = wt1 crosses above wt2; red = wt1 crosses below wt2 | WaveTrend crosses, as in both scripts |
| Weekly / monthly | resampled from daily bars; the current week/month is the partial bar as of that close (no look-ahead) | — |

Entry (all at the daily close; buy next open):
1. Monthly WaveTrend not bearish: wt1 > wt2, or wt1 rising with the previous wt1 ≤ −53. Skipped (shown
   n/a) when the stock has < 40 months of history (monthly WaveTrend needs ~39 months to warm up).
2. Weekly WaveTrend not bearish (same test).
3. Weekly money flow > 0 or rising vs. the prior week.
4. Daily: an earlier green dot A within the last 30 sessions with mf < 0 (red wave) and wt1 < 0.
5. Daily: price dipped further — min low over (A, today] < min low over [A−10, A].
6. Daily: WaveTrend higher low — min wt1 over (A, today] > min wt1 over [A−10, A] (bullish divergence).
7. Daily: money flow turning up — mf today > mf yesterday and > mf at A.
8. Daily: a green dot today.
(4–7 may use any qualifying earlier dot in the window.)

Exit (sell next open unless stopped): red dot with wt2 ≥ 53; or bearish divergence = red dot today, an
earlier red dot R within 30 sessions with wt1 > 0, max high over (R, today] > max high over [R−10, R] and
max wt1 over (R, today] < max wt1 over [R−10, R]; 8% protective stop; 60-session time limit (project rail).

## Strategy C: `base_breakout@1.0.0` — flat-base breakout on volume
Source: William J. O'Neil, *How to Make Money in Stocks* (CAN SLIM: flat base ≥5 weeks, ≤~15% deep,
buy on pivot breakout with volume ≥40–50% above average, buy ≤5% past pivot, 7–8% loss cut,
take gains at 20–25%, only buy in a market uptrend); trend filter as in Mark Minervini's
Trend Template (*Trade Like a Stock Market Wizard*).

| | Rule (locked) |
|---|---|
| Market filter | SPY close > its 200-day SMA |
| Stock trend | close > SMA50 and SMA50 > SMA200 |
| Base | prior 25 trading days (~5 weeks); (high − low) / high ≤ 15%; base high = pivot |
| Trigger | today's close > pivot, yesterday's close ≤ pivot, volume ≥ 1.4× 50-day average |
| Entry | next session's open, only if open ≤ pivot × 1.05 (else skip) |
| Stop | 8% below the fill (gap through stop fills at the open) |
| Target | 20% above the fill (if stop and target touch the same day, count the stop) |

Why: Jeremy's case (ALAB) is a base/accumulation question; a breakout from a tight base on
volume is the classic, documented way to act on accumulation with a defined stop and fixed % risk.
The phase read (accumulation / markup / distribution / markdown) is shown for context only; it does
not change the rules.


> Record-only headline direction scores (bullish / bearish / neutral per headline, daily roll-up, bullish streak) live in [LQUID-NEWS-SENTIMENT.md](LQUID-NEWS-SENTIMENT.md). They feed nothing.

## News layer `news_v1@1.2.0` — a filter and recorded context, not a strategy
Code: `server/src/lquid/core/news.ts` (pure rules, unit-tested), `news.service.ts` (fetch + cache). Changes: [1.1 holder sales](NEWS-CLASSIFIER-1.1.md), [1.2 exact company and diluted EPS](NEWS-CLASSIFIER-1.2.md).

**Sources (free, real; status of each shown in the app; a failing source is reported, never filled in):**
| Source | What | Status at go-live (2026-12-02) |
|---|---|---|
| Nasdaq RSS `nasdaq.com/feed/rssoutbound?symbol=X` | latest ~15 headlines per stock with time, outlet and ticker tags | works |
| Google News RSS search `"<company>" (<TICKER> OR stock OR shares)` | multi-outlet headlines; history backfill 3 stocks per 10-min tick (one 50-day query, seven 7-day windows only if it hits the 100-item cap, 2 s apart), then last 3 days in the daily run | works, but rate-limits bursts (HTTP 429 on the first full backfill; now paced) |
| SEC EDGAR `data.sec.gov/submissions/CIK….json` | 8-K (item codes), Form 144, S-1/S-3/424B filings; UA from `SEC_USER_AGENT` (default `LQUID research admin@lquid.ai`) | works |
| Yahoo Finance search API | headlines | **works since Dec 8, 2026.** Before that it stored 0 headlines ever: Yahoo answers HTTP 429 to the Chrome-style User-Agent the news layer sent (12/12 calls 429), and 200 to the plain `Mozilla/5.0 (lquid research)` UA the Yahoo chart provider already used (12/12 200), so the news call now uses that UA. Fetched 4 stocks per 10-minute tick (rolling top-up, stalest first, 30 min cooldown after a 429); the nightly skips a stock fetched in the last 6 h |
| Alpaca news (Benzinga) | headlines | used automatically when `ALPACA_PAPER_KEY/SECRET` are set |
| Nasdaq quote summary | market cap (weekly cache) | works |
Politeness: one stock at a time, ≥350 ms between calls (1.5–2 s for Google), a source returning 401/403 is skipped for the rest of the run (since Dec 8, 2026, a 429 from Nasdaq, SEC, Yahoo or Alpaca is retried twice with backoff, then that source pauses for 25 stocks and probes again, stopping after 3 pauses; Google has its own backoff, `news-backoff.ts`); everything is cached in Mongo (`lq_news`, `lq_companies`, `lq_news_status`).

**Per stock per session (window = after the close 3 sessions back through the evaluation time, so after-close news counts for a next-open buy):**
1. Headlines, deduped: same story = title-token Jaccard ≥ 0.5 within 48 h, or same event category (offering, legal, guidance cut/raise, downgrade/upgrade, earnings) within 48 h. Distinct outlets per story are counted. Market round-ups tagged with > 5 tickers are context only. Google headlines must name the company (first word of its SEC name) or tag the ticker explicitly ("(SNAP)", "$SNAP", "NYSE:SNAP").
2. News volume = distinct stories per session in the window ÷ the stock's own average over the prior 30 sessions (averaged over the sessions actually covered; n/a until ≥ 20 are stored).
3. Category by keyword rules, first match wins: law-firm solicitation → fund position change → insider → offering/dilution → holder share sale (a person or fund selling shares it owns: insider, never a veto; since 1.1.0) → legal/regulatory/SEC → guidance cut → downgrade → guidance raise → upgrade → earnings → M&A → product → other. Analyst headlines where the company is the broker ("… cut by JPMorgan") are "other" for that company. SEC 8-K item codes map directly (2.02 earnings, 3.02 equity sale = offering, 1.03/1.05/3.01/4.02 legal, 2.01/5.01 M&A).
4. Sentiment = (positive − negative words) ÷ (positive + negative) per headline from a small finance lexicon (inspired by Loughran & McDonald 2011); averaged per story and over the window. No ML.
5. Price vs. news: day move and gap in % and in ATR(14) units; move since the first bad story in ATR units.
   - **Heavy bad news** = a bad-category story carried by ≥ 2 outlets, or news volume ≥ 2× normal.
   - **Absorption** = heavy bad news, at least one session traded after the latest bad story, and the move since the first bad story is better than −1 ATR.
   - **Big drop on minor news** = day move ≤ −2 ATR with no bad story and volume < 1.5× normal (flag only).
   - **Big move on news** = |day move| ≥ 2 ATR with bad news or volume ≥ 2× normal (flag only).
6. Size/liquidity: market cap (Nasdaq; mega ≥ $200B, large ≥ $10B, mid ≥ $2B, small ≥ $300M, micro) and 50-day average dollar volume.

**Rules v1 (locked):**
- Pullback, cipher and breakout: a new buy signal is **vetoed** (order status `vetoed`, reason logged) if any bad-category story (offering/dilution, legal/regulatory/SEC, guidance cut, analyst downgrade) is in the window, **unless absorption holds** (then the buy proceeds and the absorption is logged).
- PEAD: no change to entries; each order records whether news confirms (window sentiment > 0 and no bad story).
- Every order stores the full news snapshot at signal time; positions copy it at entry and add one at exit, so live results can later be split by news state. No backtest numbers.
- Known limits: keyword rules misread some headlines (e.g. "bankrupt" in a quote); Google caps each query at 100 items, so counts for heavily covered names are a floor.

## Data
- Daily bars, split-adjusted, 10 years, from Yahoo's public chart endpoint (no key) until Alpaca
  paper keys exist; then Alpaca market data (`ALPACA_PAPER_KEY`, `ALPACA_PAPER_SECRET`,
  `ALPACA_DATA_FEED`) with Yahoo as fallback. Cached in Mongo (`lq_daily_bars`).
- Only completed sessions are used (today counts after 16:30 ET). No fill without that day's bar.
- Data guard: a >3× day-over-day jump rejects the series (ticker change / unadjusted split).
- Earnings (strategy B): Nasdaq's public earnings calendar,
  `https://api.nasdaq.com/api/calendar/earnings?date=YYYY-MM-DD` (free, no key): per report date the
  symbol, timing (pre-market / after-hours / not supplied), reported EPS, consensus EPS forecast and
  surprise %. Refreshed every run for the last 21 days (fills in actuals posted late) and stored in
  `lq_earnings`. Real data only; nothing is estimated. Only reports from go-live onward matter for
  forward trading, so no history backfill is needed.
- Universe: `universe_v1`, 250 stocks (the original 85 incl. ALAB + 165 liquid S&P 500 / Nasdaq-100 names), locked and versioned — sources, screen rules (price ≥ $10, 50-day $ volume ≥ $50M, ≥ 252 bars) and the list are in [UNIVERSE.md](UNIVERSE.md). Added names can signal from 2026-12-03 on only. The sanity-replay counts above are for the original 85.

## Modules
- **Kept**: NestJS auth/users, Mongo (Atlas), Vue shell, lquid login/register.
- **Removed** (tag `legacy-thesis-mvp` keeps them): thesis, chat/Claude, Binance market data and
  crypto paper trading, overlays, real trades, scratchpad, DCA, alerts, dashboard, global memory, Redis.
- **New** `server/src/lquid`: `core/` (indicators, phase, locked strategy config, fixed stop/target
  stepping, scorecard — pure functions with tests), data service, analysis/screener, paper engine
  (append-only ledger, equity snapshots), daily scheduler (Mongo-recorded, runs after 17:00 ET weekdays).
- **UI**: Overview (headline scorecard, side-by-side comparison, next-open signals for every account,
  ALAB read with every checklist; cipher pieces grouped monthly / weekly / daily with daily and weekly
  WaveTrend + money-flow charts), Stocks (screener: rules met / signal per strategy, RSI(2),
  last earnings), stock detail, Strategies (the locked rule sets + sources + comparison), Paper
  trading (account picker; positions, orders, closed trades, ledger per account).

## MVP definition of done
1. Deployed at lquid.ai behind the gate; register/login works; Jeremy's account untouched.
2. Daily job runs on its own after the close, refreshes bars, advances the paper account, re-screens.
3. Every number on screen traces to stored bars or ledger rows.
4. ALAB read visible with the exact rule checklist.
5. Unit tests pass; client type-checks and builds.
6. Only ask of Jeremy: Alpaca paper keys in `server/.env` (optional for MVP — Yahoo works without).

## Later (not now)
Alpaca paper order routing behind the same broker seam; A/B of two versions of one strategy; intraday
stop checks (see [LQUID-TIMEFRAME-LADDER.md](LQUID-TIMEFRAME-LADDER.md)); live trading only with Jeremy's explicit approval.
