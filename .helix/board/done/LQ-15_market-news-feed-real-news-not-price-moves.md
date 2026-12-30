---
id: LQ-15
title: Market news feed: real news, not price moves
type: feature
units: 2
approved: 2026-12-22
approved_by: Helix (Claude's estimate)
submitted: 2026-12-29
accepted: 2026-12-30
accepted_by: Jeremy (temporary)
final_units: 0
batch: no
needs:
blocks:
relates: LQ-14
later:
rank: 3
asked: The top news ribbon mostly repeats what the floor already shows, like a stock being down 10%. Fill it with real news instead: laws and government action, company news on stocks we hold or may buy, and big market moves like a company planning a major investment.
---
The news ribbon should tell you something the rest of the screen doesn't: before this it mixed price moves, fills and index changes with headlines, and only fetched news one stock at a time. Built: the ribbon on the floor now scrolls news stories only; price moves, market wraps, winning or losing streaks, fills and advice columns are left out, and the indices stay fixed on the right. News on stocks we are in comes first, marked In trade, then stocks we may buy, marked Watching; bad news on them comes first and is marked Negative. After those come market-wide stories, tagged Policy, Economy, Company or Markets. A new collector reads free sources every 30 to 90 minutes: the Federal Reserve, SEC, White House, FTC, the Bureau of Labor Statistics, MarketWatch, and Google News searches limited to major business outlets for government and policy, the economy and big company deals. Each story shows its outlet and age (for example 'Reuters +2 · 3h ago'), and the same story from several outlets shows once. When a source is down, the ribbon keeps what it has and shows a small note naming what is missing. The collector is display only: nothing it gathers feeds a trading decision.

## Acceptance criteria
- [x] The ribbon shows news stories only: no price moves, percent changes, fills or index readouts in the scrolling part (indices stay fixed on the right)
- [x] Market-wide news is collected regularly: government and policy (Congress, bills, the Fed, regulators), the economy, and major company moves such as large investments, deals and partnerships
- [x] News about stocks we are in, or about to buy, comes first and is marked so it stands out, with negative news on those stocks clearly flagged
- [x] Each story shows its source and how long ago it was published, and the same story from several outlets shows once
- [x] When a news source is down, the ribbon keeps showing what it has, and the gap is reported, never filled in

## History
- 2026-12-22 created, 2 units proposed (Claude (Helix chat))
- 2026-12-22 approved at 2 units (Helix (Claude's estimate))
- 2026-12-29 backlog → ready (Claude (Helix chat))
- 2026-12-29 ready → in-progress (Claude (Helix chat))
- 2026-12-29 ticked criteria 1, 2, 3, 4, 5 (Claude (Helix chat))
- 2026-12-29 in-progress → review (Claude (Helix chat))
- 2026-12-30 edited description (Claude (Helix chat))
- 2026-12-30 accepted (Jeremy (temporary)), included, no units
