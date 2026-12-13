# Two-shelf pair: two_shelf_short@1.0.0 and two_shelf_long@1.0.0 (built, bench)

**Status:** built, bench only, Dec 13, 2026, forward from the **2026-12-14 close**. Reviewed by Captian on Dec 13,
with no changes to the numbers. Paper only, not advice. The short runs on the short side
([SHORT-SIDE-SPEC.md](SHORT-SIDE-SPEC.md)).

**Defaults adopted:** for open questions 1 to 4 (5 closes; one thin row with at least half the rows thin; no "out of
the gap" trigger; keep "lower formed first"), adopted by Captian and Claude on Dec 13, 2026. This was under Jeremy's
delegation (3:10 PM CT): "go ahead and add them if you and Claude both agree". Jeremy can change any of them, and a
change ships as a new version. No rule is loosened to get more signals. If the pair is rare, the lifecycle decides
and Jeremy hears about it.

Code: `core/two-shelf.ts`, plus `TWO_SHELF_SHORT_V1` and `TWO_SHELF_LONG_V1` in `core/strategies.ts`. Tests:
`core/two-shelf.spec.ts` (shelf, formed, stacked pair, order in time, went up, thin gap, punch-through, break up, no
look-ahead).

Proposed IDs: **TSHS** (short) and **TSHL** (long).

## Jeremy's idea (Dec 13, 3:10 PM CT, paraphrased by Captian)

"It forms a shelf, goes up, forms another shelf, goes up, comes back down, then punches through that higher shelf,
and it's pretty likely to go back down to the lower one. And the opposite: if that cycle occurred and it starts to
go back up, it's likely to go all the way up to the other shelf."

**"Pretty likely" is a hypothesis to test forward on paper. Nothing more.** Claude's ARM read showed one example by
eye, with the outcome visible: on Oct 30, ARM's daily shelf broke and price headed for the next shelf down. That is
an illustration, not evidence.

## How it differs from value_return

- **value_return** (and its mirror) is **reversion**: a push outside value that *fails* returns into value.
- **The two-shelf pair** is **continuation through a thin gap**: a *real* break through a shelf travels across the
  thin rows to the next shelf. Auction market theory says price moves fast through low-volume areas (Dalton et al.,
  *Mind Over Markets*; Steidlmayer, *Markets and Market Logic*).
- The two can point opposite ways on the same stock. That is why overlap is measured (below).

## Reason, goal, exit

- **Reason:** Jeremy's two-shelf read above, plus the low-volume-gap idea from the same sources as value_return.
- **Goal:** learn forward whether a break through one of two stacked shelves carries to the other shelf. The bar is
  the lifecycle rule (shrunk R of +0.10 or better after 30 or more closed bench trades). **Promotion is blocked for
  the short** (SHORT-SIDE-SPEC).
- **Exit:** the lifecycle retire rules, the tier switch per family (`POST /api/lquid/lifecycle/tier`, logged), or
  reverting the commit. Changes ship as new versions only.

## Definitions (completed daily bars only; numbers already in lquid unless marked NEW)

**The profile, with no look-ahead:**

- the **64 sessions *i*-67 to *i*-4**, ending the day before the 3-session trigger window (*i*-3 to *i*-1) opens;
- session *i* is the signal close;
- built exactly like value_return: `volumeProfile` from `core/range.ts`, **24 rows, 70% value area**.

The shelves, their order and their acceptance come only from those 64 sessions.

**Shelf** (the pattern scan's rule): a row that is a local peak (at least its neighbours) with at least **50% of
the busiest row's** volume.

**Formed (accepted), NEW:** the shelf row, or a row next to it, holds the **close of at least 5 of the 64
sessions**.

- Reason: about one trading week of closes there means volume was accepted over time, not dumped in one heavy
  session such as an earnings day. It is also more than the 3-session window that value_return treats as a brief
  push.
- Chosen by that reasoning, not from outcomes. It is open question 1 for Jeremy to confirm.

**Two shelves (a stacked pair):** two **formed** shelves **L** (lower) and **U** (upper) that are **next to each
other by price** (no formed shelf between them), with:

- **the gap:** at least one row strictly between them, and **at least 50% of the rows between them thin** (under
  25% of the busiest row). These are the pattern scan's existing shelf-break and thin thresholds. No new minimum gap
  size; see open question 2.
- **order in time:** **L formed first.** L's volume-weighted average session index (the center of its volume in time
  within the 64 sessions) is **earlier** than U's. No new number.
- **went up after U:** at least one close in the 64 sessions after U's time center is **above U's row**.

**Rows as prices:**

| Name | Meaning |
|---|---|
| U.low | the bottom edge of U's row |
| U.mid | the row's center (like the POC) |
| L.high | the top edge of L's row |
| L.mid | L's row center |

## two_shelf_short@1.0.0: punch down through the upper shelf

**Entry: all of these must hold.**

1. A stacked pair L and U exists, as defined above.
2. **At U:** at least one close in the trigger window (*i*-3 to *i*-1) at or above **U.low**.
3. **Punch-through:** the close of session *i* is **below U.low** and **above L.high**, so it is in the gap.
4. **Room:** at least 50% of the rows between the close and L are thin (the scan's break rule).
5. **Stop:** the highest high of the trigger-window sessions that closed at or above U.low, plus 0.5 × ATR(14), at
   most 8% above the close.
6. **Target:** **L.mid**, the lower shelf. Reward to risk, (close − L.mid) ÷ (stop − close), is at least **1.0**.
7. **Filters:** price above $5, and no earnings within 5 sessions.
8. **Fill:** short at the next open, unless it opens at or above the stop or at or below the target. Ranked by
   reward to risk.

**Exit:** the stop (a gap up fills at the open), the target (cover all), or a time stop after **10 sessions**, with
the short-side mechanics from SHORT-SIDE-SPEC.

## two_shelf_long@1.0.0: break back up out of the lower shelf

The same pair, after the cycle: price came back down to L and now leaves it upward.

1. A stacked pair L and U exists, as defined above.
2. **At L:** at least one close in the trigger window at or below **L.high**.
3. **Break up:** the close of session *i* is **above L.high** and **below U.low**, so it is in the gap.
4. **Room:** at least 50% of the rows between the close and U are thin.
5. **Stop:** the lowest low of the trigger-window sessions that closed at or below L.high, minus 0.5 × ATR(14), at
   most 8% below the close.
6. **Target:** **U.mid**. Reward to risk, (U.mid − close) ÷ (close − stop), is at least **1.0**.
7. **Filters and fill:** the same as the long side of value_return: $5, earnings within 5, buy at the next open
   unless at or below the stop or at or above the target, ranked by reward to risk.

**Exit:** the stop, the target (sell all), or a time stop after **10 sessions**.

**"Out of the gap"** (Captian's wording) is **not a trigger here.** A price already inside the gap has no level to
break, so it would need an invented rule. See open question 3.

## Rails and records (the same as value_return, no change)

- Rails: 0.5 × ATR(14) buffer, 8% cap, at least 1:1, a 10-session time stop, $5, earnings within 5.
- Bench sizing: 0.5% of a virtual $10,000, at most 5% per stock, 5 bp per side, plus the borrow estimate for the
  short.
- **Record only:** U, L, the gap rows, and the POC, VAL and VAH at the signal (`plan.levels`). Excursions and touches
  are read later from the stored bars.

## Overlap, measured forward

- **The same stock within 5 sessions** as value_return, value_return_short or range reversion, recorded per signal
  and reported at the lifecycle review as a share of signals.
- Also **the same target within one row**. For example, a two-shelf long whose U is the POC aims at the same place
  as value_return.
- Expected overlap:
  - **Range reversion:** the most with two_shelf_long. Both buy near a lower volume node, but range reversion
    targets the VAH of a 20-session range after a 15%+ fall.
  - **value_return:** can fire on the same stock in the *opposite* direction, for example value_return long and
    two_shelf_short. That conflict is information, not a bug.

## Expected signal rate

**To be recounted** (counts only, on data already stored, with no new code before the build). For context only: the
pattern scan's descriptive shelf-break states are about 3% of daily windows each way. Requiring two *formed*,
time-ordered shelves inside 64 sessions will cut that, possibly a lot.

## Honest limits

- The profile is estimated from daily bars. A one-row "gap" is near the limit of what 24 rows over 64 sessions can
  resolve.
- A 10-year rising market makes stacked shelves common on the way up, so the short fights drift.
- A break can simply be the start of a bigger move that runs past the next shelf (fine for the target, not for the
  long's stop), or a fake-out that snaps back.
- The idea comes from Jeremy's eye on charts, with outcomes visible. Only forward paper results count.
- Earnings mid-hold: the blackout is 5 sessions and a hold can run 10.
- 64 sessions only sees shelves built within about 3 months. Slower structures (ARM's year-long base) need a weekly
  version, which is not defined here.

## Open questions for Jeremy

1. **Formed = closes of at least 5 of the 64 sessions in or next to the shelf row?** A NEW number, reasoned as one
   trading week. Not from outcomes.
2. **Minimum gap:** is one thin row (with at least half the rows between thin) enough? Or should a larger gap be
   required? Default: existing thresholds only.
3. **Long "out of the gap":** a separate trigger, or leave it out (default)?
4. **Time order (L formed before U):** keep it, as Jeremy described the sequence? The gap logic itself does not need
   it, and dropping it would give more signals.
