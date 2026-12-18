---
id: LQ-10
title: Zoom the stock chart with the mouse wheel and pinch
type: feature
units: 1
approved: 2026-12-18
approved_by: Helix (Claude's estimate)
submitted: 2026-12-18
accepted: 2026-12-18
accepted_by: Jeremy (temporary)
final_units: 1
batch: no
needs:
blocks:
relates:
later:
rank: 1
---
When you open a stock from the ticker on the main screen, you can switch Day, Week and Month, but you can't zoom in on the chart itself. This ticket adds zoom on that chart: mouse wheel on a computer, two-finger pinch on a tablet. Today's view (64 days, 100 weeks or 40 months) is the widest it goes: you zoom in from it and zoom back out to it, never past it, so no extra history is needed. The zoom stays anchored where the mouse or fingers are, the price scale and the volume-by-price strip follow the bars on screen, and the crosshair and tooltip keep working. It's display only, with no trading changes.

## Acceptance criteria
- [x] Mouse wheel over the chart zooms in and back out centred on the cursor
- [x] Two-finger pinch on a tablet zooms in and back out without zooming the page itself
- [x] Zooming out stops at today's normal view (64 days / 100 weeks / 40 months) and never goes wider
- [x] When zoomed in you can drag or swipe sideways to move within that view
- [x] The price scale and volume-by-price strip fit the bars on screen
- [x] The crosshair and tooltip and double-tap-to-hide keep working after a zoom
- [x] Switching Day/Week/Month or opening another stock starts from the normal view
- [x] A Reset button or double-click goes back to the normal view
- [x] Zooming stops the automatic Day/Week/Month rotation the same way a tap does

## History
- 2026-12-18 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-18 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-18 edited description, acceptance criteria (Claude (Helix chat))
- 2026-12-18 edited acceptance criteria (Claude (Helix chat))
- 2026-12-18 edited acceptance criteria (Claude (Helix chat))
- 2026-12-18 backlog → ready (Claude (Helix chat))
- 2026-12-18 ready → in-progress (Claude (Helix chat))
- 2026-12-18 ticked criteria 1, 2, 3, 4, 5, 6, 7, 8, 9 (Claude (Helix chat))
- 2026-12-18 in-progress → review (Claude (Helix chat))
- 2026-12-18 accepted (Jeremy (temporary)), 1 unit
