---
id: LQ-7
title: Shelf study: when does price return to a volume shelf?
type: feature
units: 3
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
rank: 4
asked: Jeremy asked for a study of many stocks on monthly, weekly and daily charts: does a strong volume shelf with thin volume above it act as support price returns to, and can its shape be measured and turned into buy, breakout or short setups? UNP, ALAB and DUK are examples.
---
Jeremy sees stocks fall back to a big volume shelf and hold there, and wants to know whether that can be measured and traded instead of judged by eye.

His read (Dec 18): a stock builds a heavy volume shelf, then runs up with little volume underneath. With no support below it, price tends to drop back to the shelf. ALAB did this and is now trading sideways on its shelf. DUK reached the bottom of its shelf and turned up. UNP looks stretched far above its shelf and could drop. The shape matters more than the level: a wide, consistent shelf that drops off sharply into thin volume looks like strong support. The shelf isn't always at the bottom. Some stocks have two shelves, run up from the second one, and come back to it, almost trading sideways there.

The trades this suggests:
- buy when price returns to a strong shelf and goes sideways (the ALAB setup, found automatically)
- trade the breakout when price leaves the shelf upward
- short when price has spiked far above the shelf with no volume support underneath

The question for this study: can math describe the shelf's shape, and how likely is price to return to it and hold?

The pattern scan (docs/PATTERN-SCAN.md, the Patterns page) already reads shelves, thin areas, an 'Extended' state and monthly / weekly / daily alignment for every stock. By design it never looks at what happened afterward. This study adds that step, using UNP, ALAB and DUK as examples, not as the evidence.

History can show how often a shape played out, but rules picked after looking at outcomes can fit the past by chance. So the shape rules are fixed first, set on the older years and checked on the recent ones. Anything that holds up becomes a written strategy spec with a reason, goal and exit, and is tested forward on paper before it trades.

The ALAB channel strategy stays as it is: it's Jeremy's hand-picked sideways trade to learn from, a different kind of strategy.

## Acceptance criteria
- [ ] The study covers all 250 stocks on monthly / weekly and daily bars using their stored history and the pattern scan's existing shelf rules
- [ ] Each shelf gets a shape score fixed before any outcomes are looked at: how heavy and wide the shelf is / how fast volume thins out above and below it / whether there is a second shelf / and whether price sits at the shelf's bottom / middle or top
- [ ] For each shape the study counts what happened next: how often price came back to the shelf and how long it took / how often it then went sideways there / how often it broke out and how far it ran
- [ ] It checks the spike case: price far above a strong shelf with thin volume in between / how often it fell back and how far
- [ ] It checks whether monthly / weekly and daily lining up changed those odds
- [ ] The rules are set on the older years and checked on the most recent years; a pattern only counts if it holds in both
- [ ] UNP / ALAB and DUK are shown as worked examples next to typical cases from other stocks
- [ ] A written report with charts appears on the Patterns page and ends with at most two patterns recommended for a strategy spec or says plainly that none held up
- [ ] Nothing trades: no strategy / stop / target or limit changes

## History
- 2026-12-17 created, 2 units proposed (Claude (Helix chat))
- 2026-12-17 approved at 2 units (Helix (Claude's estimate))
- 2026-12-18 edited what was asked for (Helix)
- 2026-12-18 edited acceptance criteria (Claude (Helix chat))
- 2026-12-18 edited description, what was asked for (Claude (Helix chat))
- 2026-12-18 edited acceptance criteria (Claude (Helix chat))
- 2026-12-18 edited title, description, what was asked for, acceptance criteria (Claude (Helix chat))
- 2026-12-18 resized 2 → 3: Scope changed on Dec 18: from a per-trade table to a study of shelf shapes and what followed across all 250 stocks on three timeframes; the per-trade table moved to its own ticket; needs approval again (Claude (Helix chat))
- 2026-12-18 approved at 3 units (Helix (Claude's estimate))
- 2026-12-18 backlog → ready (Claude (Helix chat))
- 2026-12-18 ready → in-progress (Claude (Helix chat))
