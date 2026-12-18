---
id: LQ-8
title: Two-week review of the pre-trade safety check
type: feature
units: 1
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted:
accepted:
accepted_by:
final_units:
batch: no
needs:
blocks:
relates:
later:
rank: 5
asked: Build LQ-8, a two-week review of the pre-trade safety check (the skeptic), once Dec 20 arrives or its 20-verdict trigger is hit. The review compares blocked and reduced buys with passed ones and recommends keeping, loosening or turning off the check. It sits with LQ-4 and LQ-6, which also look at blocked buys.
---
The pre-trade safety check (the skeptic, docs/SKEPTIC.md) reads recent headlines, earnings dates and sharp price drops before a buy. Since Dec 6 it only records what it would have done and changes nothing.

Its own rules set a review point: after 20 verdicts that were not a pass, or two weeks (Dec 20, 2026), whichever comes first. The review compares the blocked and reduced buys with the ones that passed, and decides whether to keep it, loosen a rule or turn it off. All the data it needs is already logged (lq_skeptic_verdicts).

Build on or after Dec 20.

## Acceptance criteria
- [ ] Every block or size-cut verdict logged since Dec 6 is compared with what its trade would have done and with the buys that passed
- [ ] The result is written as a short review in docs/SKEPTIC.md and in this ticket: keep it recording only / switch it on / loosen the rule that fired / or switch it off
- [ ] The review lists which rule produced each verdict and how those trades went
- [ ] Nothing is switched on or off by this ticket; that stays Jeremy's decision after reading it

## History
- 2026-12-17 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-18 edited what was asked for (Helix)
