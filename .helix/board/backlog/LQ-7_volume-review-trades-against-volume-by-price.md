---
id: LQ-7
title: Volume review: trades against volume by price
type: feature
units: 2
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
rank: 4
asked: Jeremy asked for a read-only table comparing each forward trade's entry, stop and target with volume by price before entry, including his monthly big-shelf view (support at the shelf, stretched far above it). It is the base for the later stop and target review.
---
Several trades looked way off against volume by price, and we need to see whether entries, stops and targets line up with volume before any change to them.

Raised by Jeremy on Dec 11 as HIGH PRIORITY (docs/VOLUME-REVIEW.md) and still open: some stops or targets sit where volume says the opposite, and some trades looked like they could be shorts.

docs/VOLUME-REVIEW.md names the first step: a read-only table of each forward trade's entry, stop and target against its pre-entry volume profile. The market wall already draws volume by price in the browser (client/src/lib/floor/wallPanels.ts, volumeProfile); this moves the same calculation to the server and records it per trade.

Added Dec 18, Jeremy's higher-timeframe idea: on the monthly chart a stock can sit far above its big volume shelf (UNP looked that way), or come down to it and hold (ALAB went sideways on it; DUK reached the bottom of its shelf and turned up). The idea is that the big shelf acts as support when price comes down to it, and that a stock stretched far above it tends to come back down. The table therefore also records each trade against three shelves the app already measures: the big shelf (3 years, about 36 monthly bars, or full history for a younger stock), the shelf since the past year's high, and the last 60 sessions. It also shows how stretched the entry was above the big shelf, and whether the shelves lined up with the trade. This shows from our own forward trades whether trades that agreed with the big shelf did better and stretched ones did worse.

This is the base for the stop and target review in docs/EXIT-REVIEW.md, which needs 30 closed trades per strategy before any change. Any change that follows is a new strategy version with its reason, goal and exit.

## Acceptance criteria
- [ ] For each open and closed paper trade the server works out the volume by price of the bars before entry (busiest price / high-volume areas / thin gaps) and stores it on the trade as measurement only
- [ ] A read-only table shows each trade's entry / stop and target against those levels; for example a stop just inside a high-volume area or a target beyond one
- [ ] A by-strategy summary shows how often stops and targets sit against volume
- [ ] Losing trades whose stop sat where volume pointed the other way are marked for the short-side discussion; nothing short is built
- [ ] The calculation matches the volume column on the market wall and has tests; no entry / stop / exit / size or side changes
- [ ] Each trade also records where its entry sat against three volume shelves from before entry: the big shelf (last 3 years or full history for younger stocks like ALAB) / the shelf since the high of the past year / the last 60 sessions
- [ ] Each trade shows how far its entry sat above or below the big shelf in percent and in ATR (daily ranges)
- [ ] Each trade shows an alignment count: how many of the three shelves were below the entry as support (for a long) or above it as resistance (for a short)
- [ ] The summary shows trade results grouped by alignment count and by how far entry was stretched above the big shelf

## History
- 2026-12-17 created, 2 units proposed (Claude (Helix chat))
- 2026-12-17 approved at 2 units (Helix (Claude's estimate))
- 2026-12-18 edited what was asked for (Helix)
- 2026-12-18 edited acceptance criteria (Claude (Helix chat))
- 2026-12-18 edited description, what was asked for (Claude (Helix chat))
- 2026-12-18 edited acceptance criteria (Claude (Helix chat))
