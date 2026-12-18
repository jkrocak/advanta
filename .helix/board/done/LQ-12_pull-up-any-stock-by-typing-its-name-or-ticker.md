---
id: LQ-12
title: Pull up any stock by typing its name or ticker
type: feature
units: 1
approved: 2026-12-18
approved_by: Helix (Claude's estimate)
submitted: 2026-12-18
accepted: 2026-12-18
accepted_by: Jeremy (temporary) (in chat: "You know what? I'm sure it's right. Just go ahead and approve this ticket and then you can merge it into dev.")
final_units: 1
batch: no
needs:
blocks:
relates:
later:
rank:
asked: Jeremy wants to type a stock's name or ticker and have it appear on the main screen, the way a charting app lets you just start typing on a chart and pick from a list. On a tablet or phone there's no keyboard to type on, so those need their own way in.
---
Jeremy wants to bring up any stock on the main screen fast, without hunting for it on the ticker. On a computer, you just start typing anywhere on the main screen, with no text box to click first (like a charting app), and a list of matching stocks pops up by ticker and company name. Picking one opens it in the main screen's stock view, the same view the ticker opens, with its Day, Week and Month chart, levels and news button. Tablets and phones have no keyboard to type on, so a small search button on the main screen opens the same list with a search field and the on-screen keyboard. The list searches the stocks lquid already watches. A stock in a trade or on the potential-buys list opens with that information; any other stock opens with just its chart and price. It's display only, with no trading changes.

## Acceptance criteria
- [x] On a computer
- [x] typing a letter anywhere on the main screen opens a search list
- [x] with no click needed first
- [x] The list matches by ticker and by company name as you type
- [x] with exact ticker matches first
- [x] Arrow keys and Enter pick a stock
- [x] a click also works
- [x] and Escape closes the list
- [x] Typing doesn't open the search while you're typing in another field
- [x] such as the trade drawer or login
- [x] Picking a stock opens it in the main screen's stock view with its chart
- [x] the same as tapping it on the ticker
- [x] A stock that isn't in a trade or a potential buy still opens
- [x] with its chart and price
- [x] On a tablet or phone
- [x] a search button on the main screen opens the same list with a search field and the keyboard
- [x] If nothing matches
- [x] the list says so

## History
- 2026-12-18 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-18 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-18 backlog → ready (Claude (Helix chat))
- 2026-12-18 ready → in-progress (Claude (Helix chat))
- 2026-12-18 ticked criteria 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 (Claude (Helix chat))
- 2026-12-18 in-progress → review (Claude (Helix chat))
- 2026-12-18 accepted (Jeremy (temporary) (in chat: "You know what? I'm sure it's right. Just go ahead and approve this ticket and then you can merge it into dev.")), 1 unit
