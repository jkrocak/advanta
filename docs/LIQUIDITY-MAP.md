# Liquidity map (LQ-17): estimated liquidity heatmap on the charts

Display only. It changes no strategy, entry, stop, target or order, and nothing trades from it. Using liquidity as a strategy metric and a shadow pre-trade verdict is the liquidity check (LQ-18, [LIQUIDITY-CHECK.md](LIQUIDITY-CHECK.md)), which keeps its own copy of these rules next to the trading code.

## What it shows

A heatmap behind the candles. It estimates where unfilled orders and stops likely sit, from the daily, weekly and monthly bars lquid already has. It is **estimated from price and volume, not live Level 2 order-book depth or liquidation data.** That note lives in the chart's help (the **?** beside Liquidity on an open chart) and in the floor's "How to read the floor" guide, not on the chart itself.

It differs from the volume by price on the right of the chart: volume by price shows where shares already traded; the heatmap estimates where resting orders may still be.

## Where

- **Main wall chart and its open view** (`client/src/lib/floor/candleChart.ts`, `drawCandles`, shared by `TradingFloor.vue`, `WallDetail.vue` and `ExampleCard.vue`). The heatmap follows the timeframe on screen (Day, Week, Month). The dotted VWAP is drawn with a small "VWAP" tag at its right end. Hovering the open chart shows "Est. liquidity: None / Low / Medium / High".
- **Small charts:** the Trade Rail (`BandCard.vue`) and the Potential Buys and In Trades cards (`CandleBg.vue`) draw a coarser version as SVG rects (`.lq-heat`).
- **On/off:** one switch for every chart (`client/src/lib/liquidityPref.ts`, saved in the browser as `lq-liquidity`). The Liquidity button sits in the top bar and on the open chart.
- **Kept off the chart:** no "Vol @ price" label, no bar details line, no liquidity label and no colour scale. The bar details (timeframe, number of bars, last close), the dashed trade lines and the volume by price are explained in the chart's help, which floats over the chart without shrinking it.

## How it is computed (`liquidity_heat@1.0.0`, `client/src/lib/liquidity.ts`)

The swings and order blocks use the same formulas as the Flow view ([FLOW-VIEW.md](FLOW-VIEW.md)). A server test checks that the two copies give the same results (`server/src/lquid/flow/flow.liquidity-parity.spec.ts`).

1. **Levels** (`heatLevels`):
   - Each bar's high runs from that bar until the first later bar whose high reaches it. Each low runs until the first later low at or under it. Untouched levels run to the right edge.
   - **Weight:** the bar's volume divided by the median volume, clamped to 0.25 to 4 (`HEAT_VOL_MIN`, `HEAT_VOL_MAX`).
     - A Flow swing (2 bars each side) counts 3 times (`HEAT_SWING_W`).
     - When a stock has no volume at all, every bar weighs 1.
   - **Order blocks:** each one is a band over its price range that runs until the first close beyond its far edge, at 2 times its candle's weight (`HEAT_OB_W`).
2. **Grid** (`liquidityHeat`):
   - Price rows by bars; the main chart uses `HEAT_ROWS = 90`.
   - A thin level adds its weight to its row and half to each neighbour; a band adds 0.7 of its weight to every row it covers.
   - The grid is scaled to its 97th percentile (`HEAT_NORM_PCT`) and capped at 1.
3. **Drawing** (`heatRuns`, `miniHeat`):
   - Neighbouring cells of the same quantised strength are drawn as one rect.
   - **Colour** (`HEAT_STOPS`): purple `#440154` → blue `#3B528B` → teal `#21918C` → green `#5EC962` → yellow `#FDE725`. Purple is little liquidity, yellow the most.
   - **Opacity** (`heatAlpha`): `0.32 + 0.6 × strength`.

The older structural zones (equal highs and lows, untested swings, order blocks, high- and low-volume zones, VWAP: `liquidityMap`, `zonesAt`, `liquidity_map@1.0.0`) stay in the same file. The open chart's hover reads them.

Tests: `client/src/lib/liquidity.spec.ts`.
