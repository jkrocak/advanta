---
id: LQ-17
title: Liquidity map: estimated structural liquidity on the charts across timeframes
type: feature
units: 2
approved: 2026-12-28
approved_by: Captian (Jeremy asked, Dec 28)
submitted: 2026-12-28
accepted: 2026-12-28
accepted_by: Jeremy (temporary)
final_units: 1
batch: no
needs:
blocks:
relates: LQ-11
later:
rank:
asked: Show an estimated liquidity map on the charts so that, while viewing charts, the liquidity on each timeframe is visible: on the main chart across its timeframes, and also on the chart ticker, Potential Buys and In Trades. Jeremy wants to look at it a bit more, so it waits in the backlog. It follows the Dec 22 discussion of liquidity on the chart.
---
Jeremy wanted to see liquidity while he looks at charts, on every timeframe and on every chart, to compare it across higher and lower timeframes when reviewing a setup. Built: an estimated liquidity heatmap drawn behind the candles. Each band starts where a high, low or order block formed and stops where price trades through it, coloured purple (little) to yellow (most). It is computed from lquid's daily, weekly and monthly price and volume bars with the same formulas as the Flow view; it is an estimate, not live Level 2 order-book depth. It shows on the main wall chart and its open view (following Day, Week or Month), and on the Trade Rail, Potential Buys and In Trades. One Liquidity switch turns it on or off everywhere. The chart was cleared of extra text (the volume at price label, the bar details line, the liquidity label and scale); the bar details and the estimated-not-Level-2 note are in the chart's help (the ? on an open chart) and in the floor's guide. Display only: no trading changes; using liquidity in strategies is LQ-18.

## Acceptance criteria
- [x] An estimated structural liquidity map is computed from lquid's existing daily, weekly and monthly bars, using the same formulas as the Flow view (equal highs and lows, untested swings, order blocks, VWAP, high- and low-volume zones), with tests
- [x] The chart's help (not the chart itself) says the map is estimated from price and volume, not live Level 2 order-book depth, along with the bar details
- [x] The main chart draws liquidity as a heatmap behind the candles: horizontal bands coloured from low to high intensity, each band running from where it formed until price trades through it, for the timeframe being viewed, with a clean on/off toggle
- [x] The chart is cleared of extra text (volume at price label, bar details line, liquidity label and scale) to give the chart more space
- [x] The same liquidity zones are visible on the chart ticker, on Potential Buys and on In Trades
- [x] The zones stay readable and do not cover the candles or the existing volume by price, swings and order blocks
- [x] Signed-in screenshots show the map on the main chart at a higher and a lower timeframe, and on the chart ticker, Potential Buys and In Trades
- [x] No strategy, entry, stop, target or order changes; nothing is traded from this ticket

## History
- 2026-12-28 created, 2 units proposed (Captian (Jeremy asked, Dec 28))
- 2026-12-28 approved at 2 units (Captian (Jeremy asked, Dec 28))
- 2026-12-28 moved to the backlog: Jeremy wants it in the pending phase and will look at it a bit more before it is built (Captian (Jeremy asked, Dec 28))
- 2026-12-28 edited related tickets (Claude (Helix chat))
- 2026-12-28 edited acceptance criteria (Claude (Helix chat))
- 2026-12-28 back in the current sprint (Claude (Helix chat))
- 2026-12-28 backlog → ready (Claude (Helix chat))
- 2026-12-28 ready → in-progress (Claude (Helix chat))
- 2026-12-28 ticked criteria 1, 2, 3, 4, 5, 7 (Claude (Helix chat))
- 2026-12-28 ticked criterion 6 (Claude (Helix chat))
- 2026-12-28 in-progress → review (Claude (Helix chat))
- 2026-12-28 review → in-progress (Helix (the person asked for a change))
- 2026-12-28 edited acceptance criteria (Claude (Helix chat))
- 2026-12-28 ticked criterion 3 (Claude (Helix chat))
- 2026-12-28 in-progress → review (Claude (Helix chat))
- 2026-12-28 review → in-progress (Helix (the person asked for a change))
- 2026-12-28 edited acceptance criteria (Claude (Helix chat))
- 2026-12-28 ticked criteria 2, 3, 4 (Claude (Helix chat))
- 2026-12-28 in-progress → review (Claude (Helix chat))
- 2026-12-28 review → in-progress (Helix (the person added more while it was built))
- 2026-12-28 in-progress → review (Claude (Helix chat) (nothing to show: Already built and pictured in pictures 7 and 8: the chart cleared of extra text, with its help behind the ?))
- 2026-12-28 edited description (Claude (Helix chat))
- 2026-12-28 accepted (Jeremy (temporary)), 1 unit
