---
id: LQ-9
title: News check: don't block buys on other companies' news or 'diluted EPS' lines
type: feature
units: 1
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted: 2026-12-29
accepted:
accepted_by:
final_units:
batch: no
needs: LQ-4
blocks:
relates:
later:
rank: 1
asked: Stop buys from being blocked by headlines about other companies with similar names, or by earnings wording such as 'diluted earnings per share fell', so only real offering news about the stock's own company blocks a buy. This came out of the LQ-4 audit of Dec 3 to 16 blocks.
---
The LQ-4 audit found buys still blocked by headlines that aren't about the stock at all, or aren't offerings.

From the LQ-4 look-back (Dec 3 to 16, 2026):
- KO was blocked 3 times (Dec 11, Dec 14) over a shelf filing by Coca-Cola Consolidated (COKE), a different company whose name also starts with 'Coca-Cola'.
- CSX picked up a Clean Seed Capital (another company using the CSX ticker on another exchange) financing headline on Dec 8. That day a real downgrade also blocked it, so the outcome didn't change, but the mix-up can block on its own.
- WMT was blocked on Dec 3 over 'diluted earnings per share fell', an earnings line, read as dilution.

Trading-logic record (rule 3):
- Reason: buys are blocked by news about other companies and by earnings wording.
- Goal: the news check only counts headlines about the stock itself, and the offering block fires only on real offerings.
- Measure: from go-live, check each news block's headlines; expect no other-company or 'diluted EPS' blocks.
- Exit: revert the merge commit and redeploy. Forward only: no past order is re-run or changed.

## Acceptance criteria
- [x] A headline about a different company that shares our stock's ticker on another exchange (Clean Seed Capital, CSX) no longer counts as news for our stock
- [x] A headline about a sister company with a similar name (Coca-Cola Consolidated, COKE) no longer counts as news for Coca-Cola (KO)
- [x] Earnings lines that mention 'diluted earnings per share' are no longer read as a share offering; real offerings and dilution news still block
- [x] Tests cover the real headlines from the LQ-4 audit for CSX, KO and WMT
- [x] The trading-logic record (reason, goal, measure and exit) is written in the ticket and the news rules version moves up

## History
- 2026-12-17 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-18 edited what was asked for (Helix)
- 2026-12-29 edited acceptance criteria (Claude (Helix chat))
- 2026-12-29 backlog → ready (Claude (Helix chat))
- 2026-12-29 ready → in-progress (Claude (Helix chat))
- 2026-12-29 ticked criteria 1, 2, 3, 4, 5 (Claude (Helix chat))
- 2026-12-29 in-progress → review (Claude (Helix chat) (nothing to show: A change to the news rules behind buys; nothing on screen changes))
