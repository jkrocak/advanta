---
id: LQ-14
title: Top news ribbon: text bends with the curved screen
type: feature
units: 1
approved: 2026-12-22
approved_by: Helix (Claude's estimate)
submitted: 2026-12-29
accepted: 2026-12-29
accepted_by: Jeremy (temporary)
final_units: 0
batch: no
needs:
blocks:
relates: LQ-13
later:
rank: 2
asked: On the curved trading floor, the news ribbon at the top looks like flat text sliding along the curve instead of bending with it like everything else. Make the text itself follow the curve. Builds on the curved floor from LQ-13.
---
The news ribbon was the one thing on the curved screen that still looked flat: each headline was placed on the glass as one flat piece, so a long headline sat like a flat card against the curve. What was built: every word of a headline, its stock symbol, its source and the divider between items are now placed on the curved glass one by one, so the text bends with the wall along its whole length. Each word scrolls, wraps round and fades by itself at both ends of the ribbon, so the gaps between words never change and nothing overlaps. Hovering still pauses the ribbon (it resumes a moment after the pointer leaves), and the label on the left and the S&P 500 / Nasdaq / Dow readouts on the right are unchanged. Display only; nothing about trading changed.

## Acceptance criteria
- [x] Headlines in the top ribbon bend with the curved screen along their whole length; no straight flat pieces against the curve
- [x] Scrolling stays smooth, with no jitter, gaps or overlapping words as the text moves
- [x] The fade at both ends of the ribbon and the pause under the pointer still work
- [x] The label on the left and the index readouts on the right still sit correctly on the curve

## History
- 2026-12-22 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-22 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-29 backlog → ready (Claude (Helix chat))
- 2026-12-29 ready → in-progress (Claude (Helix chat))
- 2026-12-29 ticked criteria 1, 3, 4 (Claude (Helix chat))
- 2026-12-29 in-progress → review (Claude (Helix chat) (left unticked: Smooth motion can't be judged from still pictures; the person checks it on the live site, and the wrap-up confirms it))
- 2026-12-29 ticked criterion 2 (Claude (Helix chat))
- 2026-12-29 edited description (Claude (Helix chat))
- 2026-12-29 accepted (Jeremy (temporary)), included, no units
