# HI52 in the portfolio on intraday triggers (built, SHADOW)

**Status:** built in **SHADOW** on Dec 13, 2026, from the Dec 14 session. Reviewed by Captian on Dec 13: shadow
first, conditions 1 to 5. HI52 1.0.0 keeps trading in the portfolio on the close, exactly as before.

## As built (shadow)

**Recorder:**

- `Hi52IntradayService.record` (`hi52-intraday.service.ts`), called by `IntradayTriggerService` on the same 5-minute
  regular-hours schedule, with the same frozen prior-close context, the same armed list and the same two-sweep guard as
  the bench live versions.
- Each confirmed trigger gives **one** append-only row in **`lq_intraday_shadow`**, with a unique `intradayKey`
  (`portfolio|high52_momentum|SYM|day`). A second trigger, a re-sweep or a race records nothing.
- Each row holds:
  - the trigger time, the first hit and the quote, with its **measured delay**;
  - the setup;
  - the news, skeptic and selection results **as of the trigger time**;
  - the would-be size from `decideDailyFill`, against a snapshot of the real book with every shared cap and the weight;
  - **would-fill**, or **would-skip** with its reason: held, pending, not eligible, history, selection tilt, skeptic or
    news veto, cap full, paused.

**Read-only for the account (condition 1):**

- Shadow never writes cash, ledger, positions, orders, reservations, weights or skeptic verdicts.
- The skeptic runs as a dry run under its own key namespace (`hi52_intraday_shadow`), so it can never collide with a
  real portfolio verdict.
- The book is read with plain reads, **without the portfolio lock**, so it cannot block the nightly or open-fill jobs.
- Tests: the account is byte-identical after a shadow record, and a record completes while the lock is held.

**The nightly job is unchanged in shadow (condition 2):**

- `paper.service.ts` is not touched. The nightly job keeps making HI52 1.0.0 next-open orders exactly as before.
- The portfolio-decisions golden (every portfolio strategy, including HI52) stays byte-identical.
- 1.1.0 decides exactly as 1.0.0 when its only quote is the close (test).

**The switch (condition 3):**

- Stored in `lq_settings` as `_id: 'hi52_intraday'`, default **shadow**. It is never an env var. (`LQUID_SCHEDULER` and
  `LQUID_LIVE` only stop the whole 5-minute job.)
- `GET /api/lquid/hi52-intraday` returns the mode and the rows. `POST /api/lquid/hi52-intraday/mode` takes
  `{ mode: off | shadow, reason }`, login required.
- Every change is logged as a `switch` row with who and why.
- **`live` is refused** until the live entry path exists. That path was **not built in this round** (deviation, below).
- Shadow runs only while HI52's tier is active.

**News and skeptic as of the trigger (condition 4):** `NewsService.read(..., endMs = trigger time)` reads only
headlines with `publishedAt <= trigger`. A test shows a headline stamped after the trigger does not count. The skeptic
gets `asOfMs` = the trigger time.

**Deviation from the review (stated plainly):**

- The **live** write path from section 3 (`PaperService.intradayEntry`, the nightly skip of 1.1.0, the entry-day
  settle in `portfolioDay`, registering `high52_close` on the flip) is **not built yet**.
- It would sit unused through the shadow week. Building the riskiest code, a new writer to the real account, is better
  done right before the flip, with a week of shadow rows to check it against.
- So the "switch live" golden and the live no-double-order and race tests come with that round.

**The flip (later):**

- It needs a **clean shadow week**: no duplicate keys, no rows that contradict the nightly HI52 decisions on the same
  day, and sizing that matches the book.
- Then the live path is built, reviewed and tested (section 5), and the switch goes to live. Flipping also registers
  `high52_close` on the bench, and nothing else.
- **Whose decision:** Captian's, with Jeremy informed (lquid is Captian's to run). No hard rule needs Jeremy again.
  Rule 3's reason, goal and exit are in this spec, and his 3:31 PM CT approval covers the change. Rule 5 is respected:
  there is no replay or backfill into the account.

The stage 1 design follows.

**Jeremy (Dec 13, 3:31 PM CT):** "If we meet those conditions at any point, then I say we go ahead with it."

## 1. Version, reason, goal, exit

- **high52_momentum@1.1.0** with `trigger: 'intraday'`. The rules are unchanged except timing:
  - **Trigger level:** the prior 251-session highest close, frozen at the prior close. It fires when the live price
    trades above it.
  - **SPY filter** (above its 200-day) and the **momentum ranking score** (126-session return): as of the prior
    close. The score uses the live price as the session close, ranking only.
  - **HI52 uses no ATR** (8% protective stop, 126-session time stop), so there is **no stop change**. This is a pure
    timing change.
- **Reason:** Jeremy's 3:31 PM direction. HI52's trigger is a price level, which suits an intraday entry.
- **Goal:** HI52 enters the portfolio on the session its condition is met, not at the next open. The outcome is
  judged against the close version (section 2) on R, with the lifecycle's minimum samples.
- **Exit:**
  - **Kill switch:** a `hi52_intraday` setting (on, shadow or off, like the skeptic), stored in `lq_settings`.
    Shadow logs only.
  - **Env:** `LQUID_LIVE=off`.
  - **Code:** revert the commit. The nightly 1.0.0 path is restored by the same switch, so no data change is needed.
  - Open 1.1.0 positions finish under their own rules and version tag either way.

## 2. Keeping the close version for comparison

| Option | What the structure allows | Cost |
|---|---|---|
| (a) No switch (today) | already running: 1.0.0 in the portfolio, high52_live on the bench | none, but it does not do what Jeremy asked |
| (b) Portfolio moves to 1.1.0; the close version continues on the bench as a new family `high52_close` | tiers are per family, so the close clone needs its own family id; high52_momentum stays active (same desk and ID HI52); the family's stats then mix 1.0.0 and 1.1.0 trades (versions are tagged, so they can be split) | one more bench family (14); the lifecycle counts 1.1.0 as a second version |
| (c) Two portfolio sleeves (1.0.0 and 1.1.0) | possible: two sleeve ids, one per desk | doubles HI52's possible exposure (two 20% sleeve budgets) and changes every other strategy's room. **Not recommended** |

**Recommendation:** (b), reached through a **shadow week** first (section 6).

- Open 1.0.0 positions and any pending 1.0.0 orders finish under 1.0.0, as `strategyVersion` 1.0.0.
- high52_live stays on the bench as the no-caps intraday control.

## 3. Flow, with no double orders

**Where:** a new `PaperService.intradayEntry(cfg, symbol, quote, now)`, called by `IntradayTriggerService` for
**active** intraday configs. It runs under **`withPortfolioLock` + `atomic(...)`**, the same lock and transaction
pattern as the open-fill job (`fillOpenOrdersLocked`), the ladder (`processLadder`) and the session model. Steps:

1. **Idempotency:** the order carries `intradayKey = portfolio|high52_momentum|SYM|YYYY-MM-DD`, backed by a
   **unique sparse index** on `lq_paper_orders.intradayKey`. A second attempt (a re-sweep, a restart, a race) fails
   the insert and does nothing.
2. **The same gates as `generateSignals`, in the same order:**
   - skip if held or pending in the sleeve;
   - `eligibleFrom`;
   - `historyGate`;
   - `weighting.selection` tilt;
   - **news:** `newsSnap(s, ctx, i, d)` with its cutoff at **min(now, …)**, so headlines are **as of the trigger
     time**, never later;
   - **skeptic:** `skeptic.check(..., stage: 'fill', livePrice: quote, asOfMs: now)`, one check since the entry is
     immediate. It is shadow today, as for every order.
3. **Sizing:** `decideDailyFill(o, cfg, quote × (1 + 5 bp slippage), book, PORTFOLIO_ALLOC_V1, COST_PER_SIDE,
   'cancel', skeptic)`.
   - The book is the account's current cash, open positions marked at their latest mark, and any still-pending
     reservations, so `sizeEntry` applies every shared cap (5% per trade, 20% per sleeve, 80% invested, 4% open risk,
     15% single stock) and the weight multiplier.
   - **Cap full:** the order is written as `skipped`, with the same skip text as a next-open entry. There is no retry
     that day.
   - **Drawdown pause:** `skipped`.
4. **Write**, in the transaction:
   - the order (`status: 'filled'`, `fillSource: 'intraday-live'`, `fillDate` d);
   - the ledger row (`at` = the quote time);
   - the position (`entryDate` d, plus `live { fillT, fillPrice, quoteDelayMs, postHigh, postLow }`);
   - the account cash.
5. **The nightly job (`portfolioDay` d):**
   - **(i)** `generateSignals` **skips** intraday configs, so no next-open HI52 order is ever made by 1.1.0.
   - **(ii)** In the open-position step, an intraday-entered position with `entryDate` d is **not** stepped on the
     full daily bar. It gets the **entry-day settle** on data after the fill only: the same `postFillBar` rule as the
     bench, with quotes after the fill plus 1h bars after it, and the fill's hour counting only against the trade.
     The close-based exit signal on the day's close is legitimate, because the close is after the fill.
6. **The open-fill job** only fills `pending` orders. Intraday orders are born `filled`, so it can never fill them. It
   and intraday entries share `withPortfolioLock`, so they serialize.
7. **No replay for the portfolio.** The bench's nightly 1h replay would write portfolio entries at night with past
   times. That is a **backfill of the account** (hard rule 5). A missed portfolio trigger stays missed and is
   recorded as a `missed` row for review.

**Honest effect on the other strategies:** an intraday HI52 entry uses cash and caps **earlier**: the same session,
instead of the next open. So on that day it can take room that an hourly or 4-hour ladder entry later the same day
would otherwise have had. Under 1.0.0 the ladder would have gone first. This is a timing shift, not more exposure,
but it is not "no effect".

## 4. Guards

- Frozen context from completed bars, so nothing repaints.
- The two-sweep guard and the 5-minute cadence.
- Regular hours on trading days only. Off when the scheduler, `LQUID_LIVE`, the `hi52_intraday` switch or HI52's
  tier is off or not active.
- The measured quote delay is stored on the order and position.
- The entry-day leak rule, as in 3.5(ii).
- News and skeptic as of the trigger time.
- A stale quote (over 15 minutes old) is never acted on.

## 5. Tests to add

- No look-ahead on the quote stream: later quotes or the day's real bar never change a decision.
- **Equivalence:** when the only quote of the day is the close, 1.1.0 makes the same decision as 1.0.0 (same trigger,
  same 8% stop, same sizing), and only the fill price and time differ.
- **Entry-day leak:** a pre-fill low under the 8% stop does not stop the position at the nightly job.
- **No double order:** intraday fill, then the nightly job, then the open-fill job on the same symbol and session
  gives exactly one order and one position, including a second insert with the same `intradayKey`.
- **Lock and race:** an open-fill job and an intraday entry started together serialize, and cash is consistent.
- **Cap full:** the order is `skipped` with the cap text, and other sleeves' positions are untouched.
- **Tier off or switch off:** no entry.
- **Shadow mode:** `shadow` orders only, with no ledger, position or cash change.
- **Portfolio-decisions golden:** byte-identical for every non-HI52 strategy. The existing golden is extended with
  HI52 1.1.0 only-quote-is-the-close equivalence.

## 6. Risks to the live paper accounts

1. **A new writer to the portfolio account, ledger and positions during the session.** A bug could put a wrong cash
   or position row into the real paper record. Under hard rule 5 it could only be corrected by a new entry, never
   deleted.
2. **The nightly portfolio step changes** (the entry-day settle branch, and skipping intraday configs in
   `generateSignals`). This is the most sensitive code in lquid.
3. **Cap competition shifts** toward HI52 within the day (section 3).
4. **First real run is Monday's open,** on the real account, with no prior intraday run of this path.
5. Restarts, Yahoo failures and the shared IP: covered by the lock, the transaction and the idempotency key, but new.

**My view: buildable, but not safe to switch on live today.** The recommendation is to build it with the switch at
**shadow**: Monday onward it writes `shadow` orders showing what it would have entered, sized against the real book,
and changes nothing. HI52 1.0.0 keeps trading on the close. After about a week of clean shadow rows (no doubles, no
leaks, sizing that matches), Jeremy flips it to on, and `high52_close` joins the bench.
