---
id: LQ-4
title: News check: stop blocking buys on insider share sales
type: feature
units: 1
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted: 2026-12-17
accepted: 2026-12-18
accepted_by: Jeremy (temporary) (in chat: "I approve this ticket. You can go ahead and accept it.")
final_units: 1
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
- Measure: from go-live, check each offering block against its headline; expect almost no holder-sale blocks. The news rules version shown on each stock page and stored with each order becomes news_v1@1.1.0, so blocks before and after are easy to tell apart.
- Exit: revert the merge commit and redeploy. Forward only: no past order is re-run or changed.

Look-back count (Dec 3 to Dec 16, 2026; read only, nothing changed):
- 71 buys were blocked over an offering headline.
- 45 would not have been blocked by the news check under the new rule: every bad headline was a person or fund selling their own shares (for example SBUX, XEL, HLT, ICE, SNOW, GILD, CB, ALL, HPE, ALAB Range 4h).
- 19 stay blocked by other bad news in the same days (a lawsuit or a downgrade: UNP, AAPL, DELL, WM, CME and others).
- 7 stay blocked as offerings: 3 real ones (AMT bond, KKR secondary sale, KDP stock offering), 3 on KO from a filing by Coca-Cola Consolidated (a different company), and 1 on WMT from a 'diluted earnings per share' line.

Ticker mix-up check (CSX, Dec 8): the block had two headlines, one from Clean Seed Capital (another company using the CSX ticker) and a real Jefferies downgrade of CSX. The downgrade alone would have blocked it, so the mix-up didn't change that day's result. The same kind of mix-up held 3 KO blocks (Coca-Cola Consolidated news read as Coca-Cola). Fixing mix-ups is a separate ticket.

## Acceptance criteria
- [x] The fix from the news-holder-sales branch (news classifier 1.1) is brought onto this ticket's branch and its tests pass
- [x] Headlines where a person or fund sells shares they own no longer block a buy; real company offerings still do
- [x] The stock page shows such headlines as insider lines instead of offering warnings
- [x] A short count is written in the ticket: how many past offering blocks would have been kept or dropped under the new rule (read only; no past order is changed)
- [x] The ticker mix-up case (CSX blocked on another company's news) is checked and its result written in the ticket; any fix for it is a separate ticket

## History
- 2026-12-17 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-17 backlog → ready (Claude (Helix chat))
- 2026-12-17 ready → in-progress (Claude (Helix chat))
- 2026-12-17 ticked criteria 1, 2 (Claude (Helix chat))
- 2026-12-17 ticked criterion 3 (Claude (Helix chat))
- 2026-12-17 edited description (Claude (Helix chat))
- 2026-12-17 ticked criteria 4, 5 (Claude (Helix chat))
- 2026-12-17 in-progress → review (Claude (Helix chat))
- 2026-12-18 accepted (Jeremy (temporary) (in chat: "I approve this ticket. You can go ahead and accept it.")), 1 unit
