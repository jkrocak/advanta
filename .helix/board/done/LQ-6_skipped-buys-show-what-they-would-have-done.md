---
id: LQ-6
title: Skipped buys: show what they would have done
type: feature
units: 2
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted: 2026-12-18
accepted: 2026-12-18
accepted_by: Jeremy (temporary) (in chat: "I approve this. You can close it out.")
final_units: 2
batch: no
needs:
blocks:
relates:
later:
rank: 3
asked: Portfolio limits skip many buy signals, and nothing records whether those skipped trades would have helped or hurt. This ticket adds that record so a later decision about the limits can rest on evidence, separate from the ALAB and news work.
---
The portfolio limits decide how many trades happen. When a buy signal has no room it is stored as skipped, with the reason. By Dec 9, 33 buys were skipped against 24 filled. On Dec 7 the open-risk limit (4% of equity at risk) skipped 5 of 6 buys, and on Dec 9 ten Double 7 buys were skipped because that strategy was full.

The Dec 3 audit (docs/OPPORTUNITY-AUDIT.md) names these limits as the setting to change for more trades per strategy, and the Dec 7 journal note asks whether skipped buys would have helped or hurt. Nothing records that today.

This ticket is measurement only, like the counterpart field: it changes no limit. It gives the evidence for a later decision on the limits, which would be its own ticket with a reason, goal and exit.

## Acceptance criteria
- [x] For every skipped buy from Dec 2 on: the price 1 / 5 and 10 sessions after the skip and whether its stop would have been hit; read only and recomputed from stored bars
- [x] A Skipped buys view under Strategies shows these by reason (strategy full / open-risk limit / cash floor / stock limit / intraday limit / paused) and by strategy
- [x] Each reason shows how many buys it skipped and how the skipped ones did compared with the buys that filled on the same days
- [x] The view says plainly when there are too few skipped buys to judge
- [x] No limit / order / position or paper account is changed; tests cover the calculation

## History
- 2026-12-17 created, 2 units proposed (Claude (Helix chat))
- 2026-12-17 approved at 2 units (Helix (Claude's estimate))
- 2026-12-18 edited what was asked for (Helix)
- 2026-12-18 backlog → ready (Claude (Helix chat))
- 2026-12-18 ready → in-progress (Claude (Helix chat))
- 2026-12-18 ticked criteria 1, 2, 3, 4, 5 (Claude (Helix chat))
- 2026-12-18 in-progress → review (Claude (Helix chat))
- 2026-12-18 accepted (Jeremy (temporary) (in chat: "I approve this. You can close it out.")), 2 units
