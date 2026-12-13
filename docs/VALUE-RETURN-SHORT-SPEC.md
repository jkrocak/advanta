# value_return_short@1.0.0: back to value after a failed push HIGH (built, bench)

**Status:** built, bench only, Dec 13, 2026, forward from the **2026-12-14 close**. Covered by Jeremy's yes on the
shorts, Dec 13, 2026, 3:07 PM CT: "Yes, go ahead and add the shorts to". Reviewed by Captian on Dec 13, with no
changes to the numbers. It runs on the short side ([SHORT-SIDE-SPEC.md](SHORT-SIDE-SPEC.md)). Paper only, not
advice.

Code: `readValueReturnShort` in `core/value-return.ts`, `VALUE_RETURN_SHORT_V1` in `core/strategies.ts`. Tests:
`core/two-shelf.spec.ts` (the value_return_short block).

Proposed ID: **VRTS**.

## Reason, goal, exit

- **Reason:** this is the mirror of the approved long, [value_return@1.0.0](VALUE-RETURN-SPEC.md). In Jeremy's AON
  read, the high was a push above the busy middle where volume never built, and price fell back. The source is
  auction market theory: a failed auction above value rotates back into value (Dalton et al., *Mind Over Markets*;
  Steidlmayer, *Markets and Market Logic*).
- **Goal:** learn forward whether a volume-defined failed push high predicts a return down to the busiest price. The
  bar is the lifecycle rule, shrunk R of +0.10 or better after 30 or more closed bench trades, but **promotion is
  blocked for shorts** (SHORT-SIDE-SPEC). It runs beside its long mirror, so the two sides can be compared on R.
- **Exit:** the lifecycle retire rules, the tier switch (`POST /api/lquid/lifecycle/tier`, logged), or reverting the
  commit. Changes ship as new versions only.

## Rules: the approved long's numbers mirrored exactly, with no new tuning

None of these numbers were chosen from outcomes. They are value_return@1.0.0's numbers with the side flipped.

**Profile:** the same as the long. The **64 sessions ending the day before the push window** (sessions *i*-67 to
*i*-4), 24 rows, 70% value area, POC. A row is **thin** below 25% of the busiest row. A price outside the profile's
range is thin.

**Entry: all of these must hold.**

1. **The push:** at least one close in sessions *i*-3 to *i*-1 is **above the value-area high (VAH)**, at a price
   whose row is thin in that profile.
2. **The failure:** the close of session *i* is **back inside value** (at or below the VAH).
3. **Room to the target:** the POC is **below** the close.
4. **Stop:** the **highest high** of the push sessions (the ones that closed above the VAH), plus 0.5 × ATR(14). It
   must be no more than **8% above** the close.
   - **Session *i*'s own high is ignored,** an exact mirror of the long, which ignores session *i*'s low.
   - The entry is cancelled only if the **next open** is at or above the stop. If session *i*'s high was already above
     the stop but the next open is below it, the trade **fills**, with a stop that session *i* traded through. The
     long has the same property.
5. **Reward to risk:** (close − POC) ÷ (stop − close) is at least **1.0**.
6. **Filters:** price above $5, and no earnings report within the next 5 sessions.
7. **Fill:** short at the next open, unless it opens at or above the stop or at or below the POC.
8. **Ranking:** by reward to risk, the same as the long.

**Exit: whichever comes first.**

- **Stop:** the high reaches it, or a gap up fills at the open.
- **Target:** the POC at the signal. Cover everything; there is no partial.
- **Time stop:** cover at the next open after **10 sessions** held.

**Sizing (bench):** risk 0.5% of a virtual $10,000 to the stop, at most 5% of it in one stock. Costs are 5 bp per
side plus the estimated borrow fee (SHORT-SIDE-SPEC).

**Record only, never a decision:** the same as the long. The POC, VAL and VAH at the signal are stored (`plan.levels`).
The excursions and the POC and VAL touches are read later from the stored bars. VAL is the mirror of the long's VAH
question.

**Forward only:** signals count from the first close after it is built.

## Expected signal rate

**To be recounted** (counts only, on data already stored). For context only: the pattern scan's descriptive "failed
push high" state appears in about 2.0% of daily windows, but its profile includes the push, and this one does not.

## Honest limits

- Everything in [VALUE-RETURN-SPEC.md](VALUE-RETURN-SPEC.md) "Honest limits" applies: the profile is estimated from
  daily bars, and it overlaps other reversion ideas in driver.
- Everything in SHORT-SIDE-SPEC applies: gaps and squeezes, the borrow estimate, borrowability and dividends not
  modelled, and the upward drift headwind.
- Many failed pushes high become a second, higher push. The stop is there for that.
- **Earnings mid-hold:** the blackout is 5 sessions but a hold can run 10, so a report can land during the trade. For
  a short, a gap up through the stop is the worst case. The 5 is kept as an exact mirror.
