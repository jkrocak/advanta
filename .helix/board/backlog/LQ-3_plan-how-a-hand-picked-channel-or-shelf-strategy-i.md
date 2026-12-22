---
id: LQ-3
title: Plan how a hand-picked channel or shelf strategy is switched on
type: feature
units: 1
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted:
accepted:
accepted_by:
final_units:
batch: no
needs:
blocks:
relates: LQ-2
later: 2026-12-17
rank: 4
asked: Work out how a hand-picked channel or shelf strategy gets switched on, since the current manual setup won't scale past one stock. It should be planned before more stocks use it.
---
Jeremy finds setups like the ALAB channel by watching the price himself; before this grows past one stock we need to decide how such a strategy goes into effect.

Today: Jeremy spots the setup (ALAB trading sideways between 175 and 240 after a big drop), picks the levels by eye, and the strategy is built with those levels locked into one version for one stock. For now he will keep doing this by hand while ALAB runs.

The idea behind it (noted Dec 16 in the strategy ideas list): after a big downtrend, price reaches a high-volume price shelf and starts trading sideways there. A strategy could watch a stock until price reaches that shelf, then ladder buys on it, with a second ladder only if price drops through the thin gap to the next shelf, no stop, and a runner on a breakout.

This ticket is a written plan, not a build: it settles how the strategy is switched on and what the first build ticket should be. Any trading change that follows states its reason, goal and exit before it is approved.

On hold (Dec 17): we let the ALAB trade strategy and the other running strategies play out first, then write this plan from what they teach us.

## Acceptance criteria
- [ ] A short written plan says who picks the stock and its levels; what is recorded when a setup is switched on (reason; goal; exit); and when it starts and stops
- [ ] It compares setting a setup up by hand (Jeremy enters the stock and levels) with the app spotting a shelf (a fall followed by sideways trading on a high-volume price level) and watching until price reaches it
- [ ] It says whether this stays a one-stock test like ALAB or can run on other stocks Jeremy picks; and what that would need
- [ ] It ends with a recommended first step written up as its own sized ticket

## History
- 2026-12-17 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-17 moved to the backlog: wait for the trade strategy and others to play out first (Claude (Helix chat))
- 2026-12-17 edited description (Claude (Helix chat))
- 2026-12-18 edited what was asked for (Helix)
