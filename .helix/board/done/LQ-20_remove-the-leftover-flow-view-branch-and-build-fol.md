---
id: LQ-20
title: Remove the leftover flow-view branch and build folder
type: feature
units: 1
approved: 2026-12-29
approved_by: Helix (Claude's estimate)
submitted: 2026-12-29
accepted: 2026-12-29
accepted_by: Jeremy (temporary)
final_units: 0
batch: no
needs:
blocks:
relates:
later:
rank:
asked:
---
The old flow-view branch and its build folder were left behind after the Flow view was merged, and could be confused with live work. Removed both on Dec 29, 2026: everything on the branch was already in the main branch, nothing ran from the folder, and lquid.ai and the trading server run from the main checkout. The Flow view doc now says the branch was merged and removed. Nothing changes on screen.

## Acceptance criteria
- [x] Remove the leftover flow-view branch and build folder (already fully merged) once lquid.ai and the trading API run from the main checkout instead of it

## History
- 2026-12-29 created (Claude (Helix chat))
- 2026-12-29 backlog → ready (Claude (Helix chat))
- 2026-12-29 ready → in-progress (Claude (Helix chat))
- 2026-12-29 ticked criterion 1 (Claude (Helix chat))
- 2026-12-29 in-progress → review (Claude (Helix chat) (nothing to show: Server cleanup only: nothing changes on screen))
- 2026-12-29 edited description (Claude (Helix chat))
- 2026-12-29 sized 1 unit (Claude (Helix chat))
- 2026-12-29 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-29 accepted (Jeremy (temporary)), included, no units
