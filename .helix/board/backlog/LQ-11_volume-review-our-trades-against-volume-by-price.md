---
id: LQ-11
title: Volume review: our trades against volume by price
type: feature
units: 2
approved: 2026-12-18
approved_by: Helix (Claude's estimate)
submitted:
accepted:
accepted_by:
final_units:
batch: no
needs:
blocks:
relates: LQ-7
later:
rank: 7
asked: Jeremy asked for a read-only table comparing each of our paper trades' entry, stop and target with volume by price before entry, including the 3-year big shelf. It was split out of LQ-7 on Dec 18 when LQ-7 became the shelf study.
---
Several of our own paper trades looked way off against volume by price, with stops or targets where volume says the opposite, and some looked like they could be shorts.

Raised by Jeremy on Dec 11 as HIGH PRIORITY (docs/VOLUME-REVIEW.md). The first step it names: a read-only table of each forward trade's entry, stop and target against its pre-entry volume profile. The market wall already draws volume by price in the browser (client/src/lib/floor/wallPanels.ts, volumeProfile); this moves the same calculation to the server and records it per trade.

Each trade is also read against the three shelves the app already measures: the big shelf (3 years, about 36 monthly bars, or full history for a younger stock), the shelf since the past year's high, and the last 60 sessions. LQ-7 asks the same question across the whole market; this ticket asks it of the trades we actually took.

This is the base for the stop and target review in docs/EXIT-REVIEW.md, which needs 30 closed trades per strategy before any change.

## Acceptance criteria
- [ ] For each open and closed paper trade the server works out the volume by price of the bars before entry (busiest price / high-volume areas / thin gaps) and stores it on the trade as measurement only
- [ ] A read-only table shows each trade's entry / stop and target against those levels; for example a stop just inside a high-volume area or a target beyond one
- [ ] Each trade also shows where its entry sat against the big shelf (3 years or full history for younger stocks) / the shelf since the past year's high / the last 60 sessions; and how far above or below the big shelf it was
- [ ] A by-strategy summary shows how often stops and targets sit against volume and groups results by how many shelves lined up with the trade
- [ ] Losing trades whose stop sat where volume pointed the other way are marked for the short-side discussion; nothing short is built
- [ ] The calculation matches the volume column on the market wall and has tests; no entry / stop / exit / size or side changes

## History
- 2026-12-18 created, 2 units proposed (Claude (Helix chat))
- 2026-12-18 approved at 2 units (Helix (Claude's estimate))
