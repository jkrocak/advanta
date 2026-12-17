---
id: LQ-2
title: Strategy Summary
type: feature
units: 1
approved: 2026-12-17
approved_by: Jeremy (temporary) (in chat: "so I think this may have been put in I had Gro K looking at this as well so go a…")
submitted: 2026-12-17
accepted: 2026-12-17
accepted_by: Jeremy (temporary) (in chat: "Yes I approve this. You can close it out.")
final_units: 1
batch: no
needs:
blocks:
relates:
---
Review ticket for the work done on Dec 16, 2026 outside the board (branch alab-channel), so it can be seen on the site, checked with screenshots and merged into lquid-mvp on acceptance.

What the branch adds:
- ALAB channel strategy (alab_channel 2.0.0), paper only: ALAB traded inside its 175 to 240 channel. 15% of the portfolio, half on a daily ladder (buys 205/195/185/175, sells 218/229/240/250) and half on a 4-hour ladder (buys 210/200/190/180, each sells 4.5% above its buy or at 240). No stop; a daily close under 175 pauses buying. Paper trading from Dec 17, 2026. Version 1 never traded and stays as history.
- Strategies: an ALAB channel entry (guide, channel drawing, live ladder card, money tab), code ALCH on the floor and in the Performance view.
- Docs: docs/ALAB-CHANNEL.md, and a note only (nothing built) on a volume-shelf ladder idea in docs/strategy-scouting.md.

Trading-logic record (from Jeremy, Dec 16):
- Reason: an ALAB channel test, including the intraday swings.
- Goal: see how much of the sideways movement in ALAB a ladder captures in forward paper trading.
- Exit: retire the strategy (tier registry, logged) if the channel breaks down for good or Jeremy ends the test.

No other strategy or portfolio limit changes. While this ticket holds the site, its code runs against the real paper accounts.

Summary of what changed on Dec 16, 2026:
- 2:23 PM CT: version 1.0.0 added, a daily-only ALAB ladder (buy 25% of the stake at 205, 195, 185 and 175; sell at 218, 229, 240 and the rest at 250). It went live at 2:56 PM but never traded: its first session would have been Dec 17.
- Afternoon: a note added to the strategy ideas list for a possible later test, a ladder on a stock's high-volume price shelf after a big drop. Nothing was built for it.
- 3:03 PM CT: version 2.0.0 replaced 1.0.0 before any trade. One ALAB package with two ladders sharing 15% of the portfolio: a daily layer with the 1.0.0 levels and a 4-hour layer buying at 210, 200, 190 and 180, each slice selling 4.5% above its own buy (or at 240). Each of the 8 slices is 12.5% of the stake, bought in fractional shares. A daily close under 175 pauses buying in both layers. No stop loss.
- The strategy is pinned in the strategy registry, so the weekly review never benches or retires it; only Jeremy retires it.
- Win/loss records now count a trade with no stop (like these) by its profit or loss, without a risk multiple. No existing strategy's numbers change.
- On the site: the ALAB channel entry under Strategies (guide, channel drawing, live ladder card with both layers, money tab), the code ALCH on the Trade Rail and in the Performance view.
- Brought onto this ticket's branch unchanged on Dec 17; all server and client tests pass.

## Acceptance criteria
- [x] The ALAB channel work from the alab-channel branch is brought onto this ticket's branch unchanged
- [x] Server and client tests pass
- [x] Screenshots attached of the new Strategies items: the ALAB channel entry with its guide and channel drawing; the live ladder card with the daily and 4-hour layers; the money tab. ALCH appears on the Trade Rail and in the Performance view only after ALAB's first trade; those two screens are not part of this ticket
- [x] A short summary of what changed on Dec 16 is written in this ticket

## History
- 2026-12-16 created (Claude (Helix chat))
- 2026-12-17 sized 1 unit (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Jeremy (temporary) (in chat: "so I think this may have been put in I had Gro K looking at this as well so go a…"))
- 2026-12-17 backlog → ready (Claude (Helix chat))
- 2026-12-17 ready → in-progress (Claude (Helix chat))
- 2026-12-17 ticked criterion 1 (Claude (Helix chat))
- 2026-12-17 ticked criterion 2 (Claude (Helix chat))
- 2026-12-17 edited description (Claude (Helix chat))
- 2026-12-17 ticked criterion 4 (Claude (Helix chat))
- 2026-12-17 edited acceptance criteria (Claude (Helix chat))
- 2026-12-17 ticked criteria 3, 4 (Claude (Helix chat))
- 2026-12-17 edited acceptance criteria (Claude (Helix chat))
- 2026-12-17 ticked criterion 3 (Claude (Helix chat))
- 2026-12-17 in-progress → review (Claude (Helix chat))
- 2026-12-17 accepted (Jeremy (temporary) (in chat: "Yes I approve this. You can close it out.")), 1 unit
