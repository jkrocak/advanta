# LQUID daily log

Dated entries, newest first, in Central Time (CT). Each entry covers what was built or changed, what the paper accounts did, what looked wrong, and what is next. A review routine appends here about every 4 hours. Paper trading only; nothing here is advice.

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
