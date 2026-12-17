---
id: LQ-4
title: News check: stop blocking buys on insider share sales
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
rank:
---
The news check blocks a buy when a recent headline reports a company selling new shares (dilution). Its keyword rule also matches any headline like 'X sells 2,229 shares', which is usually an executive, fund or politician selling shares they already own. That is not dilution.

Evidence (audit of the 20 offering blocks up to Dec 9, 2026): 15 involved holder-sale headlines; 11 had no real offering behind them at all. Examples: SBUX blocked on Dec 8 and 9 over an executive selling 2,229 shares; UNP over a member of Congress selling shares; ALAB (Range 4h, twice) over insider sales. Real offerings in the same audit (KDP stock offering, KKR secondary sale, AMT bond offering) stay blocked.

The fix was built and tested on Dec 9 (branch news-holder-sales, docs/NEWS-CLASSIFIER-1.1.md) and has waited for a decision since.

Trading-logic record (rule 3):
- Reason: good setups were blocked by headlines that are not offerings.
- Goal: the offering block fires only on real company share or debt offerings.
- Measure: from go-live, check each offering block against its headline; expect almost no holder-sale blocks.
- Exit: revert the merge commit and redeploy. Forward only: no past order is re-run or changed.

Known leftover: CSX was blocked on Dec 8 by a different company with the same ticker on another exchange. Not covered by this fix.

## Acceptance criteria
- [ ] The fix from the news-holder-sales branch (news classifier 1.1) is brought onto this ticket's branch and its tests pass
- [ ] Headlines where a person or fund sells shares they own no longer block a buy; real company offerings still do
- [ ] The stock page shows such headlines as insider lines instead of offering warnings
- [ ] A short count is written in the ticket: how many past offering blocks would have been kept or dropped under the new rule (read only; no past order is changed)
- [ ] The ticker mix-up case (CSX blocked on another company's news) is checked and its result written in the ticket; any fix for it is a separate ticket

## History
- 2026-12-17 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-17 backlog → ready (Claude (Helix chat))
- 2026-12-17 ready → in-progress (Claude (Helix chat))
