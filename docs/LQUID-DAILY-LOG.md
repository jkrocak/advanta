# LQUID daily log

Dated entries, newest first, in Central Time (CT). Each entry covers what was built or changed, what the paper accounts did, what looked wrong, and what is next. A review routine appends here about every 4 hours. Paper trading only; nothing here is advice.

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
