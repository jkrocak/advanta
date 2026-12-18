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
asked: Jeremy asked for a read-only table comparing each forward trade's entry, stop and target with its pre-entry volume profile, because several trades looked off against volume by price and some may have been short trades. It is the base for the later stop and target review.
---
Raised by Jeremy on Dec 11 as HIGH PRIORITY (docs/VOLUME-REVIEW.md) and still open: several trades looked way off against volume by price, with stops or targets where volume says the opposite, and some looked like they could be shorts.

docs/VOLUME-REVIEW.md names the first step: a read-only table of each forward trade's entry, stop and target against its pre-entry volume profile. The market wall already draws volume by price in the browser (client/src/lib/floor/wallPanels.ts, volumeProfile); this moves the same calculation to the server and records it per trade.

This is the base for the stop and target review in docs/EXIT-REVIEW.md, which needs 30 closed trades per strategy before any change. Any change that follows is a new strategy version with its reason, goal and exit.

## Acceptance criteria
- [ ] For each open and closed paper trade the server works out the volume by price of the bars before entry (busiest price / high-volume areas / thin gaps) and stores it on the trade as measurement only
- [ ] A read-only table shows each trade's entry / stop and target against those levels; for example a stop just inside a high-volume area or a target beyond one
- [ ] A by-strategy summary shows how often stops and targets sit against volume
- [ ] Losing trades whose stop sat where volume pointed the other way are marked for the short-side discussion; nothing short is built
- [ ] The calculation matches the volume column on the market wall and has tests; no entry / stop / exit / size or side changes

## History
- 2026-12-17 created, 2 units proposed (Claude (Helix chat))
- 2026-12-17 approved at 2 units (Helix (Claude's estimate))
- 2026-12-18 edited what was asked for (Helix)
