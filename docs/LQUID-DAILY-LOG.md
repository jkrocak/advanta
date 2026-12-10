# LQUID daily log

Dated entries, newest first, in Central Time (CT). Each entry covers what was built or changed, what the paper accounts did, what looked wrong, and what is next. A review routine appends here about every 4 hours. Paper trading only; nothing here is advice.

## 2026-12-03 12:20 CT: Dashboard = Live Floor (v3)

- Jeremy t2359u/t2360u. The Live Floor is now the dashboard at `/` (`/live` redirects). The old Overview page moved into the Portfolio details drill-down, with every item kept. The Live nav entry was removed.
- KPIs are in the header and left of the drop. Sector bars from `GET /lquid/sectors/live` sit right of the drop (Nasdaq quote-summary sector already stored in `lq_companies`, 250/250).
- Teardrop clock every 5 min. It splashes to the strategies that produced new buys only when there are new ones; otherwise it lands quietly. Bought cards slide into trades (no river). The detail pops out beside the card. Paging repeat bug fixed. News drops now sit on the card's top corner. Feed shows direction, company name, and sector.
- Verified with Playwright at 1920×1080 and on a phone against the real API: no scroll, no console errors, 11 model tests pass.

## 2026-12-03 11:50 CT: Live Floor v2 shipped (7629077, c0a8c6f)

- Increment 1 (server + client): Waiting cards with ring, strategy dot, timeframe, name, price, and sparkline on the left, trades on the right, and paging by importance with pins. A river replaces the ticker. A top-down news feed collapses into news droplets on cards. Cards, droplets, and headlines expand in place (Jeremy t2354u: no drawers). `news/live` now returns the newest 12 per stock with scored rows first, plus company names.
- Increment 2 (client): water-drip sound cues (muted by default, Enable sound, volume, remembered) and pop-ups for real fills and closes, with labelled TEST demos. Also: opaque expansion, title-case names, a feed spacing fix, and a phone header fix.
- Verified with Playwright at 1920×1080 and on a phone: no scroll, no console errors, 10 model tests pass.
- Next: mini candles with the trigger line, a market mood strip, closed trades flowing out the right end of the river, and a richer drip hang.

## 2026-12-03 11:30 CT: Live Floor v1 shipped at /live (cbadc77)

- **What:** an always-on, read-only view for a tablet or TV (Jeremy t2349u). A "Live" entry is now in the navigation. There is no new trading logic and no orders.
- **Real data:** `/lquid/provisional` drives the Waiting list, the strategy nodes and the check clock. `/lquid/portfolio` drives the pending orders, open trades, invested vs cash and the events. Times show in the viewer's zone.
- **Droplet clock:**
  - In market hours it fills from the last finished check to the next one (the 15-minute slot plus the usual finish lag).
  - It hangs heavy until fresh results land (at most 6 minutes), then detaches and falls with gravity, a pinch-off satellite and a stretch.
  - On impact: a crown and ripples, plus ballistic satellite drops that hit the Waiting items added by that check.
  - Off hours it drips slowly between session milestones (9:30, 9:45, 16:00 and 17:00 ET).
- **Other parts:**
  - A council of strategy nodes; lit nodes show how many likely signals they have, plus a sleeve-usage ring.
  - In trades cards with a sparkline and a stop→target bar.
  - A ticker of recent events, where a new trade drips in from the Waiting list.
  - A narration line and the invested vs cash bar with the cap.
- **Screen:** full screen, wake lock, paused when hidden, about 30 fps when calm, and reduced motion respected. `?preview=1` compresses the cycle to 26 seconds for review and labels itself.
- **Next (v2, per t2351u–t2353u):** potential buys on the left and trades on the right as richer auto-paging cards, a river along the bottom instead of the ticker, and news flowing top-down that collapses into news droplets on the stock cards.

## 2026-12-03 11:25 CT: anchor/trigger spec — weekly VWAP thrust (t2348u)

- **Spec only:** [ANCHOR-TRIGGER-SPEC.md](ANCHOR-TRIGGER-SPEC.md) adds W7, a scored "VWAP thrust" (yellow VWAP crosses above zero, then a second larger peak after a pullback, both lines turning up). Checked on stored TGT weeks: the small-then-larger pattern is present in spring–summer 2025 (peaks +4.9 on 05-16 and +12.6 on 07-11), but the larger spike comes after the 06-06 daily trigger. Nothing built, nothing fitted.

## 2026-12-03 11:20 CT: anchor/trigger spec — yellow is VWAP, trigger may be daily or 4h (bf61125 follow-up)

- **t2347u, spec only:** [ANCHOR-TRIGGER-SPEC.md](ANCHOR-TRIGGER-SPEC.md) now uses yellow = WaveTrend VWAP (`wt1 − wt2`); money flow stays its own line; the lower panel is read as a whole. A trigger may fire on the daily or, earlier, on the 4h when the weekly anchor and daily direction already agree; first fill wins, no second trade on the same anchor. Second TGT example (2025-06-06 daily trigger; 4h history does not go back that far). Nothing built, nothing fitted.

## 2026-12-03 11:15 CT: UX tightening (fe1e94f), record-only news direction capture (ef96606, 19592a8), anchor/trigger spec (docs only)

- **UX (t2341u):** Waiting view opens with Last checked and Next check tiles (live countdown); the explanatory text is gone. Rows are tiles: status icon, one muted sleeve dot, timeframe chip, price, sparkline, closeness bar, short reason chip. Times are UTC in the DB and API and converted in the browser (`toLocaleTimeString` with the viewer's zone; no CT or ET labels). Palette: neutral base, one muted dot per strategy, green and red only for real gain/loss or good/bad state. Stocks has phone tiles and no footer text (moved behind "About this list"); Strategies are compact tiles with the rules behind a tap and the limits as chips; Overview "What happened" uses icons. Fixed a 4 px sideways scroll on the phone Stocks chip row. Tests 183 pass; no console errors at 1440 and 390.
- **News direction capture (t2343u), record only:** `sentiment_dir@1.0.0` scores each headline bullish / bearish / neutral (price direction, not tone) into `lq_news_sentiment` (raw headline, source, UTC publish and first-seen time, score, method, rule hits). Per-stock headlines come from the news cache the existing polite job fills (Nasdaq RSS: 250/250 ok; Google News history: partial, 429s respected). Market series from MarketWatch Top Stories and Markets RSS. Not usable: Yahoo news (429 on all 250), CNBC RSS (403 from the server), Nasdaq Markets RSS (timeouts from the server), MarketWatch MarketPulse (stale, 2025 dates). Daily roll-up and 14/28-day bullish streak are computed on read (`GET /api/lquid/sentiment`), reproducible as-of. Job: a 3-hour gated pass plus one after the nightly news refresh. Nothing reads it to trade (a test checks that). Docs: [LQUID-NEWS-SENTIMENT.md](LQUID-NEWS-SENTIMENT.md).
- **First load (2026-12-03):** 45,001 rows (cache backfill, all `phase = backfill`; forward rows start at 17:30 UTC). 174 of 250 stocks had a headline on the day (611 headlines: 57 bullish, 32 bearish, 522 neutral), 250 of 250 in the last 28 days; market series 60 headlines.
- **Spec only:** [ANCHOR-TRIGGER-SPEC.md](ANCHOR-TRIGGER-SPEC.md) (Jeremy's weekly anchor wave and daily trigger wave). Nothing built, nothing backtested for tuning; for review.

## 2026-12-03 10:35 CT: provisional watch on the waiting list (06a3556)

- **Request (Jeremy, t2339u, t2340u):**
  - Show what is likely to signal during the day, keep it until the next morning, then show what actually went through.
  - Use one clear rule per timeframe.
- **Built:** provisional_watch@1.0.0.
  - **How it reads:**
    - Every 15 minutes from 09:45 to 15:59 ET (8:45–2:59 CT), it fetches batch quotes for SPY and the 250 stocks. That is 13 Yahoo calls of 20 symbols, 1 s apart, cached for 5 minutes, with a back-off on 429.
    - It uses the price now as a provisional close and re-checks the same entry conditions for every daily strategy and for the 1h / 4h range sleeves (the forming bar).
    - It skips when the market is closed or the quotes are not from today.
  - **Rows go on the waiting list:**
    - **Likely (provisional):** all conditions are met right now.
    - **Confirmed:** the nightly run, or the bar close for 1h / 4h, created the real order.
    - **Didn't confirm:** with the condition that failed at the close.
  - **Clear rule per timeframe** (`WATCH_TF`):
    - Daily rows move to **Yesterday** at the next session morning, at the first step at or after 09:25 ET (8:25 CT).
    - 1h / 4h rows move to **Last bar** once the next bar of their timeframe is processed.
    - Weekly is configured but inactive: no weekly strategy exists yet.
  - **The Yesterday section shows the outcome:** filled at the next open at $X, skipped by which limit, or didn't confirm.
  - **Log:** `lq_provisional_signals` has the timeframe, strategy, stock, bar, first and last seen, confirmed, filled, skip reason and why it missed. It also records real signals the watch never saw.
    - The match rate is shown on the page. It is record only; nothing is tuned on it.
  - **Provisional rows never create orders:**
    - The service only reads orders and positions.
    - A test runs a watch step against read-only models and fails on any write.
  - **Overview:** "Waiting: N likely (provisional), M confirmed" links to the list.
- **Approximations (documented):**
  - The provisional daily open is today's first 1h bar open.
  - The forming 1h bar's open is the last 1h close, and its volume is today's volume minus the completed hours.
  - Volume-based conditions such as breakout volume therefore read low early in the day.
- **First live step:** 11:15 ET today. It read 251 quotes in about 60 s and found 28 likely rows, mostly the new Double 7s and 52-week-high sleeves, plus a Breakout (BIIB) and a Cipher 1.0 (TGT).
- **First full test:**
  - Tonight's nightly run settles them as Confirmed or Didn't confirm.
  - The 09:25 ET step tomorrow (8:25 CT) moves them to Yesterday.
  - Fills and skips show after tomorrow night's run.
- **Not built:** the late-day 3:50 PM paper-buy variant. Not asked for.

## 2026-12-03 09:55 CT: Stocks list rebuilt around the closest strategy; "are there really no close strategies?" audit; two new sleeves (fb0757a, 7238df4, 9448762, docs)

- **Request (Jeremy, t2335u):**
  - Show one closest strategy, not all of them.
  - Fix the random-looking order, with a Top 10 first.
  - Review whether we are focused on something unrealistic.
- **Stocks page:**
  - One **Strategy** chip, e.g. "Cipher 1.1 8/9" or "In trade · Pullback".
  - Tap the chip for every strategy's score and what is missing.
  - **Top 10** by default (in a trade, then closest), with an **All** view (A–Z) and **Closest / A–Z** sort.
  - Filters, saved views and CSV export are kept. A **<2y** low-confidence flag is shown.
  - Details: [LQUID-UX-FEATURES.md](LQUID-UX-FEATURES.md) §8.
- **Audit:** [OPPORTUNITY-AUDIT.md](OPPORTUNITY-AUDIT.md).
  - **The Cipher 1.1 "9/10" stocks** (LCID, RDDT, CRWV) had all already printed their green dot 2–5 sessions earlier, so none is about to signal.
    - LCID and CRWV fully matched on 11-30, before the forward start.
    - Only CRWV is young (1.7 years). RDDT is 2.7 and LCID is 6.2.
  - **Counts-only replay over 2 years and 250 stocks:**
    - Pullback fires on 88% of sessions and breakout on 50%.
    - Cipher 1.1 fires about 2 times a year.
    - Zero signals on 12-02 was an ordinary quiet day, not a structural problem.
    - PEAD waits for January earnings: the calendar is collected forward, and only 41 reports are on file.
- **Added:**
  - **history_gate@1.0.0:** Cipher signals on stocks under 2 years old are vetoed as low confidence.
  - **New sleeves**, forward from the 12-03 close, under the same portfolio caps:
    - `double7_pullback@1.0.0` (Connors & Alvarez, Double 7s);
    - `high52_momentum@1.0.0` (George & Hwang, 52-week high).
  - Locked strategies are unchanged: the golden-trace and portfolio tests pass, 152 tests in total.
- **Verified:**
  - Click-through behind the gate at 1440 and 390 px: Stocks Top 10, All A–Z, the Closest sort, the LCID and CRWV sheets, Overview, Strategies and Trades.
  - No sideways scroll and no console errors.
- **For Jeremy:**
  - Raise the history gate to 40 months (a full monthly read)?
  - Keep the 20% sleeve cap on the two new high-frequency sleeves? They will log many skipped signals.
  - Build NR7 (it needs a buy-stop entry type) or a relative-strength rotation sleeve next?

## 2026-12-03 08:50 CT: one shared portfolio (portfolio_alloc@1.0.0) and a calm Overview (0b96ab1, 6212df9, 3a20df2)

- **Request (Jeremy, t2327u):** one total amount instead of $10,000 per strategy, a balance across strategies, and a dashboard that is obvious at a glance with details one click away.
- **Portfolio:**
  - One $10,000 paper portfolio from the 2026-12-02 close. All 8 strategies are sleeves of it: 6 daily, plus range_reversion on 1h and 4h.
  - **Defaults** ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md)):
    - 5% of equity per trade;
    - 20% per strategy;
    - at most 80% in trades (so at least 20% cash);
    - 1h / 4h together at most 15%;
    - 4% total open risk;
    - 15% per stock across strategies;
    - pause at −10% from the high-water mark.
  - Risk per trade is unchanged: 0.5% daily, 0.25% intraday.
  - **Fixed ranking** when signals compete: older strategy first, then the strategy's own score, then symbol.
  - **Skipped signals** are stored with the reason.
  - **Daily signals hold room** for the next open, so the hourly sleeves cannot spend it first.
- **Migration:**
  - Checked first: no account had any position or pending order (all 10 at $10,000, nothing traded).
  - The 6 daily accounts and the 2 range-rung accounts were archived read-only (not deleted).
  - The random 1h / 4h controls stay separate shadow accounts with their own $10,000, as comparisons.
  - The 1h / 4h sleeves restarted from the same first bars (2026-12-02 14:30 / 09:30 ET); a manual hourly pass at 08:36 CT processed through 2026-12-02 15:30 ET with no signals.
- **Locked rules:** unchanged. The golden trace still matches, and a new test replays all locked-strategy signals through one portfolio: taken trades keep their entries and exits, and every cap holds at every step.
- **Tests:** server 145 passing; client 26 passing. They cover each cap, one / two / all trends active, competing signals, and the engine hook.
- **What binds in practice:** with 8% stops each daily trade is $500 and risks 0.4%, so the 4% open-risk cap allows about 10 daily trades at once (about 50% invested) before the 80% cap matters. One strategy alone fills at 4 trades.
- **Overview redesign:**
  - Equity, today, and since start against the S&P 500 and Nasdaq-100.
  - One status line plus at most 3 attention items.
  - A money-in-trades-vs-cash bar by strategy, with the caps marked.
  - The open-trades count and chart.
  - "What happened" in at most 5 lines.
  - Everything clickable, and the dense tables moved into a collapsed Details area.
  - New Trades page (open / waiting / skipped / by strategy / activity).
  - Strategy pages are now sleeve views; controls are labelled as shadow benchmarks.
  - Checked at 1440 and 390 behind the gate: no console errors, no sideways scroll.
- **For Jeremy to adjust if wanted:**
  - the ranking rule (sleeve age vs reward:risk);
  - whether 4% total open risk should stay the binding limit (it caps the portfolio at about 50% invested with 8% stops);
  - the 15% intraday cap;
  - whether skipped daily signals should be retried at a later open (today they are not).
- **Next:** watch the first market-hours pass under the portfolio (10:32 ET) and tonight's nightly run (the first daily fills and reservations through the portfolio).

## 2026-12-03 07:16 CT: 7 AM review

- **Checked:**
  - Site and API are up behind the gate (302 to /__login, as expected).
  - pm2 `advanta-api` is online.
  - Health is ok. Market data: SPY last bar 2026-12-02. Nightly: 2026-12-02 ok, finished 23:48 CT. Intraday seed ok. 10 accounts, 0 paused.
  - MongoDB is reachable.
- **Data sources on the last nightly:**
  - Nasdaq: 250 ok.
  - SEC: 250 ok.
  - Google News: stopped after HTTP 429. It was 250 ok on the earlier 2026-12-02 run, so watch the next run.
  - Yahoo news: 429 (known).
- **Paper:** all 10 accounts are at $10,000. There are no signals, orders, fills or positions yet (the 2026-12-02 scan had 0 signals). The first market-hours ladder pass is due at 10:32 ET today.
- **Changed:** logout is now idempotent (dd9b950).
  - `POST /api/auth/logout` returns 200 `{ok:true}` with or without a valid session. It never returns 401 or 500.
  - With a valid token, the stored refresh token is still cleared. With a missing, expired or invalid token, the client still clears its session and goes to the login screen.
  - The 8 `reading 'sub'` 500s in the pm2 error log were stamped 00:40 to 01:18 server time, which is UTC. That is 18:40 to 19:18 CT on 2026-12-02. They all came before the 57741c5 guard, which then turned them into 401s.
  - Tests added: server tests are now at 128 and client tests at 26. Server-only deploy. No strategy, engine or locked code was touched.
- **Next:**
  - Watch the first intraday passes: 429s, how long each pass takes, and the first ladder signals against the random controls.
  - Watch the Google News 429 status on the next run.

## 2026-12-03 00:07 CT: item 5, the 1h rung (4h derived) live in paper (41c7eca and follow-up)

- **What went live:** Yahoo 1h ingestion, the derived 4h rung, the market-hours loop, the intraday fill model and tier-B sizing. Details are in [LQUID-TIMEFRAME-LADDER.md](LQUID-TIMEFRAME-LADDER.md) under "Build status".
- **New paper accounts ($10,000 each, opened forward only, no replay):**
  - `range_reversion_1h@1.0.0` and `random_1h@1.0.0`, from the 2026-12-02 14:30 ET bar.
  - `range_reversion_4h@1.0.0` and `random_4h@1.0.0`, from the 2026-12-02 09:30 ET block.
- **Seed:** 250 of 250 stocks, about 1,740 1h bars each (since 2025-12-03), in about 5 minutes. No failures.
- **Holdback:** TMO, ADP and EOG had no 15:30 bar from Yahoo yet, so the cutoff waits at 14:30. That bar is processed on the next pass that has it, or once those stocks print later bars. It is never skipped.
- **Locked strategies:** the four locked strategies and their accounts are unchanged. The golden trace still passes, and server tests are at 125.
- **Health:** a new `intradayJob` check was added. All checks are ok.
- **Combined exposure card:** the Overview now has one. There are 10 accounts with $100,000 combined and nothing open yet.
- **Wording fixes:**
  - The ladder pages say "completed 1h bars" instead of "end-of-day data", and "fill at next bar's open".
  - The compare table has a Bars column (daily / 1h / 4h).
  - The status job list shows nightly runs only, so an intraday pass cannot replace the nightly bar count on the Overview.
- **Not yet built:** the cost-sensitivity grid, enforcing caps across accounts, cipher on 1h, the 15m and 5m rungs, and intraday news.
- **Next:** watch the first market-hours passes on 2026-12-03 (10:32 ET onward). Check for 429s, how long each pass takes, and the first ladder signals against their random controls.

## 2026-12-02 23:53 CT: item 4, cipher_confluence@1.1.0 live as a new paper account (f37023b, a92434d, 627a03e)

- **Account:** `cipher_confluence@1.1.0` (account id `cipher_confluence_v1_1`) opened on the 2026-12-02 close with $10,000. `cipher_confluence@1.0.0` and its account are untouched, and the golden trace still matches.
- **Rules (approved defaults):**
  - First dip ≤ −60.
  - Weekly leg: "not bearish" only.
  - Shelf scored, not required.
  - Exit only after wt1 was ≥ +60 and then closes back under it.
  - Stop at the setup support (or the shelf top edge) − 0.5× ATR, capped at 8% below the fill.
  - 60-session limit.
  - S2 and S4 are not included.
- **Today:** ALAB doesn't qualify on the 2026-12-02 close: its first leg reached −58.3, which is not ≤ −60, and the weekly is still bearish. No v1.1 signal anywhere.
- **Ops:**
  - New `POST /api/lquid/jobs/paper` runs only the paper step. It is idempotent and refuses while the daily job runs. It is used to open new accounts without a 30-minute daily rerun.
  - The scan moved to version 6.

## 2026-12-02 23:50 CT: item 3, range_reversion@1.0.0 live in its own paper account (5126c31)

- **Account:** `range_reversion@1.0.0` opened on the 2026-12-02 close with $10,000, forward only. The 2026-12-02 scan produced no signal.
- **Engine:** managed positions, with tests for gaps, stop vs. target in one bar, a 1-share partial, breakeven, the trail moving only up, the time stops and R:
  - per-trade stop and target prices;
  - 50% sold at the target, then the stop moves to breakeven;
  - the rest trails at the highest high − 3× ATR;
  - time stops at 15 / 40 sessions.
- **Locked strategies:** before the engine changed, a golden trace of the four locked v1.0.0 strategies was recorded (`ce836c4`): 5 synthetic series × 4 strategies covering signals, scores, buy zones, stops, targets, exit signals and every position exit. It still matches exactly, so they behave identically.
- **Earnings calendar:**
  - It now also fetches the next 14 days, which the 5-session blackout needs. The first run stored 10 scheduled reports (e.g. AVGO and ADBE on 12-09).
  - Rescheduled reports are removed from their old date when that date is fetched again. This is a data-quality fix that also helps PEAD.
- **Other changes:** the stock chart shows the range floor and target (VAH) when the 20-session window is a valid range. The scan moved to version 5.
- **Not done:** no backtest was run and no numbers were tuned.
- **Gap task:** wrote the structural review of the weekly/monthly scaling as section 6h of the phase-model spec, and proposed `phase_sm@1.1.0` (sideways window of at least 10 bars, no duplicated WaveTrend check), to apply forward only.
  - Cause: the visit test needs about 8 or more bars, but the window was cut to 4 weekly bars and 2 monthly bars.
  - Nothing has changed yet.

## 2026-12-02 23:20 CT: item 2, phase state machine + block ledger (record only)

- **Built:** `phase_sm@1.0.0` runs per stock on daily, weekly and monthly bars:
  - It switches only after 5 daily, 3 weekly or 2 monthly reads in a row agree.
  - A jump the sequence does not allow goes through Unclear first.
  - State lives in `lq_phase_state`. Every completed block is written once to `lq_phase_blocks` (the block ledger).
  - The nightly job advances it before the paper step, and every ctx_v1 snapshot now carries the phase per timeframe.
  - The stock page has a "Phase history" card. No strategy reads any of it.
- **Seeding:** the machine was seeded from the last 500 daily bars and from all completed weeks and months. Blocks that ended on or before 2026-12-02 are flagged `beforeLock` (seeded history). Only later blocks count as forward data for the adjustment protocol.
- **ALAB on its first run:**
  - Daily: still Downtrend since 2026-10-30. The stateless read says Basing on shelf, but that has to hold for 5 sessions to confirm.
  - Weekly: Downtrend since 2026-08-21.
  - Monthly: n/a (33 completed months; 36 needed).
- **Seeding cost:** the first seed took 8.0 minutes for 250 stocks (18,574 blocks written one at a time). Block writes are now batched per stock and timeframe. A rerun with nothing new takes 6.8 seconds, which is about the size of the nightly incremental step.
- **Seeded ledger counts:**

  | Timeframe | Blocks | Basing on shelf | Early recovery |
  |---|---|---|---|
  | Daily | 4,819 | 351 | 147 |
  | Weekly | 10,650 | 0 | 0 |
  | Monthly | 3,105 | 0 | 0 |

  On weekly and monthly bars the machine never reaches Basing on shelf or Early recovery. The shelf and base checks were scaled down from their daily settings, and they do not seem to fire on longer bars. This is logged for review. It is not tuned, because changing it would mean fitting to the past.
- **Known simplifications:**
  - Hysteresis is the dwell rule only; there are no price buffers inside the classifier.
  - A block's "on shelf" share counts reads while the machine was in that state.

## 2026-12-02 23:05 CT: defaults approved, build plan started; item 1 shipped (13fa665)

- **Approval:** Jeremy (t2317u) approved the defaults in the phase-model spec, the timeframe ladder, range_reversion and cipher v1.1 ("we're just paper trading, make adjustments"). Each doc carries the approval note.
- **Build order:**
  1. ctx_v1 context snapshot on every signal, order and trade.
  2. Phase state machine, phase history and block ledger.
  3. range_reversion@1.0.0 account.
  4. cipher_confluence@1.1.0 account (v1.0.0 untouched).
  5. The 1h rung (4h derived), with a random-entry control and a combined exposure report.
- **Rules kept:** the four locked v1.0 strategies do not change. All new work is record-only or runs in its own new paper account.

## 2026-12-03 (afternoon): Live v4 + Lab
- **2.5D pool:** the hub and spokes lie on a tilted pool. Strategy nodes stand on it (contact shadow, depth scale), and labels stay upright with potential buys on the left of the name and open trades on the right. Every drop sends ripple rings and a few directional wave fronts across the surface. When there are new buys, a glassy crown rises (beads on the spikes) and satellites arc across the pool to the strategy that produced each buy. The node pops on contact, then the card comes into the left list. No new buys: waves only.
- **Header drop:** a thin film along the header's bottom edge; tiny beads draw together into one bulge that stretches into a teardrop and falls (5-minute cadence kept). Glassier drop (refraction crescent, rim, caustic).
- **Card drops by water tier:** basic news is a film with a bead, more important news a small hanging drop, big news a full trembling teardrop. They sit on the top edge of the card (buys top-right, trades top-left). Shown only with a real score.
- **Paging:** hot items lead page one only, then plain slices, so no item appears on two pages (verified on 34 live items, 3 pages, 0 repeats).
- **Detail:** pinned at the top of the column and reaches down to the selected card; a bridge joins them so it reads as one piece. It stops before the KPI and sector panels, so they stay visible.
- **Auto-reload:** each build writes `/version.json`. The dashboard checks it every minute and reloads quietly when a new build is live, but not with a detail open, a pop-up showing, or input in the last 45 s.
- **Lab:** `momentum_first_pullback@1.0.0` record-only morning job, Lab view in the logo menu, and a first-look generator (see docs/LAB-MOMENTUM-FIRST-PULLBACK.md). Live Yahoo dry run OK: 255 movers screened, no errors.

## 2026-12-03 (1:15–2:00 PM CT): news water + floating hub (Jeremy t2378u/t2380u)
- **Batch 1 (6b0e765), news water:** one continuous, slightly wavy layer of clear, tinted water clings to the card's top edge (header: its bottom edge). It narrows and pulls its water into one drop while a smaller neighbour slides in and merges (all one outline, no separate half-drops). Big news reaches the unchanged glassy teardrop, trembles, falls, and the layer re-forms flat over 30 s, then repeats; smaller news stops at a bulge or a small drop. Progress per stock survives paging. `client/src/lib/live/film.ts` (+ spec). One shared, throttled animation loop drives all cards.
- **Batch 2, floating hub:** concentric rings, the hub logo and the pool glow are gone. Now there is one calm, clear, green-tinted tilted water surface with a slow swell and a glassy water mound at the hub. Nodes float like moored boats: each bobs and sways on its own phase, on a slack line (with the flowing dots) that follows it. Each drop sends imperfect rings with peaks and troughs that reach each node at a different time and rock it in turn, then all settles. New buys: 1–3 droplets fly to the producing strategy and the node dips; otherwise a soft ripple only. Adaptive lite mode on slow devices.
- **Performance (headless Chromium, software raster):** TV 1920×1080 ~36 draws/s (p95 frame 34 ms, no long tasks); tablet ~33/s; phone ~33/s. With the CPU throttled 4×, ~22/s, the same as the previous build (whole-page paint, not the water; engine draw ≈2.6 ms/frame).


## 2026-12-03 3:15 PM CT: scheduled check (first paper trades)
- **Health:** site and API up behind the gate (302 to /__login as expected); pm2 advanta-api online; MongoDB ping ok. Last daily job (2026-12-02) ok; intraday job 2026-12-03 16:00 ET ok (250 refreshed, 0 failed, not rate limited); watch job ok. Sources from the last nightly: Nasdaq ok, SEC ok, Google partial (20 ok, 230 HTTP 429, already known), Yahoo failed 429 (known); sentiment ok. No new API errors since the 1:18 AM logout errors (fixed this morning).
- **Paper results:** first trades on the ladder. range_reversion_4h@1.0.0 (portfolio sleeve) signal on the 2026-12-03 09:30 4h bar, filled 5 COIN at 96.98 on the 13:30 bar (stop 93.13, target 112.53, 4.1:1; size limited by position cap), mark 97.43. Its random control random_4h filled 2 ADP at 313.53 (mark 315.22). No 1h trades; no daily signals yet (nightly runs after the close). 36 provisional signals recorded today. Nothing odd seen; not judged on one trade.
- **Changed:** nothing this run; the Live view 3D trading floor was mid-build by another helper (uncommitted edits, build in progress), so no build was started.
- **Next:** tonight's daily run and fills; keep the Live floor batches going; first professional-app item after the floor batch settles.

## 2026-12-03 7:15 PM CT: scheduled check (first daily signals)
- **Health:** site and API up behind the gate (302 to /__login as expected); pm2 advanta-api online; MongoDB ping ok. Daily job 2026-12-03 ok (5:05 to 5:24 PM ET): 254 bars refreshed, 0 failed, data as of 2026-12-03 (current). Earnings from the Nasdaq calendar ok (44 stored). News: Nasdaq 250 ok, SEC 250 ok, Google partial (7 ok, 243 HTTP 429), Yahoo failed 429 (both known); sentiment feeds ok. No new API errors since the 1:18 AM logout errors (fixed this morning).
- **Paper results:** the first daily-strategy signals, all with signal date 2026-12-03 in the shared portfolio. 28 buy orders: 21 pending (fill at the next open) and 7 vetoed. By strategy: double7_pullback 15 (10 pending, 5 vetoed), high52_momentum 6 pending, base_breakout 1 pending (BIIB), cipher_confluence 1 pending (TGT), range_reversion 2 (UBER pending, NFLX vetoed), pullback_rsi2 1 vetoed (EBAY). Open positions unchanged: COIN (range_reversion_4h, mark 97.43) and ADP (random_4h, mark 315.22). No closed trades. Equity: portfolio 10,002.26, random_4h 10,003.39, random_1h 10,000. 4 provisional signals recorded since 3 PM CT.
- **Odd, logged only:** the account docs for range_reversion_1h and range_reversion_4h show lastProcessedDate 2026-12-02 while the intraday job summary shows them processed to 2026-12-03 (they trade in the portfolio sleeve, so the per-account field may simply not be updated). Also, 21 pending orders against about 9,515 cash means position and cash caps will decide which fill tomorrow; check how the sizing picks between them after the open.
- **Changed:** nothing this run. The Live floor visuals pass is mid-build on branch lquid-floor-visuals (another helper), so no Live or client build was started.
- **Next:** tomorrow's open fills and how cash caps rank the 21 pending orders; check the lastProcessedDate field; the first professional-app item once the floor batch settles.

## 2026-12-04 7:15 AM CT: scheduled check (pre-open)
- **Health:** site and API up behind the gate (302 to /__login as expected); pm2 advanta-api online; MongoDB ping ok; /api/lquid/health 200. Daily job 2026-12-03 ok (254 refreshed, 0 failed, data as of 2026-12-03, current). News from the nightly: Nasdaq ok, SEC ok, Google partial (7 ok, 243 HTTP 429), Yahoo failed 429 (both known). Lab momentum_first_pullback morning runs ok (264 candidates, 0 qualified). No new API errors in the logs.
- **Paper results:** no fills since last night (market not yet open). Orders: 2 filled, 20 pending, 8 vetoed. Correction to the 7:15 PM entry: double7_pullback has 9 pending and 6 vetoed (MSFT, WMT, GM, AMT, ORLY, EBAY), so the totals are 20 pending and 8 vetoed, not 21 and 7. All were created by the 2026-12-03 nightly; nothing changed overnight. Open: COIN (range_reversion_4h) and ADP (random_4h). No closed trades. Equity: portfolio 10,002.26, random_4h 10,003.39, random_1h 10,000. No new provisional signals overnight.
- **Changed (de961b1):** the lastProcessedDate question from last night is answered. range_reversion_1h/4h account docs were archived on Dec 2 when they moved into the portfolio sleeve; their live progress is in portfolio.sleeveD/sleeveT and matches the job summary. Not a bug; code comments now say so. Server tests 189/189 pass; advanta-api restarted 7:23 AM CT, healthy.
- **Live view:** the floor-visuals helper is actively building on lquid-floor-visuals (commits 41 to 43 this morning), so no other Live build was started.
- **Next:** check this morning's open fills and how cash caps choose among the 20 pending orders; small client wording fix for the archive view header ("final bar before archive") once the floor batch lands.

## 2026-12-04 7:15 PM CT: scheduled check (after first full session)
- **Health:** site up behind the gate (302 as expected); pm2 advanta-api online (up about 2h after the afternoon deploys); /api/lquid/health ok on all 4 checks (market data SPY 2026-12-04, daily job 2026-12-04 ok at 4:24 PM CT, intraday 16:00 ok, 3 accounts, 0 behind); MongoDB ping ok. Daily job: 254 refreshed, 0 failed, data as of 2026-12-04 (current); Nasdaq earnings ok (42). News: Nasdaq 250 ok, SEC 250 ok, sentiment ok, Google partial (2 ok, 248 HTTP 429), Yahoo failed 429 (both known). Watch passes ok to 15:45 with 251/251 quotes. Error log last written 11:18 AM CT (the auth.module error from the morning restart); nothing since.
- **Paper results:** today's open fill filled 15 buys in the portfolio (double7_pullback AAPL, GILD, ABT, ADSK, AON; high52_momentum BIIB, NET, PANW, PG, OKTA; range_reversion UBER; cipher_confluence TGT; range_reversion_4h CRDO, NVDA at the 13:30 bar) and random_4h filled CDNS and ORLY. 8 orders skipped (caps/cash: DOCU, JNJ, MDT, MDLZ, WM, REGN, MSI and one more). First closed trade: COIN (range_reversion_4h) stopped at 09:30 bar, -19.46. Tonight's nightly created new orders: pending AAPL and AON (pullback_rsi2), DOCU (pead), PYPL, ICE, BNY (double7_pullback); vetoed MSFT (x2), ARM. 17 open positions. Equity 2026-12-04: portfolio 9,956.15 (cash 4,438.34), random_4h 10,012.54, random_1h 10,000. 17 provisional signals today. One day of trades; no strategy judgments.
- **Odd, logged only:** random_4h CDNS and ORLY positions have no mark/markAt fields (ADP in the same account does), so the 5-minute mark refresh may not pick up control positions opened after it started; check after Monday's open.
- **Changed:** nothing this run. The floor/Live backlog was cleared by the builder this afternoon (round 7 live 4:51 PM CT); the remaining Live items (ticker news mode, trade card redesign) wait on Jeremy's OK, so no Live build was started.
- **Next:** confirm marks on the random_4h control positions; first professional-app item (archive view header wording, then filters/sorting on In Trades).


## 2026-12-05 7:15 AM CT: scheduled check (weekend, market closed)
- **Health:** site and API up behind the gate (302 as expected); pm2 advanta-api online (48 restarts; up since the 9:56 PM CT deploy last night); /api/lquid/health ok on all 4 checks (market data SPY 2026-12-04, daily job 2026-12-04 ok at 4:24 PM CT, intraday 16:00 ok, now 1 account since the random controls were retired, 0 paused, 0 behind); MongoDB reachable (read-only queries ok). Data as of 2026-12-04 is current for a Saturday. Error log last written Dec 4 11:18 AM CT (the transient auth.module deploy error); nothing since. Nightly news: Nasdaq 250 ok, SEC 250 ok, sentiment ok, Yahoo failed 429 (known), Google partial 2 ok / 248 failed HTTP 429. Google News has now been mostly failing on 429 for several nightlies in a row, so most symbols have Nasdaq and SEC news only.
- **Paper results:** no new fills, signals or closed trades since the 7:15 PM entry (market closed). Portfolio equity 9,956.15 on 2026-12-04 (cash 4,438.34, positions 5,517.81; start 10,000, HWM 10,002.26). 14 open in the portfolio: double7_pullback 5 (GILD, AAPL, AON, ABT, ADSK), high52_momentum 5 (OKTA, PANW, BIIB, NET, PG), cipher_confluence TGT, range_reversion UBER, range_reversion_4h CRDO and NVDA. Closed: COIN (range_reversion_4h) -19.46. Pending for Monday's open: AAPL and AON (pullback_rsi2), DOCU (pead), PYPL, ICE, BNY (double7_pullback); vetoed MSFT (x2, guidance cut) and ARM (legal). random_1h/random_4h retired last night (archived read-only; ADP, CDNS, ORLY frozen); range trades now log a counterpart instead (first live hourly run Monday 10:30 AM ET). No strategy judgments on one day of trades.
- **Odd, logged only:** pullback_rsi2 has pending buys for AAPL and AON, which double7_pullback already holds; check Monday how the per-stock cap (15%) handles the overlap. The random_4h mark question from last night is moot now that those positions are frozen.
- **Push:** lquid-mvp on the server is 158 commits ahead of origin; pushes still fail because the server has no GitHub credentials (gh is not installed). This entry is committed locally only.
- **Changed:** nothing in code this run (weekend; no helper build started from this run).
- **Next:** Google News 429 handling (backoff and a smaller nightly batch so fewer symbols go without Google news); archive view header wording; In Trades filters/sorting; narrow-screen layout for the new counterpart columns; Monday's open fills and the first live counterpart run.

## 2026-12-05 11:15 AM CT: scheduled check (weekend)
- **Health:** site and API up behind the gate (302 to /__login as expected); pm2 advanta-api online (49 restarts; this run changed client only, no restart); /api/lquid/health ok on all 4 checks (marketData, dailyJob, intradayJob, paperAccounts). Data as of 2026-12-04 is current for the weekend. Error log quiet since Dec 4 11:18 AM CT. Google News backfill now retries on later ticks after the 429 backoff shipped this morning (87e353b).
- **Paper results:** market closed; no new signals, fills or trades since the 7:15 AM entry. Portfolio 9,956.15.
- **Changed (client only, live 11:40 AM CT, build id 2026-12-05T17:39:47.758Z, backup /home/dev/lquid-backups/srv-lquid-pre-polish1205-20261205-173946):**
  - 0f1a743 archive view header: "Archived <date> — final state, read-only", with the final bar before archive and "nothing here updates" (random_1h/random_4h retired Dec 4; range_reversion_1h/4h per-strategy accounts archived Dec 3); subtitle says "final bar … (archived)" for frozen accounts.
  - 21202dc phone strategy picker shows "random_4h (retired, read-only)" instead of a blank select on a retired account.
  - 88966c6 Live status pill: the closed-market line follows the ET calendar (weekend: "Next session Monday 9:30 AM ET"; weekday before the open: "Opens at 9:30 AM ET"; otherwise "Tonight's run settles the list"). closedLine in model.ts with a model.spec case. US holidays are not known and read as a normal weekday.
  - d93bf53 Live phone wall: the chart header no longer cuts off the price (title ellipsis, price and change wrap below it; CSS only).
  - Tests: client vitest 140/140 (incl. model.spec.ts), client build ok (vue-tsc + vite), server 287/287. Screenshots at 1920x1080 and 390x844 (Live, retired random_4h, archived range_reversion_1h), no console errors. No trading or strategy logic touched.
- **Next:** Monday's open fills for the 6 pending orders and the first live counterpart run (10:30 AM ET); the pullback_rsi2 / double7_pullback overlap on AAPL and AON under the 15% per-stock cap; ticker news mode and the trade card redesign still wait on Jeremy.

## 2026-12-05 3:15 PM CT: scheduled check (weekend)
- **Health:** site up behind the gate (302 to /__login as expected); pm2 advanta-api online (49 restarts; not restarted this run); /api/lquid/health ok on all 4 checks (marketData SPY 2026-12-04, dailyJob 2026-12-04 ok, intradayJob 2026-12-04 16:00 ok, paperAccounts 1 account, 0 paused, 0 behind). Error log quiet since Dec 4 11:18 AM CT. Google News backfill: RIVN and VRTX returned no results and stay on the retry list.
- **Paper results:** market closed; no new signals, fills or trades since the 11:15 AM entry. Portfolio unchanged (9,956.15 on 2026-12-04).
- **Changed:** nothing net. Both candidate items were already built this morning: In Trades filters and sorting (4aeee24: sort by P&L $, P&L %, symbol, strategy or entry date, asc/desc; desk and wins/losses filters) and the narrow-screen counterpart stack (a67008e). A small gap-fill added Open and Pending to the In Trades status filter (ab0808b; client vitest 141/141, build ok with vue-tsc + vite, build id 2026-12-05T21:19:24.241Z, live 3:19 PM CT, backup /home/dev/lquid-backups/srv-lquid-pre-statusfilter-20261205-211950). The screenshots showed it does nothing useful: In Trades lists open positions only (pending buys show on Potential Buys since 8e6d44b), so Pending was always empty and Open was the same as All. Reverted (b22bf9b), and /srv/lquid restored from that backup at 3:36 PM CT (build 2026-12-05T17:39:47.758Z again). The code tree is the same as f29d920. No trading or strategy logic touched.
- **Push:** works from the server now (github-advanta remote); lquid-mvp pushed to origin without force.
- **Next:** Monday's open fills for the 6 pending orders; the first counterpart run at 10:30 AM ET; the pullback_rsi2 / double7_pullback overlap on AAPL and AON under the 15% per-stock cap. Ticker news mode and the trade card redesign still wait on Jeremy. The In Trades and counterpart polish items are done; pick the next professional-app item from LQUID-UX-FEATURES.md.

## 2026-12-05 7:15 PM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (restarted 4:52 PM CT by the workflow deploy 515d0b8; not restarted this run); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind); error log quiet since Dec 4 (last write 17:18Z Dec 4).
- **Paper results:** market closed; no new signals, fills or trades. Portfolio 9,956.15 (2026-12-04).
- **Changed (client only, live 7:28 PM CT, build id 2026-12-06T01:28:04.764Z, backup /home/dev/lquid-backups/srv-lquid-auto-20261206-012824):** stock detail navigation (CC-31 professional-app item), branch lquid-stocknav merged into lquid-mvp (cdcd86b; pre-merge label lquid-mvp-pre-lquid-stocknav).
  - fde0e4e "← Back to list" returns to the Stocks screener with the same filters / sort / view / page; "‹ Prev · N of M · Next ›" and ← / → keys walk the filtered + sorted list the user came from; hidden on a direct link (then "← All stocks" to plain /stocks). List carried in router history state; helpers in lib/stocknav.ts with stocknav.spec.ts.
  - 2d0950c each strategy checklist on stock detail has a "Rules →" link to /strategy#s-<id>, which opens and scrolls to that strategy.
  - 591c546 LQUID-UX-FEATURES.md status updated.
  - Tests: client vitest 148/148 (15 files, incl. the new stocknav.spec.ts), server 287/287, client build ok (vue-tsc + vite). Headless smoke (lq shot tv,phone): login page boots, 0 console errors. Click test at 1920x1080 and 390x844 on the live build with a mocked API (no login on the box): back-with-query, prev/next, arrow keys, N of M, direct link hidden, sheet Open, Rules → link, 0 console errors (15/15 pass). Not click-tested signed in against real data. No trading or strategy logic touched; API not restarted.
- **Next:** Monday's open fills for the 6 pending orders; the first counterpart run at 10:30 AM ET; the AAPL / AON overlap (pullback_rsi2 pending vs double7_pullback held) under the 15% per-stock cap. Ticker news mode and the trade card redesign await Jeremy.


## 2026-12-05 11:20 PM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected (the API through the site is behind the gate too); pm2 advanta-api online (0 restarts since the 10:16 PM CT halving deploy, watch on); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), jobs transactions true, 0 queued, 0 running. MongoDB ping ok (read-only queries). lq_jobs: 16 jobs, all done (none stuck or failed); journal_snapshot 2026-12-05 and :final, journal_backfill and halving 2026-12-06 all done. Error log quiet since Dec 4 11:18 AM CT. Nightly news (Dec 4): Nasdaq and SEC ok, sentiment ok (Dec 5 8:42 PM CT), Yahoo 429 (known), Google backfill still retrying RIVN and VRTX (no results). Data as of Dec 4 is current for a Saturday.
- **Paper results:** no new orders, fills, positions, ledger rows or equity since the 7:15 PM entry (market closed). Orders: 18 filled, 6 pending (AAPL and AON for pullback_rsi2, DOCU for pead, PYPL, ICE and BNY for double7_pullback; all from the Dec 4 signals), 11 vetoed, 7 skipped, 1 cancelled. Positions: 17 open (14 portfolio + 3 frozen random_4h), 1 closed (COIN −19.46). Portfolio 9,956.15 (cash 4,438.34). No strategy judged on this sample.
- **Odd, logged only:** 40 settled provisional-signal docs (Dec 3 and Dec 4 bars, status confirmed) still get `updatedAt` bumped on every watch tick over the weekend (last 05:21 UTC). It does no harm (display data, no trading writes), but it costs needless writes; check whether the provisional watch should skip settled bars.
- **Journal:** narrative docs/market-journal/2026-12-05.md added (Friday's AI/chip sell-off on the Nvidia 10-Q delay report and the OpenAI revenue report, Huang testimony, November jobs; BTC around 43k and crypto F&G 9; sources Reuters, Motley Fool, CBS, CoinDesk, Phemex). The numbers come from the journal snapshot (Yahoo, alternative.me).
- **Changed (client only, live 11:38 PM CT, build id 2026-12-06T05:37:43.157Z, backup /home/dev/lquid-backups/srv-lquid-auto-20261206-053802), Live view upgrade (until Dec 10):**
  - 57207be market barometer card on the wall: once per pass (after the trade sequence, taking turns with a headline when news is on), 12 s. Two half dials with a needle sweep: VIX (bands calm / normal / elevated / high stress) and crypto Fear & Greed (pulses at the extremes), plus S&P 500, Nasdaq-100, 10-yr (bp), BTC with its distance from the record close, and the halving countdown. Narrow walls (tablet, phone) show the two dials and one line of day moves. Data comes from GET /api/lquid/journal (record only); a weekend shows Friday's stock moves, labelled "stocks Dec 4 close · crypto Dec 5". `BARO_ON = false` in LiveView.vue turns it off. Reduced motion: no sweep or pulse.
  - Tests: client vitest 157/157 (new baro.spec.ts, 4 new wall rotation cases; the rotation without barometer data is unchanged), vue-tsc + vite build ok. Headless (mocked API, real journal preview data) at TV, tablet and phone: card found, 0 console errors, no clipped text on tablet and phone after two layout passes. Not looked at signed in on real data. No trading, strategy or API code touched; API not restarted.
- **Next:** Monday's open fills for the 6 pending orders; the first counterpart run at 10:30 AM ET; the AAPL / AON overlap under the 15% per-stock cap; the provisional `updatedAt` churn. Ticker news mode and the trade card redesign still wait on Jeremy.

## 2026-12-06 3:20 AM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (0 restarts, up 5 h since the 10:16 PM CT deploy, watch on); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), jobs transactions true, 0 queued, 0 running. MongoDB ping ok (read-only). lq_jobs: 16, all done (halving 2026-12-06 done 3:16 AM CT). Error log quiet since Dec 4 11:18 AM CT. Google backfill still retrying RIVN and VRTX (no results); weekend sentiment capture 0 headlines (market closed). Data as of Dec 4 is current for a weekend.
- **Paper results:** no new orders, fills, positions, ledger or equity rows since 11:20 PM (market closed). 6 pending orders wait for Monday's open. Portfolio 9,956.15. No strategy judged.
- **Odd, logged only:** the 40 settled provisional rows still get `updatedAt` bumped each tick. Cause found: `addUnseen()` in provisional.service.ts upserts with only `$setOnInsert`, and Mongoose timestamps add `$set: updatedAt` on every match. Fix idea (display data only): `{ upsert: true, timestamps: false }` plus createdAt/updatedAt inside `$setOnInsert`. Not built this run (needs an API restart; next weekday-safe window).
- **Journal:** docs/market-journal/2026-12-06.md (BTC $43,956 CoinGecko 3:19 AM CT, F&G 8 alternative.me, Saturday low $40,833, ETF outflows, the Anthropic/OpenAI cryptography statement, the Nvidia 10-Q delay, Fed Dec 8–9 and CPI Dec 10; sources FinanceFeeds, Coinlab, Financial Watch, Bloomberg, CNBC). Friday's close is in the Dec 5 entry. The Dec 6 journal snapshot runs at 17:30 ET by itself.
- **Changed (client only, CC-31):** favourite toggle on stock detail (☆/★ next to Back, "this browser only", same `lquid.favs.v1` list as the Stocks screener; lib/favs.ts + favs.spec.ts). client vitest 160/160, vue-tsc ok, `lq client --fast` live 3:21 AM CT (build 2026-12-06T09:21:42.319Z, backup /home/dev/lquid-backups/srv-lquid-auto-20261206-092154), headless smoke 0 console errors (login page; not click-tested signed in). No trading logic touched; API not restarted.
- **Next:** Monday's open fills; the counterpart run at 10:30 AM ET; the AAPL/AON overlap under the 15% cap; the provisional `updatedAt` fix. Ticker news mode and the trade card redesign wait on Jeremy.

## 2026-12-06 7:15 AM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running. MongoDB ping ok (read-only). lq_jobs 17, all done. Error log untouched since Dec 4 11:18 AM CT. Sources: Nasdaq and SEC ok on the last nightly; sentiment ok (5 market headlines 6:06 AM CT); Yahoo news 429 and Google mostly 429 (known); RIVN/VRTX Google backfill still retrying. Data as of Dec 4 is current for a weekend.
- **Paper results:** no new orders, fills, positions, ledger or equity rows since 3:20 AM (market closed). 17 open positions, 1 closed, 6 pending orders for Monday's open. Portfolio equity 9,956.15 (Dec 4). No strategy judged.
- **Journal:** 7:20 AM CT update added to docs/market-journal/2026-12-06.md: BTC $46,568 (+12.1% 24 h, CoinGecko; Coinbase and Kraken agree), F&G still 8, a 15-minute short squeeze to about $47k with about $115M of shorts liquidated (Crypto Briefing), lower volume and positive funding (TokenPost/CryptoQuant). Record only.
- **Changed (API, display data only, CC-31):** the provisional `updatedAt` churn is fixed. `addUnseen()` now upserts with `timestamps: false` and sets createdAt/updatedAt in `$setOnInsert`, so settled rows are no longer bumped each tick and the floor desks stop showing them as just updated. New spec in provisional.spec.ts; server vitest 318/318, client 160/160. `lq api` live 7:19 AM CT (no trading job running; weekend). Verified: 0 provisional rows touched after the restart through the 7:30 AM CT tick (the last bump was 7:19 AM CT from the old process). No trading logic touched.
- **Next:** Monday's open fills; the counterpart run at 10:30 AM ET; the AAPL/AON overlap under the 15% cap; Google News 429s at the nightly (spread the fetch across ticks?). Ticker news mode and the trade card redesign wait on Jeremy.

## 2026-12-06 11:15 AM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running. MongoDB ping ok (read-only). lq_jobs 21, all done. Error log untouched since Dec 4. The provisional `updatedAt` fix holds (last bump 7:19 AM CT). Crypto view (c09acf7, 9:13 AM CT) is live; its boot check reads 1 holding. Data as of Dec 4 is current for a weekend.
- **Paper results:** no new orders, fills, positions or equity rows (market closed). 18 filled, 6 pending for Monday's open, 11 vetoed, 7 skipped, 1 cancelled; 17 open, 1 closed. Portfolio 9,956.15 (Dec 4). No strategy judged.
- **Journal:** 11:20 AM CT update in docs/market-journal/2026-12-06.md (0f876fa): BTC $46,706 (+8.8% 24 h, CoinGecko; Coinbase and Kraken agree), F&G 8, Friday's index closes, Fed Wed Dec 9 hike priced at about 93–95%, Nvidia 10-Q by Dec 9, Broadcom Wed, CPI Thu. Sourced; record only.
- **Changed (API, news fetching only, CC-31), live 11:21 AM CT:** 28df525 rolling Google News top-up. Cause: the nightly 3-day Google pass is one 250-call burst and mostly fails on HTTP 429 (Dec 4: 2 ok, 248 failed), so in the last 3 days only 21 stocks got Google news. Now each 10-minute tick refreshes the 3 stalest stocks that have Google history (6 h minimum age; about 430 a day, so the whole universe in about 14 h), and the nightly skips Google for stocks topped up in the last 3 h. Same query and store as before; vetoes and scoring unchanged. First tick: CSCO 32, AXON 28, BIIB 44 new items (single 429 retries recovered). Server vitest 338/338 (3 new pickStaleForTopup cases), tsc clean.
- **Odd, fixed:** my `npx tsc --noEmit` wrote dist/tsconfig.tsbuildinfo and pm2 watch restarted the API at 11:19 AM CT (no job running; harmless). ba7de7a adds `*.tsbuildinfo` to ignore_watch (takes effect at the next pm2 recreate) and a DEPLOY note: use `--incremental false`.
- **Next:** Monday's open fills; counterpart run at 10:30 AM ET; the AAPL/AON overlap under the 15% cap; check Monday night's news line for "fresh from top-up" and fewer 429s; Live view upgrade (until Dec 10). Ticker news mode and the trade card redesign wait on Jeremy.

## 2026-12-06 3:15 PM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), jobs transactions true, 0 queued, 0 running. MongoDB ping ok (read-only). lq_jobs 28, all done (24 boot_check, journal_snapshot 2, journal_backfill 1, halving_estimate 1); none stuck or failed. Error log untouched since the 12:18 PM CT skeptic DI crash and rollback. The out log stays quiet between boots, which is normal: the 10-minute ticks only log at boot. They are running: Google top-up wrote news every 10 minutes from 12:22 to 3:12 PM CT (3,800 items since 11:15 AM CT, 3 stocks per tick, e.g. LITE and CRWV at 3:12), and halving_estimate was touched at 3:12. Provisional: 0 rows touched after the 12:22 deploy (correct: market closed, and the updatedAt fix holds). The crypto view has no tick; prices are fetched on request, cached 60 s. Skeptic: effective mode **enforce** (lq_settings empty, LQUID_SKEPTIC unset, both default to enforce). `capShares` clamps the multiplier to [0, 1] and never sees the side or ticker, so it can only shrink or veto a buy. lq_skeptic_verdicts 0, as expected before Monday's open. Odd, minor: lq_news has no index on fetchedAt, so the skeptic heartbeat and the new health info do a ~70 ms collection scan (71k docs), cached 5 min and 60 s. Not changed.
- **Paper results:** no new orders, fills, positions, ledger or equity rows since 11:15 AM CT (market closed). 18 filled, 6 pending for Monday's open (AAPL, AON pullback_rsi2; DOCU pead; PYPL, ICE, BNY double7_pullback), 11 vetoed, 7 skipped, 1 cancelled; 17 open, 1 closed. Portfolio 9,956.15 (Dec 4). No strategy judged.
- **Journal:** 3:20 PM CT update in docs/market-journal/2026-12-06.md (a71b55b): BTC $46,581 (+7.3% 24 h, CoinGecko; Coinbase $46,607 and Kraken $46,610 agree), F&G 8. Blanche on the Sunday shows: no evidence that Nvidia or Huang broke the law, and the probes target third parties (CNBC, Politico, Reuters). Reuters exclusive: the NSA is weighing clearances and limits for AI-lab cryptography research. CryptoQuant: 38,955 dormant BTC moved this week. Sourced; record only.
- **Changed (API, health info only, CC-31), live 3:25 PM CT:** ac2157a (merge 9b048ce). `GET /api/lquid/health` now carries `info.skeptic` (effective mode plus env/db sources) and `info.newsFeed` (newest stored story's fetchedAt, age and `stale` against the skeptic's 36 h limit, beyond which every buy at the open is trimmed to ×0.75). The block is cached 60 s and never part of `ok`, so lq's rollback logic is unchanged. The `lq` health line prints both (`skeptic=enforce; news feed 0h old`). DEPLOY.md note added. New feedInfo spec and HealthController DI wiring test. Server vitest 398/398, tsc clean (`--incremental false`). Deployed with `lq api` (no job running). The first answer after the restart was ok, with no new error-log lines. No trading logic touched.
- **Next:** Monday's open fills with the skeptic enforcing (first real verdicts in lq_skeptic_verdicts; check that `info.newsFeed.stale` is false before 8:30 AM CT); the counterpart run at 10:30 AM ET; the AAPL/AON overlap under the 15% cap; Monday night's news line for fewer 429s; Live view upgrade (until Dec 10). Ticker news mode and the trade card redesign wait on Jeremy.

## 2026-12-06 7:20 PM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running; `info.skeptic` = shadow, `info.newsFeed` 0 h old (not stale). MongoDB ping ok (read-only). lq_jobs 34, all done (27 boot_check, 4 journal_snapshot, 2 halving_estimate, 1 journal_backfill); none stuck or failed. Error log untouched since 12:18 PM CT. Sources (last nightly, Dec 4): Nasdaq and SEC ok 250/250; Yahoo news 429 (failed) and Google 429 (partial), both known; sentiment capture ok at 6:29 PM CT (1,544 headlines). Google backfill still retrying RIVN and VRTX. Data as of Dec 4 is current for a Sunday.
- **Since 3:15 PM (not logged by the helpers that did it):** skeptic default switched to **shadow** (8a40409, live 3:30 PM CT: it logs and changes nothing; turning it on is forward-only) and variants_v1 (read-only roll-up, Trades → Variants; 7aeff0e to 1f4e139, live 3:38–3:40 PM CT). So Monday's 6 pending orders are **not** trimmed by the skeptic; verdicts are logged only.
- **Paper results:** no new orders, fills, positions, ledger or equity rows since 3:15 PM (market closed). Still 18 filled, 6 pending, 11 vetoed, 7 skipped, 1 cancelled; 17 open, 1 closed; portfolio 9,956.15 (Dec 4). No strategy judged.
- **Journal:** 7:25 PM CT update in docs/market-journal/2026-12-06.md. Futures opened up on Nvidia relief, then faded: by about 7:10 PM CT ES was −0.46% and NQ −0.94% (Yahoo; OptimistFi perps agree). No source explains the fade, so none is given. Also: Lutnick to face Senate Banking on Dec 17; 23/5 stock trading starts 9 PM ET; BTC $46,370; crypto F&G at a new low of 6 (series low 5). The journal shows F&G ≤ 25 on every stored day since Nov 17. Sourced; record only.
- **Changed (client only, CC-31, Live view upgrade), live 7:24 PM CT:** 7ffefe3, build id 2026-12-07T01:24:10.882Z. The barometer card gets mini trails under both dials (VIX on market days only, crypto F&G daily, the last 14 stored values from the journal `trend`, never filled in). Each trail draws itself in, glowing on the 3D floor. There is also an "N d in extreme fear" streak chip (F&G ≤ 25 days in a row, shown at 2 or more). Hidden on swipe (phone) cards; no animation with reduced motion. No API change and no restart. Client vitest 167/167 (new trail/streak/spark cases), vue-tsc clean, vite build ok; headless boot at TV/tablet/phone gives 0 console errors (login page only, since there are no headless credentials). Not yet seen signed in on real data.
- **Next:** Monday's open (skeptic shadow verdicts in lq_skeptic_verdicts); counterpart run 10:30 AM ET; AAPL/AON overlap under the 15% cap; Monday night's news 429s; a signed-in look at the barometer trails; Live view upgrade until Dec 10. Ticker news mode and the trade card redesign wait on Jeremy.

## 2026-12-06 11:20 PM CT: scheduled check (weekend)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 21 restarts, 0 unstable); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running; skeptic shadow; news feed 0 h old. MongoDB ping ok (read-only). lq_jobs 34, all done; none stuck or failed. Error log untouched since 12:18 PM CT. Live probes: Yahoo, SEC, Nasdaq, Google News RSS all HTTP 200. Google backfill still empty for RIVN/VRTX (retrying, known). Data as of Dec 4 is current for a Sunday.
- **provisional addUnseen fix:** already live since 7:19 AM CT (4728009); 0 of 57 provisional rows touched since 7:15 PM CT. Closed.
- **Paper results:** nothing new since 7:20 PM (market closed): 18 filled, 6 pending, 11 vetoed, 7 skipped, 1 cancelled; 17 open, 1 closed; portfolio 9,956.15 (Dec 4). 0 skeptic verdicts yet. No strategy judged; no strategy change.
- **Journal:** 11:20 PM CT update in docs/market-journal/2026-12-06.md (866a45c): ES −0.39%, NQ −0.64% at 11:10 PM CT; Taiex −4.1%, Kospi +1.2%, Nikkei flat; BTC $47,721; F&G 6. Sourced; record only.
- **Changed (client only, CC-31, Live view upgrade), live 11:25 PM CT:** 46669f8, build id 2026-12-07T05:24:53.083Z. Header bell chip next to Live: a ring fills toward the next bell with a countdown (Bell in 9h 10m / Close in …; m:ss and amber pulse in the last 10 min; gold "Opening bell"/"Closing bell" flash for 60 s). NYSE holidays and 1 PM early closes 2026–27 in lib/live/bell.ts (display only). Recomputed once a second. Client vitest 174/174 (7 new), vue-tsc clean, vite ok; headless boot tv/phone 0 console errors (login page only); chip states checked in a static render. Not yet seen signed in.
- **Next:** Monday's open fills (skeptic shadow verdicts), counterpart 10:30 AM ET, AAPL/AON vs the 15% cap, the bell chip ringing at 9:30 ET, Live view upgrade until Dec 10.

## 2026-12-07 3:20 AM CT: scheduled check (pre-market)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running; skeptic shadow; news feed 0 h old. MongoDB ping ok (read-only). lq_jobs 34, all done. Error log untouched since Dec 6 12:18 PM CT. Probes: Yahoo 200, SEC 200 (Nasdaq/Google curl probes need the app's headers/params; app-side fetches are current). Data as of Dec 4 is current before Monday's open.
- **Paper results:** nothing new since 11:20 PM (pre-market): 18 filled, 6 pending (Monday open), 11 vetoed, 7 skipped, 1 cancelled; 17 open, 1 closed; portfolio 9,956.15 (Dec 4). 0 skeptic verdicts yet. No strategy judged; no strategy change.
- **Journal:** docs/market-journal/2026-12-07.md (712308f): ES −0.13%, NQ −0.48% at 4:12 AM ET (−0.4%/−0.8% around 2 AM ET); Taiex −5.07% on the Nvidia probe; VIX 21.98 and 10-year 5.02% (Friday); Fed Wed (hike ~92–97% priced), CPI Thu; BTC $48,664, F&G 6. Sourced; record only.
- **Changed (API, CC-31, data freshness), live 3:25 AM CT:** 2a9616b. Root cause of the empty RIVN/VRTX Google backfill: SEC names "Rivian Automotive, Inc. / DE" and "VERTEX PHARMACEUTICALS INC / MA" kept a spaced state suffix in the quoted query, which matched 0 items (curl check: 0 with the suffix, 100 without). New `googleName()` in core/news.ts drops it; same query otherwise. Fetching only; veto and scoring rules unchanged (both stocks just get Google news like the other 248). Server vitest 411/411 (2 new), tsc clean, health ok after the restart. The backfill retries both on the next 10-minute ticks.
- **Next:** confirm RIVN/VRTX Google rows land; Monday's open fills (skeptic shadow verdicts), counterpart 10:30 AM ET, AAPL/AON vs the 15% cap, bell chip at 9:30 ET, Live view upgrade until Dec 10.

## 2026-12-07 7:20 AM CT: scheduled check (pre-market)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, pid unchanged since the 3:25 AM CT deploy); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running; skeptic shadow; `info.newsFeed` 0 h old, stale false (good before 8:30 CT). MongoDB ping ok (read-only). lq_jobs 35, all done; none stuck or failed. Error log untouched since Dec 6 12:18 PM CT; out log only the usual Google 429 retries (VRTX, ZM) and sentiment captures (1,027 stock headlines 3:55 AM CT, 480 at 7:05 AM CT). **RIVN/VRTX fix confirmed:** Google rows landed at 3:25–3:26 AM CT (RIVN 257, VRTX 196 Google items). Sources: Nasdaq and SEC ok on the Dec 4 nightly; Google/Yahoo current via the app. Data as of Dec 4 is current before Monday's open.
- **Paper results:** nothing new since 3:20 AM (pre-market): 18 filled, 6 pending (fill at today's open), 11 vetoed, 7 skipped, 1 cancelled; 17 open, 1 closed; portfolio 9,956.15 (Dec 4; cash 4,438.34). 0 skeptic verdicts yet. No strategy judged; no strategy change.
- **Journal:** docs/market-journal/2026-12-07.md, 7:20 AM CT update (5a3f620): ES −0.39%, NQ −1.09% at 7:08 AM CT; VIX 22.72; 10-year 5.03%; Nvidia −5.7% pre-market (10-Q delay, control weaknesses), semis weak, hyperscalers up; Tesla −8.5% (SpaceX talks ended); Trump wants a "giant" cut while a Fed hike Wed is ~95% priced; CPI Thu; BTC $46,463, F&G 6. Sourced; record only.
- **Changed (client only, CC-31, Live view), live 7:21 AM CT:** d4b772f. The bell chip now tags the 23/5 extended session while the regular market is closed: `Pre-market` (blue), `After-hours` (amber), `Overnight` (violet), `PRE`/`AH`/`ON` on phones, hours in the hover text. New `extOf()` in `lib/live/bell.ts`; display only, no trading logic, no API restart. Client vitest 175/175 (1 new test), vue-tsc clean, bundle check ok; headless shot reached the login page only (0 console errors; no signed-in look). DESIGN.md updated.
- **Next:** Monday's open fills (skeptic shadow verdicts), counterpart 10:30 AM ET, AAPL/AON vs the 15% cap, bell chip at 9:30 ET (the session tag should drop at the open), a signed-in look at the new tag, Live view upgrade until Dec 10.

## 2026-12-07 ~8:50 AM CT: 23/5 session clock (display; paper fills stay core)

- US exchanges moved to 23/5 on Sun Dec 6, 2026 9:00 PM ET (night, pre-market, core, after-hours, daily pause 8–9 PM ET; weekends and holidays still closed).
- Server `market-time.ts` and the Live bell/closed-market line now name those sessions. Paper fills, open-fill (today already filled 1 order at the 9:30 ET open), the hourly/4h ladder and official position marks stay on the core session. Extended quotes on the Live index chips are information only.
- Health reports `session` (not part of `ok`). Nightly, journal and news timing unchanged (nightly still after 5 PM ET on a session day).

## 2026-12-07 ~11:17 AM CT: scheduled 4-hour review (market open)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 2026-12-07 11:30 ok, 1 account, 0 paused, 0 behind), session core, 0 queued, 0 running; skeptic shadow; news feed 0.1 h old. MongoDB ping ok (read-only). lq_jobs: all done (openfill 2026-12-07, intraday 10:30 and 11:30, journal and halving jobs, boot checks); none stuck or failed. Error log: nothing new since the Dec 6 skeptic DI crash; out log only a Google 429 retry (CDNS). Sources: Nasdaq and SEC ok on the Dec 4 nightly; Google News current; intraday Yahoo bars 250/250. Nothing broken.
- **Paper results since 7:20 AM:** open-fill at 9:30 ET filled 1 of 6: DOCU (PEAD) 2 sh @ $89.43. Skipped 5: AAPL, AON (RSI2) by the open risk cap (4% of equity to stops); PYPL, ICE, BNY (Double 7) by sleeve full (20% per strategy). The 9:22 AM journal pulse said all 5 were the risk cap; corrected in today's journal. Totals: 19 filled, 12 skipped, 11 vetoed, 1 cancelled, 0 pending; 18 open, 1 closed. Six skeptic shadow verdicts, all PASS (DOCU flagged a moderate downgrade headline). Portfolio about $9,841 at intraday marks (estimate; official $9,956.15 on Dec 4); cash $4,259.47. Open by strategy (market value): Double 7 5 ($1,934), 52w-high 5 ($1,892), RR 4h 2 ($771), RR 1 ($447), Cipher 1 ($356), PEAD 1 ($182). Too few trades to judge anything; no strategy change.
- **Oddity (minor, fixed):** "What happened today" (Portfolio details) left out today's 5 open skips, because a skip at the open has no fillDate and its signalDate is Friday. Now it uses the ET date the order was settled.
- **Journal:** docs/market-journal/2026-12-07.md, 11:18 AM CT review notes: S&P −0.95%, Nasdaq −1.46%, Dow −0.48%, VIX 23.64, 10-year 5.016%; NVDA −5.6%, SMH −3.8%, Micron −8.6% (Bernstein downgrade), TSLA −10.6%; Huang House hearing Dec 10; BTC $47,462, F&G 6. Sourced; record only.
- **Changed (CC-31, Live view + small API fix), live 11:23 AM CT:** (1) Live header "Today" scorechip: ringed pips for bought / sold / vetoed / skipped with every event and its reason on hover, click opens Portfolio details, pops when counts change; `lib/live/tally.ts`. (2) `PaperService.skipDay()` puts open-fill skips on the day they happened. Display only, no trading logic. Client vitest 178/178 (3 new), server spec 7/7 (5 new), vue-tsc and tsc clean, headless boot 0 console errors (login page only; no signed-in look). DESIGN.md updated.
- **Next:** a signed-in look at the chip, how often the open risk cap and sleeve-full bind in this selloff (track the 5 skipped names this week), Fed Wed, CPI Thu, Nvidia 10-Q by Dec 9, Live view upgrade until Dec 10.


## 2026-12-07 ~3:25 PM CT: scheduled 4-hour review (after close)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable; restarted by the 3:27 PM CT deploy, same health after); /api/lquid/health ok on all 4 checks (SPY 2026-12-04, dailyJob 2026-12-04 ok, intraday 2026-12-07 16:00 ok, 1 account, 0 paused, 0 behind), session After-hours, 0 queued, 0 running; skeptic shadow; news feed 0.1 h old. Error log untouched since Dec 6; out log only Google 429 retries and intraday bars 250/250 each hour. Tonight's nightly (after 5 PM ET) not run yet, as expected. Nothing broken.
- **Paper results since 11:17 AM:** the 1:30 PM ET Range 4h pass stopped out both of Friday's 4h trades, filled at the 4h bar's open because it gapped below the stop: NVDA 3 sh @ $129.54 (−$28.68, −2.02R) and CRDO 4 sh @ $96.99 (−$29.92, −1.61R). Same pass: NVDA and ALAB vetoed on news again (legal; offering); TSM, ARM, CDNS queued for tomorrow's open (skeptic shadow: TSM VETO, ARM / CDNS PASS; shadow changes nothing). No skips. Portfolio totals: 16 filled, 12 skipped, 15 vetoed, 1 cancelled, 3 pending; 16 open, 3 closed (all Range 4h stops, −$78.06). Cash $5,036.04 (up from $4,259.47 after the two exits). About $9,835 at 3:30 PM ET marks (estimate; official $9,956.15 on Dec 4). Open by strategy: Double 7 5 ($1,935, about flat), 52w-high 5 ($1,884, −$71.61 unrealized), RR 1 ($447), Cipher 1 ($357), PEAD 1 ($176). Oddity, by spec not a bug: a gap-through stop on a 4h bar fills at that bar's open but is booked when the bar closes (4h later), so R can be worse than −1 (NVDA −2.02R). Too few trades to judge; no strategy change.
- **Journal:** docs/market-journal/2026-12-07.md close summary: S&P −1.02% (7,222.54), Nasdaq −1.49%, Dow −0.67%, Russell −1.72%; VIX 23.26 to 23.33; 10-year 5.00% (−2 bp); NVDA −5.7%, SMH −4.0%, MU −6.7%; TSLA −10.4% (SpaceX talks ended); BTC $47,577, F&G 6; Nvidia 10-Q due Wed Dec 9, Huang closed hearing Thu Dec 10; Fed hike priced Wed, CPI Thu. Sourced; record only.
- **Changed (CC-31, Caps bound tracking), live 3:27 PM CT, commit f1a7a85:** `pf.capBinds` (server `core/capbinds.ts`) counts, per portfolio cap over the last 5 sessions, the signals it blocked (skips) and the fills it cut below the risk budget (`sizing.binding`). Shown as a muted line under "What happened" in Portfolio details and in the Today chip hover (`lib/live/caps.ts`). Real data now (Dec 2 to Dec 7): open risk cap 2 skipped + 1 trimmed (AAPL, AON; DOCU); sleeve full 9 skipped + 2 trimmed; position cap 1 skipped, 10 set the size. Display only, no trading logic. Client vitest 182/182 (4 new), server vitest 423/423 (3 new), vue-tsc and tsc clean, headless boot 0 console errors (login page only). DESIGN.md updated.
- **Next:** tomorrow's open for TSM, ARM, CDNS; tonight's nightly and official equity; watch the Caps bound line through Fed Wed / CPI Thu; Nvidia 10-Q by Wed Dec 9, Huang hearing Thu; Live view upgrade until Dec 10.

## Dec 7, 2026 ~7 PM CT run (Captian, 4-hour review)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable); /api/lquid/health ok on all 4 checks (SPY 2026-12-07, dailyJob 2026-12-07 ok at 4:42 PM CT, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running; skeptic shadow; news feed 2.6 h old. MongoDB ping ok (read-only). lq_jobs 50, all done; none stuck or failed. Error log untouched since Dec 6. Nightly sources: Nasdaq 250/250, SEC 250/250, Google 202 ok + 48 from top-up (4 retried after 429), sentiment 2,007 headlines; Yahoo news 429 as documented (not used). Data as of Dec 7 is current. Nothing broken.
- **Paper (since the 3:27 PM CT run):** official equity $9,844.71 (−1.12% on the day; −1.55% since start vs SPY −2.40%, QQQ −3.32%). Nightly stops: OKTA (52w high) −$37.23, UBER (Range) −$10.05; 5 closed, all stops, −$125.34. 16 signals → 11 queued for the open (10 Double 7 + BLK RSI2; BLK under both) plus TSM, ARM, CDNS; 5 vetoes (AMD, VRT, GEV, KKR, DAL). Skeptic shadow: TXN REDUCE, rest PASS. Odd but expected: 14 pending vs $5,910 cash, so caps will skip some. Too few trades to judge; no change.
- **Journal:** 2026-12-07 evening update added (futures, Fed odds, BTC $46,982, F&G 7, nightly results). Sourced.
- **Changed (CC-31 / Live upgrade, race chip), live 7:19 PM CT:** header chip "Ahead of S&P +0.8 pp" with a small track: LQUID, S&P 500 and Nasdaq-100 as runners placed by return since the start (`pf.returnPct`, `pf.benchmarks`), LQUID glows and pulses while it leads, hover ranks all three; click opens Portfolio details. `lib/live/race.ts`, display only, hidden under 560 px, no motion with reduced motion. Client vitest 186/186 (4 new), vue-tsc clean, headless boot 0 console errors (login page only). DESIGN.md updated.
- **Next:** tomorrow's open (14 pending, cap skips); Fed starts Tue, decision Wed; Nvidia 10-Q by Wed; CPI and Huang hearing Thu; Live view upgrade until Dec 10.

## 2026-12-07 11:19 PM CT: scheduled review (late)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, pid 2716977 since the 3:27 PM CT API deploy); /api/lquid/health ok on all 4 checks (SPY 2026-12-07, dailyJob 2026-12-07 ok at 4:42 PM CT, intraday 16:00 ok, 1 account, 0 paused, 0 behind), session Overnight, 0 queued, 0 running; skeptic shadow; news feed 0 h old. MongoDB ping ok (read-only). lq_jobs 50, all done; none stuck or failed. Error log untouched since Dec 6. Since 7 PM: halving estimate 6:07 PM CT ok, journal snapshot 6:08 PM CT (BTC $47,738, F&G 6), sentiment captures 7:47 and 10:57 PM CT, one Google 429 retry (KLAC). Data as of Dec 7 is current. Nothing broken.
- **Paper (since the 7 PM CT run):** no new orders, fills, positions, ledger or equity rows (market closed; overnight session is limit-only and LQUID does not trade it). Equity $9,844.71 unchanged; 14 orders still pending for the open. No strategy judged.
- **Journal:** 2026-12-07 entry already complete (close, evening update, nightly results); the 6:08 PM CT snapshot refreshed BTC/ETH/F&G in the collection. No new numbers added.
- **Changed (CC-31 / Live upgrade, desk leader crown), live 11:23 PM CT:** gold crown above the pill of the desk leading on open paper P&L (only when it is up), also on the 2D grid; hover names the leader and the runner-up. `lib/live/leader.ts`, display only, no draw calls. Client vitest 190/190 (4 new), server 423/423, vue-tsc clean, headless boot 0 console errors (login page only). DESIGN.md updated.
- **Next:** the open (14 pending, cap skips, first skeptic shadow verdicts on fills); Fed Tue/Wed; Nvidia 10-Q; CPI Thu; Live view upgrade until Dec 10.

## 2026-12-08 3:18 AM CT: scheduled review
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on); /api/lquid/health ok on all 4 checks (SPY 2026-12-07, dailyJob 2026-12-07 ok at 4:42 PM CT, intraday 16:00 ok, 1 account, 0 paused, 0 behind), session Pre-market, 0 queued, 0 running; skeptic shadow; news feed 0 h old. MongoDB ping ok (read-only). lq_jobs 50, all done; none stuck or failed. Error log untouched since Dec 6. Since 11:19 PM: halving estimate 12:07 AM CT ok, sentiment captures 1:47 and 2:07 AM CT, one Google 429 retry (KLAC). Probes: Yahoo chart and Yahoo news search 200. **Found:** the Dec 7 nightly news pass got one Yahoo 429 on its first stock and stopped Yahoo for the whole run (0 of 250 Yahoo calls). Fixed below.
- **Paper (since the 11:19 PM CT run):** no new orders, fills, positions, ledger or equity rows (overnight, LQUID does not trade it). Equity $9,844.71 (Dec 7), cash $5,910.50; 14 orders pending for the open (orders to date: 19 filled, 12 skipped, 20 vetoed, 1 cancelled). No strategy judged.
- **Journal:** new docs/market-journal/2026-12-08.md (overnight, sourced, as-of times): ES +0.55%, NQ +0.91% at about 3:10 AM CT, VIX 22.11, AI rebound after Nvidia said its 10-Q lands Wednesday; Asia higher; Fed meeting starts (about 95% priced for +25 bp Wed); BTC $47,881, F&G 7. The open and today's cash yields are marked unknown.
- **Changed (CC-31):**
  - News reliability, API live 3:24 AM CT (`472556d`): a 429 from Nasdaq, SEC, Yahoo or Alpaca now retries twice with backoff, then pauses that source for 25 stocks and probes again (stops after 3 pauses) instead of stopping it for the run. Status and log show retries and paused counts. Fetching only; vetoes and scoring unchanged. Server 426/426 (3 new). MVP-PLAN politeness line updated.
  - Live upgrade, live 3:27 AM CT (`0effd0a`): **At the open** header chip: the pending paper orders as a stack of desk-coloured tickets that deal in, the count and `at the open`; hover lists every order by desk. Gone once the open fill runs. `lib/live/queue.ts`, display only. DESIGN.md updated.
  - Brand copy (`e26525c`): visible "LQUID" written `lquid` (Race hover, Journal intro and "lquid that day" label, Crypto note, halving hover, journal "why" notes for new rows, journal format). Past journal files and stored rows left as is.
  - Client vitest 193/193 (3 new), vue-tsc clean (full `lq deploy`), headless boot 0 console errors (login page only).
- **Next:** check the 9:30 open fill (14 pending, cap skips, first skeptic shadow verdicts on fills) and that the chip clears; tonight's nightly news line should show Yahoo ok or paused counts; Fed Wed; Nvidia 10-Q Wed; CPI and Huang hearing Thu; Live view upgrade until Dec 10.

## 2026-12-08 7:20 AM CT: scheduled check (pre-market)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable); /api/lquid/health ok on all 4 checks (SPY 2026-12-07, dailyJob 2026-12-07 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), 0 queued, 0 running; skeptic shadow; news feed 0.1 h old. MongoDB ping ok (read-only). lq_jobs 52, all done. Error log untouched since Dec 6. Probes: Yahoo 200, SEC 200, Google News 200; sentiment capture 318 ok at 5:17 AM CT. Yahoo news status still shows last night's 429 (before the pause fix); tonight's nightly is the first test. Nothing broken.
- **Paper results:** nothing new since 3:15 AM CT (pre-market): 19 filled, 14 pending (the 9:30 open), 20 vetoed, 12 skipped, 1 cancelled; 14 open, 5 closed; equity $9,844.71 (Dec 7). No strategy judged; no change.
- **Journal:** docs/market-journal/2026-12-08.md pre-market update: ES +0.43%, NQ +0.73%, YM +0.20% at about 7:12 AM CT (bounce faded from ~3 AM); VIX 22.27; NVDA +1.3% pre; BTC $47,462, F&G 7; Fed hike ~95% for Wed; 8:30 ET trade and productivity data. Sourced.
- **Changed (CC-31, learning/display), live 7:26 AM CT (`ec60526`):** **Skipped since**: the Caps bound line in Portfolio details (and the Today chip hover) now ends with how the cap-skipped signals moved from the skip-day open to the latest stored close, and the hover lists each one. Server `core/skiptrail.ts` reads `lq_daily_bars` (15 bars per skipped symbol), sent as `pf.capBinds.trail`; it never feeds a cap or rule. Answers the to-investigate item on whether skips helped or hurt. Today: 12 skips since Dec 4, avg −0.3% (3 up, 9 down). Server vitest 428/428 (2 new), tsc clean, client 194/194 (1 new), `lq deploy --fast`, health ok after the restart, error log quiet.
- **Next:** 9:30 open fill of the 14 pending (cap skips, skeptic shadow verdicts), At the open chip clears; tonight's nightly Yahoo line; Fed Wed; Nvidia 10-Q Wed; CPI and Huang hearing Thu; Live view upgrade until Dec 10.

## 2026-12-08 11:17 AM CT: scheduled review (market hours)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable, up 3 h); /api/lquid/health ok (1 account, 0 paused, 0 behind 2026-12-07), skeptic shadow, news feed 0 h old; `/status` 401 without login (correct). MongoDB ping ok (read-only). lq_jobs 56, all done. Error log untouched since Dec 6. Intraday 10:30 and 11:30 passes 250/250; watch passes quotes 251 ok; mark refresh ok; only Google 429 retries. Nothing broken.
- **Paper (since 7:20 AM):** openfill 2026-12-08 ok, 0 filled: all 11 daily orders skipped by caps (10 Double 7 "sleeve full", BLK RSI2 "open risk cap"); cash unchanged $5,910.50. TSM, ARM, CDNS (Range 4h) pending for the next 4h bar. Orders to date: 19 filled, 23 skipped, 20 vetoed, 1 cancelled, 3 pending. Odd but by spec: the skeptic logged shadow REDUCE verdicts for TXN and WMT even though both were then skipped. Double 7's sleeve is full, so its new signals keep skipping until it exits; this is the cap working, not a bug. No strategy judged.
- **Journal:** 2026-12-08 midday update (S&P +0.10%, Nasdaq +0.30%, Russell −0.71%, VIX 22.53, 10-year 4.98%, software rally, BTC $46,363, F&G 7). Sourced. Note for the automated pulse routine: its lines say "LQUID:"; visible copy should be `lquid`.
- **Changed (CC-31 / Live upgrade), client live 11:21 AM CT:** the At the open chip kept saying "3 at the open" all day for Range 4h orders that actually fill at the next 4h bar. `fillWhen()` in `lib/live/queue.ts` now labels intraday desks (`_1h`/`_4h`) `next 4h bar` / `next 1h bar` (mixed queue: `pending`, hover tags each desk); pending trade cards use the same label. Display only. Client vitest 195/195 (1 new), `lq client` (vue-tsc + vite), headless boot 0 console errors (login page only). DESIGN.md updated.
- **Next:** 1:30 PM ET Range 4h pass (TSM, ARM, CDNS); tonight's nightly Yahoo line and official equity; Fed Wed; Nvidia 10-Q Wed; CPI and Huang hearing Thu; Live view upgrade until Dec 10.

## 2026-12-08 3:23 PM CT: scheduled review (after the close)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable); /api/lquid/health ok on all 4 checks (SPY 2026-12-07, dailyJob 2026-12-07 ok, intraday 2026-12-08 16:00 ok, 1 account, 0 paused, 0 behind), session after-hours, 0 queued, 0 running; skeptic shadow; news feed 0.1 h old. MongoDB ping ok (read-only). lq_jobs 61, all done; intraday 12:30–16:00 passes 250/250. Error log untouched since Dec 6; out log only Google 429 retries. Nightly (Dec 7) news: Nasdaq, SEC, Google ok; Yahoo 0/250 (HTTP 429) on Dec 7, before the 3:24 AM backoff fix, so tonight's nightly is its first real test. Nothing broken.
- **Paper (since 11:17 AM):** Range 4h filled TSM 1 @ $343.52 and ARM 3 @ $155.48; CDNS cancelled (opened 293.23 above the 292.45 buy zone). Orders to date: 21 filled, 23 skipped, 20 vetoed, 2 cancelled, 0 pending. Odd but by spec: the skeptic's shadow verdict on TSM was VETO and it filled anyway (shadow records only). Cash $5,100.54; official equity still Dec 7 $9,844.71 until tonight's nightly. No strategy judged.
- **Journal:** close section in docs/market-journal/2026-12-08.md (S&P +0.48%, Nasdaq +0.84%, Dow +0.63%, Russell −0.32%, VIX 21.65, 10-year 5.00%, cyber/software rebound, NVDA −0.8%, Fed hike expected Wed, BTC $47,459, F&G 7). Sourced. The hourly pulse routine still writes "LQUID:" (it is outside the repo; Captian should switch it to `lquid`).
- **Changed (CC-31 / Live upgrade), live 3:29 PM CT:** cancelled orders were invisible on Live (today's CDNS cancel showed nowhere). The server now adds `cancel` events (with `statusReason`) to `pf.events`; the Today chip shows a muted slash pip and hover line `Cancelled CDNS (Range 4h) · opened 293.23, above the buy zone 292.45`; Portfolio details "What happened" says Cancelled. Display only. Server 425/425, client 196/196 (1 new), tsc, `lq deploy --fast` health ok, headless boot 0 console errors.
- **Next:** tonight's nightly (Yahoo news line after the backoff fix; official equity with TSM/ARM); Fed Wed; Nvidia 10-Q Wed; CPI and Huang hearing Thu; Live view upgrade until Dec 10.

## 2026-12-08 7:25 PM CT: scheduled review (evening)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable; restarted by the 7:28 and 7:31 PM CT API deploys, health ok after each); /api/lquid/health ok on all 4 checks (SPY 2026-12-08, dailyJob 2026-12-08 ok at 4:45 PM CT, intraday 16:00 ok, 1 account, 0 paused, 0 behind 2026-12-08), 0 queued, 0 running; skeptic shadow. MongoDB ping ok (read-only). lq_jobs 66, all done (nightly, 2 journal snapshots, halving, boot checks). Error log untouched since Dec 6. Nightly: bars 254 ok; earnings 42 stored; Nasdaq 250/250, SEC 250/250, Google 197 ok + 53 fresh from top-up, 0 failed; **Yahoo 0 ok again** (429 from the first stock, paused 3×, stopped). Root cause found and fixed below.
- **Paper (since 3:23 PM CT):** no fills or exits after the close. Nightly 19 signals: 13 pending for Wednesday's open (Range Reversion NVDA, CRWV; Double 7 ×11), 6 news-vetoed (UNP ×2, SBUX, XEL, CSX, DAL). Skeptic shadow: VETO NVDA and CRWV (10-Q delay headlines + large drops), REDUCE NXPI. Orders to date: 21 filled, 23 skipped, 26 vetoed, 2 cancelled, 13 pending. Positions 16 open (Double 7 5, 52w-high 4, Range 4h 2, PEAD 1, Cipher 1, retired random_4h 3 frozen), 5 closed, realized −$125.34 (all stops). Official equity **$9,868.70** (Dec 8), cash $5,100.54. Odd but by spec: Double 7's sleeve is full, so its 11 queued buys will likely skip again. No strategy judged.
- **Journal:** evening section in docs/market-journal/2026-12-08.md (official closes, futures −0.35%/−0.46% before the Fed, BTC $47,362, F&G 5 for Dec 9, nightly paper results). Sourced.
- **Changed (CC-31, data reliability), API live 7:31 PM CT (`27c3816`):** Yahoo news had stored **0 headlines ever**. Test from the server: Yahoo's search answers 429 to the Chrome-style UA the news layer sent (12/12) and 200 to the plain `Mozilla/5.0 (lquid research)` UA the Yahoo chart provider already uses (12/12). The news call now uses that UA, plus a rolling Yahoo top-up (4 stocks per 10-minute tick, stalest first, 30 min cooldown after a 429; the nightly skips stocks fetched in the last 6 h). 77 Yahoo headlines stored in the first minutes. Fetching only; veto and scoring rules unchanged, but the veto now sees more headlines. Server vitest 431/431 (3 new), tsc clean, `lq api` health ok. MVP-PLAN and NEWS-SENTIMENT source tables updated. Live view upgrade not done this run (one item).
- **Next:** watch Wednesday's open for extra news vetoes from Yahoo headlines; tonight's nightly Yahoo line should read near 250 ok or "fresh from top-up"; Fed 2 PM ET Wed; Nvidia 10-Q Wed; CPI and Huang hearing Thu; Live view upgrade until Dec 10.

## 2026-12-08 ~11:20 PM CT: scheduled 4-hour review (overnight)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable; restarted by this run's 11:25 PM CT deploy, healthy after); /api/lquid/health ok on all 4 checks (SPY 2026-12-08, dailyJob 2026-12-08 ok, intraday 2026-12-08 16:00 ok, 1 account, 0 paused, 0 behind), session Overnight, 0 queued, 0 running; lq_jobs 68 done, none stuck or failed; MongoDB ping ok; news feed 0.1 h old. Sources: Nasdaq daily bars 254/254 and earnings 42 reports (nightly), Google news 197 ok + 53 from top-up (429s retried), Nasdaq news 250 ok, SEC unchanged; **Yahoo news now working:** 1,758 headlines for 90 stocks since the 7:31 PM CT fix (top-up 4 per tick; one 429 right after the restart, then clean). Error log untouched since Dec 6. Nothing broken.
- **Paper (since 7:25 PM CT):** no new orders, fills or exits (overnight). Orders to date: 21 filled, 23 skipped, 26 vetoed, 2 cancelled, 13 pending for Wednesday's open. 16 open (Double 7 5, 52w-high 4, Range 4h 2, PEAD 1, Cipher 1, retired random_4h 3 frozen), 5 closed (all stops, −$125.34). Official equity $9,868.70 (Dec 8), cash $5,100.54. No strategy judged.
- **Journal:** late section in docs/market-journal/2026-12-08.md (futures ES −0.61%, NQ −1.01% before the Fed; Asia lower; RBNZ hike; Nvidia 10-Q deadline and DOJ Megaspeed indictment; LULU −7%, SNPS +6% after hours; BTC $47,465, F&G 5). Sourced.
- **Changed (CC-31, Live view upgrade), live 11:25 PM CT:** earnings flag on Live cards: a gold `E tmrw` / `E 2d` tag on Potential Buys and In Trades cards for stocks reporting within 7 days, from the stored Nasdaq calendar (`pf.earningsAhead`, new `EarningsService.upcoming`). Today/tomorrow glow; hover gives the day and before/after the close. Display only, no rule change. Client vitest 201/201 (5 new), server 431/431, tsc clean, `lq` health ok, bundle checked, headless login page 0 console errors (signed-in floor not checked: no shot credentials on the box). None of the held or pending stocks report this week, so no flag shows on In Trades yet. DESIGN.md updated.
- **Next:** Fed 2 PM ET Wed; Nvidia 10-Q deadline Wed; watch the 13 open orders (NVDA Range buy vs the skeptic shadow veto) and any extra vetoes from Yahoo headlines; Live view upgrade window ends Dec 10.

## 2026-12-09 ~3:20 AM CT: scheduled 4-hour review (pre-market)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable, up 4 h since the 11:25 PM CT deploy); /api/lquid/health ok on all 4 checks (SPY 2026-12-08, dailyJob 2026-12-08 ok, intraday 2026-12-08 16:00 ok, 1 account, 0 paused, 0 behind), session Pre-market, 0 queued, 0 running; lq_jobs 69, all done; MongoDB ping ok (read-only); news feed 0.1 h old. Sources: Yahoo 1,933 and Google 553 headlines stored in the last 4 h (a few Google 429s, retried); Nasdaq/SEC unchanged since the nightly. Logs clean. Nothing broken.
- **Paper (since 11:20 PM CT):** no new orders, fills or exits (overnight). Orders to date: 21 filled, 23 skipped, 26 vetoed, 2 cancelled, 13 pending for the open (Range NVDA, CRWV; Double 7 ×11). 16 open (Double 7 5, 52w-high 4, Range 4h 2, PEAD 1, Cipher 1, retired random_4h 3 frozen), 5 closed (all stops, −$125.34). Official equity $9,868.70 (Dec 8), cash $5,100.54. Skeptic shadow on the queue: VETO NVDA, CRWV; REDUCE NXPI; rest PASS. No strategy judged.
- **Journal:** new docs/market-journal/2026-12-09.md (Tue closes, futures ES −0.43% / NQ −0.80% at ~3:11 AM CT, VIX 22.58, Asia chips lower, Nvidia 10-Q deadline today, Fed +25 bp ~95% at 2 PM ET, BTC $48,344, F&G 5). Sourced.
- **Changed (CC-31, Live view upgrade), live 3:25 AM CT:** skeptic badge on pending buy cards: a shield `Veto` / `Trim ×0.75` tag from the order's stored skeptic verdict, dashed while in shadow (recorded only); hover gives the first reason and what it does. Today it marks NVDA and CRWV (Veto) and NXPI (Trim). Display only, no rule change. Client vitest 206/206 (5 new), vue-tsc clean, `lq client` live, headless login page 0 console errors (signed-in floor not checked: no shot credentials on the box). DESIGN.md updated.
- **Next:** the open (13 pending; Double 7 sleeve full, so skips likely; NVDA/CRWV fill despite the shadow veto); Nvidia 10-Q by end of day; Fed 2 PM ET; AVGO/ADBE after the close; CPI and Huang testimony Thu; Live view upgrade window ends Dec 10.

## 2026-12-09 5:45 AM CT: two new paper sleeves (Jeremy t2879u/t2880u)

- **Changed:** `wolfe_wave@1.0.0` (daily Wolfe Wave 5-point wedge on the lquid universe, nightly engine, managed stop and target) and `session_model@1.0.0` (Asia range, London sweep, New York reclaim long on ES=F / NQ=F 15-minute bars, flat by 15:00 CT; own 5-minute service). Both are sleeves of the shared $10,000 pool with the same caps (5% per trade, 20% per sleeve). Rules are frozen in docs/WOLFE-WAVE.md and docs/SESSION-MODEL.md. Forward results only from 2026-12-09; no backtest used to choose or tune anything.
- **Sanity (counts only):** Wolfe fires about 55 times a year across the universe; the session model about one long per two weeks across both instruments (short side observed only, the pool is long-only). Neither is shown as performance.
- **Not changed:** other strategies, caps, the nightly job, the Lab. No desk on the 3D floor (art is baked for 10 desks).
- **Next:** first Wolfe signals at tonight's close (fills at the 12/10 open); first session read today after 08:30 CT. Off switch for the session service: `LQUID_SESSION=off` (Jeremy, env).

## 2026-12-09 ~7:20 AM CT: scheduled 4-hour review (pre-open)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable, up since the 7:14 AM CT Trades page deploy); /api/lquid/health ok on all 4 checks (SPY 2026-12-08, dailyJob 2026-12-08 ok, intraday 2026-12-08 16:00 ok, 1 account, 0 paused, 0 behind), session Pre-market, 0 queued, 0 running; skeptic shadow; news feed 0.1 h old. lq_jobs 71, all done (since 3:20 AM CT: 2 boot_check, 1 halving_estimate); none stuck or failed. MongoDB ping ok (read-only). Sources since 3:20 AM CT: Yahoo 1,306 headlines (86 stocks) and Google 521 (71 stocks), both still writing at 7:24 AM CT; Nasdaq/SEC unchanged since the nightly (nightly only). Error log untouched since Dec 6; out log clean startup. Nothing broken.
- **Paper (since 3:20 AM CT):** no orders, fills, exits or ledger rows (pre-market). Orders to date: 21 filled, 23 skipped, 26 vetoed, 2 cancelled, 13 pending for the open (Range NVDA, CRWV; Double 7 ×11). 16 open (Double 7 5, 52w-high 4, Range 4h 2, PEAD 1, Cipher 1, retired random_4h 3 frozen), 5 closed (−$125.34). Official equity $9,868.70 (Dec 8), cash $5,100.54. New sleeves: wolfe_wave 0 orders (first signals at tonight's nightly), session_model 0 day records (service reads 08:30 to 15:10 CT; expected empty before the open). Odd, minor: lq_news_status still shows Yahoo "failed" from the Dec 8 nightly (before the 7:31 PM CT fix); the top-up is storing fine, tonight's nightly should replace it. No strategy judged.
- **Journal:** pre-open section in docs/market-journal/2026-12-09.md (`d3a3aa2`): futures pared losses (ES −0.20%, NQ −0.38% at 7:15 AM CT), VIX 22.02, 10-year just under 5%, NVDA +1.9% pre-market before its 10-Q deadline, Match Act draft hits chip equipment (ASML −2.7%), MSFT −2.7%, Fed +25 bp ~95% at 2 PM ET, BTC $49,672, F&G 5. Sourced; no live pre-open 10-year print found, so none given.
- **Changed (CC-31, Live view upgrade), live 7:32 AM CT (`952906e`):** Power of Three chip in the Live header for the new session_model sleeve (it has no desk on the floor): Asia / London / New York segments fill with the clock (live one glows), the phase and % through it, and an ES / NQ pip from the stored day read (`GET /lquid/session?days=1`, 5-minute load): check = long entered, amber arrow = swept and watching, muted = observed only or no setup, dashed = no read yet. Hover in words. Display only, no rule change. Client vitest 220/220 (5 new), server 452/452, vue-tsc clean, `lq client` live, headless login page 0 console errors (signed-in floor not checked: no shot credentials on the box). DESIGN.md updated. Did not touch the Trades page work (`e5520bc`, `f5962bd`).
- **Next:** the open (13 pending; Double 7 sleeve full, so skips likely; NVDA/CRWV fill despite the shadow veto); first session_model read after 08:30 CT (the chip should switch from dashed to a real state); Nvidia 10-Q by end of day; Fed 1 PM CT; AVGO/ADBE after the close; CPI Thu; Live view upgrade window ends Dec 10.

## 2026-12-09 ~11:25 AM CT: scheduled review (midday)
- **Health:** site and public API 302 to /__login as expected; pm2 advanta-api online (watch on; restarted by the 11:29 AM CT strategy_weighting deploy and this run's 11:37 AM CT health deploy, healthy after); /api/lquid/health ok on all 4 checks (SPY 2026-12-08, dailyJob 2026-12-08 ok, intraday 2026-12-09 11:30 ET ok, 1 account, 0 paused, 0 behind); lq_jobs 74, all done (since 7:20 AM CT: openfill, 2 intraday), none stuck or failed; MongoDB ping ok (read-only); transactions on. Sources: news feed 0.1 to 0.2 h old (Google with a few 429 retries; Yahoo writing), intraday bars 250/250 each hour, mark refresh 16/16 every 5 min, session_model reading ES/NQ every 5 min. Error log untouched since Dec 6; one Lab pass timeout at 7:05 AM CT (Lab only). Nothing broken.
- **Paper (since 7:20 AM CT):** open fill 9:32 AM CT: Range NVDA 3 @ $130.03 and CRWV 7 @ $44.74 (both skeptic shadow-VETO, recorded only), Double 7 PTON 3 @ $5.50; 10 Double 7 buys skipped (sleeve full). Orders to date: 24 filled, 33 skipped, 26 vetoed, 2 cancelled, 0 pending. 19 open (Double 7 6, 52w-high 4, Range 2, Range 4h 2, PEAD 1, Cipher 1, retired random_4h 3 frozen), 5 closed (all stops, −$125.34). Cash $4,380.73; official equity $9,868.70 (Dec 8, next at the nightly). Marks at 11:20 AM CT: NVDA +$7.28, CRWV +$12.65, NET −$15.97, TGT −$13.56. session_model first day: ES London swept the Asia high (short side, observed only) and was invalidated; NQ no sweep; no trade. Odd: none. No strategy judged.
- **Journal:** midday section in docs/market-journal/2026-12-09.md (`c4543ef`): indexes flat (S&P −0.15%), VIX 21.75, 10-year 4.969%, sectors, MU +9.9% on the CHIPS Act buyback unlock, MSFT −4% (EU Azure gatekeeper, Copilot concerns), NVDA +2.2% with no 10-Q on EDGAR yet, BTC $50,809 (+7.4%, Google quantum paper, short squeeze), F&G 5. Sourced.
- **Changed (CC-31, Live view upgrade), live 11:30 AM CT (`ae53b48`):** R runway on In Trades cards: a thin track from the stop (−1R) through an entry tick to the target (or +1R when the strategy has none) with a glowing price dot; hover gives stop, entry, target, price and open R. From stored stop/target; display only, no rule change. Client vitest 234/234 (5 new), vue-tsc clean, `lq client` live, headless login page 0 console errors (signed-in floor not checked: no shot credentials on the box); mock render checked. DESIGN.md updated.
- **Changed (CC-31, reliability), live 11:37 AM CT (`a8b1137`):** `info.sessionModel` in /api/lquid/health: today's newest session read, age, per-instrument status, window and a stale flag (20 min, from 08:50 CT); `lq check` prints it. Info only, not part of `ok`. Server vitest 471/471 (3 new), tsc clean, `lq api` health ok. DEPLOY.md updated.
- **Strategies:** new docs/EXIT-REVIEW.md records Jeremy's Dec 9 rule (guessed stops / targets / trails reviewed from forward paper trades only, shipped as new versions; pattern exits untouched), lists the guessed dials per strategy and proposes a 30-closed-trade minimum per version. 5 closed trades today, so nothing reviewed. strategy_weighting@1.0.0 (t2911u) went live at 11:29 AM CT from another session; every weight is 1.0 today, so sizing is unchanged.
- **Next:** Fed 1 PM CT and Warsh 1:30 PM; Nvidia 10-Q by end of day; AVGO/ADBE after the close; first wolfe_wave signals at tonight's nightly; CPI Thu; Live view upgrade window ends Dec 10.

## 2026-12-09 ~3:25 PM CT: scheduled review (after the close)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, up since 2:28 PM CT); /api/lquid/health ok on all 4 checks (SPY 2026-12-08, dailyJob 2026-12-08 ok, intraday 2026-12-09 16:00 ET ok, 1 account, 0 paused, 0 behind), 0 queued / 0 running; news feed 0 h old; session_model read 13 min old (ES invalidated, NQ no sweep). MongoDB ping ok (read-only). lq_jobs 88, all done, none stuck or failed. Intraday bars 250/250 each pass. Error log: only the 2:24 PM CT TierService boot crash, already fixed by `c82e6ee` (clean since). Today's nightly runs after 4 PM CT. Nothing broken.
- **Paper (since 11:25 AM CT):** no new orders, fills, exits, ledger rows or skeptic verdicts. Orders to date: 24 filled, 33 skipped, 26 vetoed, 2 cancelled, 0 pending. 19 open (3 frozen random_4h), 5 closed (all stops, −$125.34). Cash $4,380.73; official equity $9,868.70 (Dec 8; next at the nightly). Open marks at the 15:30 ET bar sum to about −$14; best open R: ARM (Range 4h) +0.76R, CRWV +0.73R, NVDA +0.44R. No strategy judged.
- **Journal:** after-the-close section in docs/market-journal/2026-12-09.md (`a3c1493`): S&P +0.01%, Nasdaq +0.16%, Dow −0.01%, Russell +0.68% after −1.4% lows on the Fed's +25 bp and two-more-hikes 2027 dots; VIX 20.73, 10-year 4.937%; SMH +3.0%, MU +11.1%, MSFT −4.0%, ADBE −5.7%; AVGO beat (+2% after hours), ADBE weak FY27 guide (−7% after hours); BTC $50,218, F&G 5. Nvidia 10-Q status unknown at write time (deadline 4:30 PM CT). Sourced.
- **Changed (CC-31, Live view upgrade), live 3:26 PM CT (`2673aa3`):** hot hand flame: an orange flickering flame tag with the open R on the one In Trades card furthest along its R runway, only from +0.5R (none on a flat or losing book). Same R as the runway; display only, no rule change. Client vitest 245/245 (4 new), vue-tsc clean, `lq client` live, headless login page 0 console errors (signed-in floor not checked: no shot credentials on the box). DESIGN.md updated.
- **Strategies:** 5 closed trades total, below the 30-per-version exit-review minimum (docs/EXIT-REVIEW.md); nothing reviewed or changed.
- **Next:** tonight's nightly (official equity, first wolfe_wave signals); Nvidia 10-Q outcome; AVGO/ADBE reactions at the open; CPI Thu; Live view upgrade window ends Dec 10.

## 2026-12-09 7:21 PM CT: scheduled review (evening)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable); /api/lquid/health ok on all 4 checks (SPY 2026-12-09, dailyJob 2026-12-09 ok at 4:44 PM CT, intraday 16:00 ok, 0 behind); queue 0/0, lq_jobs 92 all done. MongoDB ping ok (read-only). Nightly news: Nasdaq 250/250, SEC 250/250, Yahoo 122 ok / 0 failed (first clean Yahoo nightly since the backoff fix), Google 194 ok, 5 retried after 429, 0 failed. Error log: only the 2:23 PM CT TierService boot error from the first strategy-lifecycle deploy (rolled back, fixed in `c82e6ee`); nothing since. Nothing broken.
- **Paper (since 3:25 PM CT):** exits on signal TGT (Cipher) −$12.73, AAPL (Double 7) +$3.53, ABT (Double 7) +$16.34. 18 signals: 11 news-vetoed, 8 pending for the open (SNPS PEAD; Double 7 ×7), skeptic shadow PASS ×8. Orders to date: 24 filled, 33 skipped, 37 vetoed, 2 cancelled, 8 pending. 16 open (3 frozen random_4h), 8 closed (net −$118.20). Official equity Dec 9 $9,861.51 (−$7.19), cash $5,512.15. No Wolfe Wave signal yet; Power of Three ES invalidated, NQ no sweep. No strategy judged (8 closed trades).
- **Odd:** 15 of 20 "offering" news vetoes to date rested only on holder share sales ("Brady Brewer sells 2,229 Starbucks shares", "Rep. Hageman Sells Shares of Union Pacific"), incl. 6 of tonight's 11. Cause: the offering keyword rule matched any "sells ... shares". Also CSX was vetoed Dec 8 on a different company's "(CSX)" private placement (ticker collision).
- **Journal:** evening section in docs/market-journal/2026-12-09.md: Nvidia 10-Q filed 3:41 PM CT with SEC/DOJ/Commerce probes disclosed; AVGO beat (+3.85% AH), ADBE FY27 guide low (−5.8% AH); futures mixed into CPI; BTC $50,144, F&G 5. Sourced.
- **Built, not live (needs Jeremy, rule 3):** news classifier 1.1 on branch `news-holder-sales` (`cbb3482`): holder sales become non-vetoing `insider` lines; real offerings still veto. Server tests 532/532, tsc clean. Reason, goal, exit in docs/NEWS-CLASSIFIER-1.1.md on the branch. Go-live: `scripts/lq merge news-holder-sales && scripts/lq deploy --fast`.
- **Live view upgrade:** nothing new this cycle (window ends Dec 10).
- **Next:** Thursday CPI before the open; 8 pending open fills; Nvidia probe reaction; Jeremy's call on the classifier fix.

## 2026-12-09 ~11:25 PM CT: scheduled 4-hour review (overnight)
- **Health:** site 302 to /__login as expected; pm2 advanta-api online (watch on, 0 unstable, up since 2:28 PM CT); /api/lquid/health ok on all 4 checks (SPY 2026-12-09, dailyJob 2026-12-09 ok, intraday 16:00 ok, 1 account, 0 paused, 0 behind), session Overnight, 0 queued, 0 running, transactions true; lq_jobs 92 all done, none stuck or failed; MongoDB ping ok (read-only); news feed 0.1 h old. Sources (nightly): bars 254/254, earnings 39 reports, Nasdaq 250/250, SEC 250/250, Yahoo 122 ok + 128 from top-up, Google 194 ok + 56 from top-up (5 retried after 429, 0 failed). Error log untouched since 2:24 PM CT. Nothing broken.
- **Paper (since 7:21 PM CT):** no new orders, fills, exits or vetoes (overnight). 8 pending for Thursday's open; 16 open (3 frozen random_4h), 8 closed (net −$118.20); official equity $9,861.51 (Dec 9). No strategy judged.
- **Journal:** overnight section in docs/market-journal/2026-12-09.md: futures reversed after 7 PM ET (ES −0.75%, NQ −1.15% at about 11:14 PM CT) on the Nscale data-center financing pause, hawkish-Fed worries and Nvidia's 10-Q fine warning; Asia mixed (KOSPI +2.0%, HSI flat); BTC $48,742 (−3.3%); F&G Dec 10 = 5; CPI 8:30 AM ET. Sourced.
- **Changed (CC-31, Live view upgrade), client live 11:28 PM CT (`efe2ac9`):** form guide chip in the header after the Race chip: the last five closed paper trades as win/loss pips (newest right, larger), the won-lost count (`2–6` today), gold from a 3-win streak; hover lists each trade and says a few trades judge nothing. From `pf.closed`; display only, no rule change. Client vitest 250/250 (5 new), vue-tsc clean, `lq client` live, headless login page 0 console errors at TV, tablet and phone (signed-in floor not checked: no shot credentials on the box; chip checked from a standalone render). DESIGN.md updated.
- **Strategies:** 8 closed trades, below the 30-per-version exit-review minimum (docs/EXIT-REVIEW.md); nothing reviewed or changed. News classifier 1.1 (`news-holder-sales`, `cbb3482`) still waits for Jeremy.
- **Next:** CPI 8:30 AM ET; 8 open fills at 9:30 ET; open tech holdings vs the overnight AI-funding scare; Live view window ends Dec 10.
