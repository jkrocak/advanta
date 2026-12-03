# LQUID daily log

Dated entries, newest first, in Central Time (CT). Each entry covers what was built or changed, what the paper accounts did, what looked wrong, and what is next. A review routine appends here about every 4 hours. Paper trading only; nothing here is advice.

## 2026-12-02 23:30 CT: defaults approved, build plan started

- **Approval:** Jeremy (t2317u) approved the defaults in the phase-model spec, the timeframe ladder, range_reversion and cipher v1.1 ("we're just paper trading, make adjustments"). Each doc carries the approval note.
- **Build order:**
  1. ctx_v1 context snapshot on every signal, order and trade.
  2. Phase state machine, phase history and block ledger.
  3. range_reversion@1.0.0 account.
  4. cipher_confluence@1.1.0 account (v1.0.0 untouched).
  5. The 1h rung (4h derived), with a random-entry control and a combined exposure report.
- **Rules kept:** the four locked v1.0 strategies do not change. All new work is record-only or runs in its own new paper account.
