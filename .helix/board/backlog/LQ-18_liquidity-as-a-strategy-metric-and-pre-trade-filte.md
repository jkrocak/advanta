---
id: LQ-18
title: Liquidity as a strategy metric and pre-trade filter
type: feature
units: 2
approved: 2026-12-28
approved_by: Captian (Jeremy asked, Dec 28)
submitted:
accepted:
accepted_by:
final_units:
batch: no
needs:
blocks:
relates: LQ-17, LQ-8, LQ-11
later: 2026-12-28
rank:
asked: Use liquidity as a metric in the trading strategies so the team can look at liquidity, including higher timeframes compared with lower timeframes, and see whether patterns point to a direction. After a good company to buy is found, liquidity becomes another pre-trade filter or veto alongside bad news, the shelf and volume. It waits in the backlog with the liquidity map (LQ-17) for Jeremy's review.
---
Once a company looks like a good purchase, the check is a set of questions: is there bad news, is there a shelf, does volume look right, and what does liquidity look like. Liquidity should become another filter or veto in that process.

Jeremy thinks patterns emerge when liquidity on the higher timeframes is compared with the lower timeframes, and that those patterns point in a direction: which way the stock is heading, and whether it makes sense to get in.

Structural liquidity metrics from LQ-17, including how higher-timeframe and lower-timeframe liquidity line up and which direction they point, are recorded for each strategy signal and trade so the team can study them. The liquidity check is shadow-tracked and forward-validated next to the existing filters (the news check, the volume-profile shelf, volume) before it blocks any trade. Whether it starts blocking trades stays Jeremy's decision after that review.

## Acceptance criteria
- [ ] Structural liquidity metrics from LQ-17, including higher-timeframe versus lower-timeframe alignment and the direction they point, are computed for each strategy signal and trade and stored as measurement only, using only data from before entry
- [ ] A read-only view lets the team compare those liquidity metrics with trade outcomes by strategy and look for emerging patterns
- [ ] The pre-trade check records a liquidity verdict (pass, caution or would-veto) next to the existing checks: bad news, the volume-profile shelf and volume
- [ ] The liquidity verdict is shadow-tracked only: it records what it would have done and does not block, reduce or change any trade
- [ ] A review compares trades the liquidity check would have vetoed with the trades that passed, and recommends whether it should become a veto
- [ ] Switching the liquidity check on as a veto stays Jeremy's decision after that review
- [ ] Tests cover the metrics and the shadow verdict; strategies stay locked

## History
- 2026-12-28 created, 2 units proposed (Captian (Jeremy asked, Dec 28))
- 2026-12-28 approved at 2 units (Captian (Jeremy asked, Dec 28))
- 2026-12-28 moved to the backlog: Jeremy wants it in the pending phase and will look at it a bit more before it is built (Captian (Jeremy asked, Dec 28))
