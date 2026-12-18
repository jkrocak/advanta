---
id: LQ-10
title: Zoom the stock chart with the mouse wheel and pinch
type: feature
units: 1
approved: 2026-12-18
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
rank: 1
---
When you open a stock from the ticker on the main screen, you can switch Day, Week and Month, but you can't zoom in or out on the chart itself. Today the chart always shows a fixed number of bars (64 days, 100 weeks, 40 months). This ticket adds zoom on that chart: mouse wheel on a computer, two-finger pinch on a tablet. The zoom stays anchored where the mouse or fingers are, the price scale and the volume-by-price strip follow the bars on screen, and the crosshair and tooltip keep working. It's display only, with no trading changes. Zooming out goes only as far as the history the chart already has; if that's short, the build says so instead of loading more.

## Acceptance criteria
- [ ] Mouse wheel over the chart zooms in and out
- [ ] centred on the cursor
- [ ] Two-finger pinch on a tablet zooms in and out
- [ ] and the page itself doesn't zoom
- [ ] When zoomed in
- [ ] you can drag or swipe sideways to move along the history
- [ ] The price scale and volume-by-price strip fit the bars on screen
- [ ] The crosshair
- [ ] tooltip and double-tap-to-hide keep working after a zoom
- [ ] Switching Day
- [ ] Week or Month
- [ ] or opening another stock
- [ ] starts from the normal view
- [ ] and a Reset button or double-click goes back to it
- [ ] Zooming stops the automatic Day
- [ ] Week
- [ ] Month rotation
- [ ] the same way a tap does

## History
- 2026-12-18 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-18 approved at 1 unit (Helix (Claude's estimate))
