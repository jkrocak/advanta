---
id: LQ-15
title: Market news feed: real news, not price moves
type: feature
units: 2
approved: 2026-12-22
approved_by: Helix (Claude's estimate)
submitted: 2026-12-29
accepted:
accepted_by:
final_units:
batch: no
needs:
blocks:
relates: LQ-14
later:
rank: 3
asked: The top news ribbon mostly repeats what the floor already shows, like a stock being down 10%. Fill it with real news instead: laws and government action, company news on stocks we hold or may buy, and big market moves like a company planning a major investment.
---
The news ribbon should tell you something the rest of the screen doesn't. Today it mixes price moves, fills and index changes with headlines, and all its news is fetched one stock at a time, so wider market and government news never shows up. This adds market-wide news sources and changes the ribbon to show news only, with what matters to our trades first.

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
