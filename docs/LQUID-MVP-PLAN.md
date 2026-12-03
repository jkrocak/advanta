# LQUID MVP plan (one page)

Updated 2026-12-02: three locked strategies in forward paper trading side by side.

Goal: see [BUSINESS-GOAL.md](BUSINESS-GOAL.md) — make profit on trades by finding an edge and magnifying it.
Mode: **paper only** (`TRADING_MODE=paper`, live trading not built). Single user.

## How we judge the strategies
- **No backtest-driven design.** Every rule set comes from published, well-known work and is locked.
  No parameter tuning on historical data.
- **Three strategies run side by side in forward paper trading**, each in its own $10,000 paper
  account with identical risk rails. Live results (win rate, average R, total R, drawdown) are the only
  scorecard, shown side by side on Overview and Strategies. All accounts start 2026-12-02.
- **Headline: `pullback_rsi2@1.0.0`** (Jeremy prefers high-percentage trades).
- History was used once per rule set, only as a sanity replay to confirm the rules fire at a sane rate.
  Counts only, no P&L, never used to tune:
  - `base_breakout@1.0.0`: 2017–2026, 88 stocks → 1,212 signals (~1.5 per stock-year; every year had signals).
  - `pullback_rsi2@1.0.0`: 2017–2026, 85 stocks → 4,462 signals (~5.7 per stock-year, 2.3% of stock-days;
    1,304 days with ≥1 signal, max 44 on one day; every year and every stock had signals).
  - `pead@1.0.0`: no replay (free earnings history is not available in bulk; checked with unit tests only).
- Rule changes ship as a **new version**. Every order/position records `strategyId@version`, so an A/B
  of two versions can be added later (not built now).

## Shared risk rails (all three)
| | Rule (locked) |
|---|---|
| Account | own paper sub-account per strategy, $10,000 start, long only, no leverage |
| Entry fill | next session's open (no same-bar fills) |
| Sizing | risk 0.5% of equity per trade with an 8% stop → ~6.25% of equity per position |
| Caps | ≤15% of equity per stock, ≥20% cash, 1 position per stock per account |
| Drawdown | pause new entries at −10% from high-water mark until Jeremy reviews |
| Costs | 0.05% slippage per side; gap through the stop fills at the open; stop beats target on the same bar |

## Strategy A (headline): `pullback_rsi2@1.0.0` — RSI(2) pullback in an uptrend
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
- Universe: ALAB + 84 liquid US stocks across sectors, including weak names (INTC, PYPL, PTON …).

## Modules
- **Kept**: NestJS auth/users, Mongo (Atlas), Vue shell, lquid login/register.
- **Removed** (tag `legacy-thesis-mvp` keeps them): thesis, chat/Claude, Binance market data and
  crypto paper trading, overlays, real trades, scratchpad, DCA, alerts, dashboard, global memory, Redis.
- **New** `server/src/lquid`: `core/` (indicators, phase, locked strategy config, fixed stop/target
  stepping, scorecard — pure functions with tests), data service, analysis/screener, paper engine
  (append-only ledger, equity snapshots), daily scheduler (Mongo-recorded, runs after 17:00 ET weekdays).
- **UI**: Overview (headline scorecard, side-by-side comparison, next-open signals for all three,
  ALAB read with all three checklists), Stocks (screener: rules met / signal per strategy, RSI(2),
  last earnings), stock detail, Strategies (three locked rule sets + sources + comparison), Paper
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
stop checks; live trading only with Jeremy's explicit approval.
