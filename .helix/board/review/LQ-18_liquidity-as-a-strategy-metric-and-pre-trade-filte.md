---
id: LQ-18
title: Liquidity as a strategy metric and pre-trade filter
type: feature
units: 2
approved: 2026-12-28
approved_by: Captian (Jeremy asked, Dec 28)
submitted: 2026-12-28
accepted:
accepted_by:
final_units:
batch: no
needs: LQ-17
blocks:
relates: LQ-17, LQ-8, LQ-11
later:
rank:
asked: Use liquidity as a metric in the trading strategies so the team can look at liquidity, including higher timeframes compared with lower timeframes, and see whether patterns point to a direction. After a good company to buy is found, liquidity becomes another pre-trade filter or veto alongside bad news, the shelf and volume. It waits in the backlog with the liquidity map (LQ-17) for Jeremy's review.
---
Once a company looks like a good purchase, the check is a set of questions: is there bad news, is there a shelf, does volume look right, and what does liquidity look like. Liquidity should become another filter or veto in that process.

Jeremy thinks patterns emerge when liquidity on the higher timeframes is compared with the lower timeframes, and that those patterns point in a direction: which way the stock is heading, and whether it makes sense to get in.

Structural liquidity metrics from LQ-17, including how higher-timeframe and lower-timeframe liquidity line up and which direction they point, are recorded for each strategy signal and trade so the team can study them. The liquidity check is shadow-tracked next to the existing filters (the news check, the volume-profile shelf, volume), the same way the skeptic check started.

Reason, goal and exit (this runs inside the paper trading jobs, so it is stated before work starts):
- Reason: some buys that pass the news, shelf and volume checks may still be walking into liquidity that points the other way.
- Goal: record a liquidity verdict on every buy, with fixed, versioned rules written down before the first verdict, so forward results can show whether it would have avoided losers.
- Exit: an off / shadow switch; shadow changes nothing. Turning it off stops the verdicts and leaves the recorded history. It never blocks, resizes or changes a trade in this ticket.

The liquidity calculation lives with the trading code as its own versioned module. It does not read the Flow view, which stays walled off from trading. The review of whether it should become a veto is a separate ticket, once enough forward trades have closed.

## Acceptance criteria
- [x] Structural liquidity metrics are recorded on each strategy signal and trade for each timeframe separately (monthly, weekly and daily for every buy, plus 4-hour and 1-hour where the intraday job already has those bars), with how the timeframes line up and the direction they point, stored as measurement only and using only data from before entry
- [x] A read-only view lets the team compare those liquidity metrics with trade outcomes by strategy and by timeframe and look for emerging patterns
- [x] The pre-trade check records a liquidity verdict (pass, caution or would-veto) next to the existing checks: bad news, the volume-profile shelf and volume
- [x] The verdict rules are fixed and versioned, written down before the first verdict, with no randomness
- [x] The liquidity verdict is shadow-tracked only: it records what it would have done and does not block, reduce or change any trade
- [x] An off / shadow switch stops the verdicts without touching the recorded history
- [x] Tests cover the metrics and the shadow verdict; strategies stay locked

## History
- 2026-12-28 created, 2 units proposed (Captian (Jeremy asked, Dec 28))
- 2026-12-28 approved at 2 units (Captian (Jeremy asked, Dec 28))
- 2026-12-28 moved to the backlog: Jeremy wants it in the pending phase and will look at it a bit more before it is built (Captian (Jeremy asked, Dec 28))
- 2026-12-28 edited description, needs (Claude (Helix chat))
- 2026-12-28 edited acceptance criteria (Claude (Helix chat))
- 2026-12-28 edited acceptance criteria (Claude (Helix chat))
- 2026-12-28 back in the current sprint (Claude (Helix chat))
- 2026-12-28 backlog → ready (Claude (Helix chat))
- 2026-12-28 ready → in-progress (Claude (Helix chat))
- 2026-12-28 ticked criteria 1, 2, 3, 4, 5, 6, 7 (Claude (Helix chat))
- 2026-12-28 in-progress → review (Claude (Helix chat) (nothing to show: The site has not been refreshed with this build yet (the Liquidity check tab and its data need the site's refresh, which))
