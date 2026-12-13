# value_return@1.0.0: back to value after a failed push low (approved Dec 13, 2026; bench)

**Status:** approved by Jeremy, Dec 13, 2026, 2:53 PM CT, and built on the **bench**: its own paper ledger,
outside the portfolio caps, hidden from the floor. Signals count forward only, from the **2026-12-14 close**. It
earns a desk only through the lifecycle rules ([strategy-lifecycle.md](strategy-lifecycle.md)). Paper only, not
advice.

Code: `core/value-return.ts` (the reader), `VALUE_RETURN_V1` in `core/strategies.ts`, `CANDIDATES` in
`lquid.config.ts`. Tests: `core/value-return.spec.ts`.

Proposed ID: **VRTN**.

## Working plan (Claude + Grok, Dec 13, 2026)

Jeremy handed this to Claude and Grok: we settle the plan between us and bring him only the questions that need
him. value_return@1.0.0 was **approved by Jeremy on Dec 13, 2026, 2:53 PM CT** (step 4) and built on the bench
(step 5).

| Step | Who | State |
|---|---|---|
| 1. Draft the spec (this file) and the first pattern scan | Claude | done |
| 2. Review the spec: rules, overlap with range reversion and the other dip buyers, scouting criteria, bench room (at most 8 families) | Captian (Grok) | **reviewed Dec 13, changes A to E applied below** |
| 3. Agree the final numbers | Claude + Captian | **done:** as written. 1.0 reward to risk, 10-session time stop, 8% cap, 0.5 × ATR buffer, 64-session profile, 25% thin row |
| 4. Ask Jeremy **one** question: approve value_return@1.0.0 as written? | Captian | **done:** approved Dec 13, 2:53 PM CT: "Okay, if you two agree this is the best option for the strategy, then let's put everything in place." This covers value_return@1.0.0 on the bench only |
| 5. After a yes: build it on the bench. That means the config in `core/strategies.ts`, tests, the VRTN code in `strategyCode.ts` and `docs/floor/strategy-ids.md`, `CANDIDATES`, and the scouting log | Claude | **done Dec 13**; bench from the 2026-12-14 close |
| 6. Separate small proposal: record the monthly, weekly and daily pattern states and the alignment on every new order, so every strategy's forward trades can be split by aligned vs conflict. **Record-only**, like `ctx_v1`: no decision reads it. The values are **written once at signal time from bars up to that day and never recomputed later**, so later analysis has no leakage. It touches the order path, so it **needs its own yes from Jeremy** | Claude drafts | open |
| 7. Run the pattern scan at each Friday strategy review ([PATTERN-SCAN.md](PATTERN-SCAN.md)) | Claude or Grok | ongoing |

**Still open (not covered by the approval):**

- step 6;
- the short-side spec, the mirror short and the ARM-style short;
- changing "Long only for now" in strategy-scouting.md;
- the counts-only rate recount;
- the live excursion and touch fields (see B below).

**Review notes** (add below with date and author; disagreements stay visible):

- 2026-12-13 Claude: drafted. The open choice I am least sure of is target = POC vs VAH. The POC is Jeremy's "back
  to the middle"; VAH would copy range reversion and make the two harder to tell apart.
- 2026-12-13 Captian: reviewed with changes A to E, no approval implied.
  - A: the profile ends before the push.
  - B: POC stays the exit, with record-only excursion and touch fields.
  - C: the forward comparison line.
  - D: numbers were not chosen from outcomes; the rate is an estimate.
  - E: step 6 wording.

## Reason

- **Jeremy's observation (AON, Dec 13):** price dipped below the busy middle of its volume profile, volume never
  built at those lower prices, and price went back up toward the middle.
- **Auction market theory (published):** a move outside value that fails to attract volume is a **failed auction**,
  and price tends to rotate back into value, toward the point of control. Sources:
  - James Dalton, Eric Jones, Robert Dalton, *Mind Over Markets* (1990, 2013), on failed auctions, excess and the
    return to value;
  - J. Peter Steidlmayer, *Markets and Market Logic* (1986), on value area and point of control.
- **Expected rate (an estimate, to be recounted):** the first pattern scan
  ([pattern-scans/2026-12-11.md](pattern-scans/2026-12-11.md)) finds its descriptive "failed push low" state in about
  1.4% of daily windows. That is roughly 3 to 4 a day across the 250 stocks. Its profile includes the push, though,
  and this spec's does not (rule A below).
  - After the filters, the guess is **1 to 2 signals a day**, so **30 closed trades in about 3 to 6 weeks**.
  - The rate will be recounted with this spec's profile, counts only and on data already stored, before the build.

## Goal

Learn forward whether a **volume-defined** failed push predicts a return to the busiest price. The bar is the same
as every candidate: **shrunk R of +0.10 or better after 30 or more closed bench trades** (the lifecycle promote
rule).

**Did volume add anything? Fixed now, judged forward.** At the lifecycle review after **30 or more closed
value_return trades**, compare:

- its R (clipped to [-2, +3] as in the lifecycle rule) with the R of the price-only dip buyers' trades closed over
  the same dates (Double 7s, IBS, RSI(2), range reversion);
- the **overlap rate**: the share of its signals where one of those strategies signalled the same stock within 5
  sessions.

Caveat: portfolio trades pass the news veto and the skeptic check, and bench trades do not.

## Exit (how we stop or undo it)

- **Lifecycle rules:**
  - retired if too rare (fewer than 3 entries in 12 weeks);
  - stepped back or retired if poor after an adjusted version (shrunk R below +0.05 on 30+ trades);
  - promoted only on the promote rule.
- **Kill switch:** set its tier to retired with `POST /api/lquid/lifecycle/tier`
  `{ family: 'value_return', tier: 'retired', reason }`, which is logged in the tier audit log. Or revert the
  commit. Bench trades stay as a record.
- **Changes ship as new versions only** (value_return@1.1.0 and so on). No tuning on history.

## Rules (fixed before any outcome is seen)

Evaluated after the close of session *i*, on completed daily bars only. The profile is built the same way as in the
pattern scan and range reversion, with one difference (A):

- **the 64 sessions ending at *i*-4**, the day before the push window (*i*-3 to *i*-1) opens. Value is where trading
  was accepted *before* the test. The push is the test, so it must not shape its own value-area low or POC. (The
  scan's descriptive state includes the push; this rule does not.)
- **24** price rows over that window's high-low range, each day's volume spread over its range;
- the **busiest row** (POC) and the **70% value area** (VAL to VAH);
- a row is **thin** below 25% of the busiest row's volume.

**Entry: all of these must hold.**

1. **The push:** at least one close in sessions *i*-3 to *i*-1 is **below VAL**, at a price whose row is **thin** in
   that profile.
2. **The failure:** the close of session *i* is **back inside the value area** (at or above VAL).
3. **Room to the target:** the POC is above the close.
4. **Stop:** the lowest low of the push sessions (the ones that closed below VAL), minus 0.5 × ATR(14). It must be no
   more than **8%** below the close (the project's protective-stop rail).
5. **Reward to risk:** (POC − close) ÷ (close − stop) is at least **1.0**.
6. **Filters:** price above $5, and no earnings report within the next 5 sessions (same as range reversion).
7. **Fill:** buy at the next open, unless it opens at or below the stop or at or above the POC.
8. **Ranking:** same-day signals are ranked by reward to risk (the bench takes every signal anyway).

**Exit: whichever comes first.**

- **Stop:** hit intraday, or at the open on a gap.
- **Target:** the POC at the signal. Sell everything there; there is no partial.
- **Time stop:** sell at the next open after **10 sessions** held. That matches the 6 to 10 bar horizon in the
  pattern work.

**Sizing (bench):** risk 0.5% of a virtual $10,000 to the stop, with at most 5% of it in one stock. Costs are 5 bp
per side. R is measured against the initial risk.

**Record only, never a decision (B):** the goal is to know, for each bench trade:

- the maximum favorable and adverse excursion (in R and %);
- whether the **POC** and the **VAH** were touched;
- the bars to each touch.

This lets forward data answer POC vs VAH as the target with no tuning. **The POC stays the traded exit.**

As built, each trade stores the **POC, value-area low and VAH at the signal** (`plan.levels`), plus its entry and
exit dates and prices. The excursions and touches are read later from the stored daily bars. Computing them live
would touch the shared bench step that the other bench strategies use, so that was left out, and that part stays
open. The
monthly, weekly and daily readings are not stored here; that is step 6, which needs its own yes.

## Honest limits

- **The volume profile is estimated from daily bars** (each day's volume spread over its range), so the POC and the
  value-area low are approximations.
- **Overlap:** it overlaps the other dip buyers in driver (mean reversion). It differs in the trigger (volume) and
  the target (the POC). If it behaves like them, we learn that volume added nothing.
- **Numbers (D):** none were chosen from outcomes. The scan computes none, and no returns were looked at. The 1.0
  reward to risk, the 10-session time stop, the 8% cap, the 25% thin row and the 0.5 × ATR stop buffer are reasoned
  choices for Jeremy to approve. Two honest notes:
  1. Jeremy's AON and ARM charts showed what happened next, by eye.
  2. The scan's fast-ramp rule was added after seeing how often states occur, not their outcomes. It does not apply
     to this strategy.
- Many failed pushes will simply become a second, deeper push. The stop is there for that, so expect a fair number
  of small losses.
- **Earnings mid-hold:** the blackout is 5 sessions, but a hold can run 10. So a report can land during the trade and
  gap the stock through the stop. This is a known limit, not changed.
