---
id: LQ-18
title: Liquidity as a strategy metric and pre-trade filter
type: feature
units: 2
approved: 2026-12-28
approved_by: Captian (Jeremy asked, Dec 28)
submitted: 2026-12-28
accepted: 2026-12-28
accepted_by: Jeremy (temporary)
final_units: 0
batch: no
needs: LQ-17
blocks:
relates: LQ-17, LQ-8, LQ-11
later:
rank:
asked: Use liquidity as a metric in the trading strategies so the team can look at liquidity, including higher timeframes compared with lower timeframes, and see whether patterns point to a direction. After a good company to buy is found, liquidity becomes another pre-trade filter or veto alongside bad news, the shelf and volume. It waits in the backlog with the liquidity map (LQ-17) for Jeremy's review.
---
To learn whether buys taken while liquidity points down do worse, every new buy signal now gets a liquidity reading. Built: a reading per timeframe (month, week and day, plus 4 hours and 1 hour where the intraday bars exist) from completed bars only, covering the untaken highs and lows, order blocks and the average price, each with its direction, and how the timeframes line up. From the reading comes a fixed, versioned verdict (pass, caution or would veto, liquidity_read@1.0.0, written down before the first verdict). The reading is stored with the order and the trade, and in its own permanent log. It runs in shadow only: nothing is blocked, resized or changed. A new Liquidity check tab under Strategies → Whole portfolio compares the verdicts and each timeframe's direction with how the trades turned out, by strategy and by timeframe, and has a Shadow / Off switch that stops new readings without touching history. Whether it ever becomes a veto is LQ-19. The rules are written up in docs/LIQUIDITY-CHECK.md.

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
- 2026-12-28 edited description (Claude (Helix chat))
- 2026-12-28 accepted (Jeremy (temporary)), included, no units
