---
id: LQ-9
title: News check: don't block buys on other companies' news or 'diluted EPS' lines
type: feature
units: 1
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted: 2026-12-29
accepted: 2026-12-30
accepted_by: Jeremy (temporary)
final_units: 0
batch: no
needs: LQ-4
blocks:
relates:
later:
rank: 1
asked: Stop buys from being blocked by headlines about other companies with similar names, or by earnings wording such as 'diluted earnings per share fell', so only real offering news about the stock's own company blocks a buy. This came out of the LQ-4 audit of Dec 3 to 16 blocks.
---
Buys were being blocked by headlines about other companies with similar names or tickers, and by earnings wording read as dilution (LQ-4 audit, Dec 3 to 16, 2026: KO blocked 3 times by Coca-Cola Consolidated news, CSX picking up Clean Seed Capital's CSX ticker, WMT blocked by 'diluted earnings per share fell').

What was built (news rules version 1.2):
- The news check now matches the exact company. Headlines about look-alike companies (for KO: Coca-Cola Consolidated, Europacific, FEMSA, HBC and others) no longer count, unless they name our company too.
- Our ticker in a headline counts only when it is ours: not when it is marked with a foreign exchange (TSXV, TSX, ASX and others) or follows another company's name, as in 'Clean Seed Capital Group Ltd. (CSX)'. This applies to every news feed.
- Earnings lines ('diluted EPS', 'diluted earnings per share', 'per diluted share') are read as earnings, not dilution. Real offerings and dilution news still block buys.
- Tests cover the CSX, KO and WMT cases from the audit. Details: docs/NEWS-CLASSIFIER-1.2.md.

Trading-logic record (rule 3):
- Reason: buys are blocked by news about other companies and by earnings wording.
- Goal: the news check only counts headlines about the stock itself, and the offering block fires only on real offerings.
- Measure: from go-live, check each news block's headlines; expect no other-company or 'diluted EPS' blocks.
- Exit: revert the LQ-9 commits and redeploy. Forward only: no past order is re-run or changed.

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
- 2026-12-30 edited description (Claude (Helix chat))
- 2026-12-30 accepted (Jeremy (temporary)), included, no units
