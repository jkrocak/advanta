---
id: LQ-13
title: Miscellaneous updates · Dec 21
type: batch
units: 1
approved: 2026-12-21
approved_by: Helix (Claude's estimate)
submitted: 2026-12-22
accepted: 2026-12-22
accepted_by: Jeremy (temporary)
final_units: 1
batch: yes
needs:
blocks:
relates:
later:
rank:
asked: Two trading-floor polish fixes: even out the side margins between the header border and the trade sections below, and make ticker cards fade in and out at the edges behind a black-to-transparent gradient instead of fading in whole.
---
Small changes collected in the miscellaneous bucket, built and reviewed together. Usually accepted as included (0 units).

## Acceptance criteria
- [x] Curved trading floor: every section (the header border, Potential buys, In trades and the bottom ticker) shares one left edge and one right edge, and the gap from those edges to the sides of the screen equals the gap above the header
- [x] Bottom ticker: replace the whole-card fade-in with edge fades (black-to-transparent gradient on both ends) so cards appear gradually as they slide in on one side and fade away gradually as they slide out on the other
- [x] Bring the curved one-screen floor (flow-view) into lquid-mvp, so both fixes are made on it and not on the old layout
- [x] Clean up: remove the curved-floor-v2 and alab-channel branches and their build folders, after checking each is fully in lquid-mvp (flow-view stays until the site runs from the main checkout)

## History
- 2026-12-21 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-21 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-21 edited what was asked for (Claude (Helix chat))
- 2026-12-21 backlog → ready (Claude (Helix chat))
- 2026-12-21 ready → in-progress (Claude (Helix chat))
- 2026-12-21 edited acceptance criteria (Claude (Helix chat))
- 2026-12-21 edited acceptance criteria (Claude (Helix chat))
- 2026-12-21 ticked criterion 3 (Claude (Helix chat))
- 2026-12-22 ticked criterion 2 (Claude (Helix chat))
- 2026-12-22 edited acceptance criteria (Claude (Helix chat))
- 2026-12-22 edited acceptance criteria (Claude (Helix chat))
- 2026-12-22 ticked criterion 1 (Claude (Helix chat))
- 2026-12-22 ticked criterion 3 (Claude (Helix chat))
- 2026-12-22 edited acceptance criteria (Claude (Helix chat))
- 2026-12-22 edited acceptance criteria (Claude (Helix chat))
- 2026-12-22 ticked criterion 4 (Claude (Helix chat))
- 2026-12-22 in-progress → review (Claude (Helix chat))
- 2026-12-22 accepted (Jeremy (temporary)), 1 unit
