# Liquidity check (liquidity_read@1.0.0, shadow)

LQ-18. Written Dec 28, 2026, before the first verdict was recorded. Rules frozen at version 1.0.0; a change needs a written reason and a new version.

**Measurement only.** Every new buy signal gets a liquidity reading and a verdict (pass, caution or would veto). The verdict is recorded next to the other pre-trade checks (news veto, skeptic shelf and volume) and set against how the trade turned out. It never blocks, resizes or changes a trade. Whether it ever becomes a veto is a separate decision (LQ-19), made on forward results.

## Reason, goal, exit

- **Reason:** the liquidity map (LQ-17, [LIQUIDITY-MAP.md](LIQUIDITY-MAP.md)) shows where untaken highs and lows and order blocks rest. The team wants to know whether a buy taken while that liquidity points down, on the long and the short timeframes at once, loses more often than one taken while it points up.
- **Goal:** a forward, per-timeframe record on every buy, with no look-ahead, that can be compared with the results by strategy and by timeframe, and that shows whether "would veto" buys do worse than "pass" ones.
- **Exit:** the switch (Strategies → Whole portfolio → Liquidity check, or `LQUID_LIQUIDITY=off` on the server) stops new readings. The history stays. Nothing in trading reads the reading, so switching it off changes no trade. If the forward results show no difference, it stays a metric or is switched off. It is reviewed in LQ-19.

## What is recorded

For each buy signal of a portfolio strategy (the daily sleeves in the nightly job, and the range-reversion ladder sleeves in the intraday job):

- **Timeframes, read separately:** monthly and weekly (completed months and weeks only, built from the daily bars), daily (up to the signal day), and 4-hour and 1-hour (completed bars from the intraday job's stored 1-hour bars, when it has them for that stock). Only bars that had ended before the buy was decided are read. Daily sleeves decide after the close; ladder sleeves decide at the end of the signal bar.
- **Per timeframe:** the untaken highs and lows within reach, weighted by volume (`above`, `below`, `pull`); the nearest untested swing high and low; equal highs and lows; the nearest live bull order block below and bear order block above; the volume-weighted average price and the price of most volume (POC), with the price's distance from each; the score parts and the direction (up, flat or down).
- **Across timeframes:** the direction of the higher group (month, week), the lower group (day, 4 hours, 1 hour) and all of them; how they line up (both up, both down, opposite ways, one flat, could not tell); the verdict and its reasons in plain words.

Where it is stored:

- on the order's record-only `context.liquidity`, which is copied to the position when it fills, so every trade carries its reading;
- in `lq_liquidity_reads`, an append-only log, one row per signal (key `account|strategy|symbol|signalDate|signalT`). A re-run gets the logged reading back.

## The rules (1.0.0)

Per timeframe, using the newest bars before the decision (month 60, week 104, day 250, 4 hours 120, 1 hour 140; fewer than 20 bars means the timeframe is not read):

1. **Levels.** A swing high (low) is a bar strictly above (below) the 2 bars on each side. It is untaken while no later bar has traded through it. An order block is the last opposite candle before a leg of at least 2 times its range that breaks the last confirmed swing, within 3 bars; it is live until price closes through it. These are the liquidity map's rules (LQ-17), kept as their own copy next to the trading code. Trading never reads the Flow view or the app.
2. **Weight.** Each level weighs its bar's volume divided by the median volume, clamped to 0.25 to 4. Swing levels count 3 times; order blocks count 2 times.
3. **Pull.** Only levels within 6 median bar ranges of the price count. `pull = (above − below) / (above + below)`. Pull scores +1 at +0.2 or more and −1 at −0.2 or less.
4. **Average price.** Price above the volume-weighted average price scores +1; below scores −1.
5. **Order block.** The nearer live order block within reach scores +1 when it is a bull block below the price (support), and −1 when it is a bear block above (supply).
6. **Direction.** The score is the sum of the three parts. At +2 or more the timeframe points up; at −2 or less it points down; otherwise it is flat.
7. **Groups.** A group's direction is the sum of its timeframes' directions (up +1, down −1): positive is up, negative is down, zero is flat.
8. **Verdict for a buy:**
   - **would veto:** the higher group and the lower group both point down;
   - **caution:** one of the two points down, or fewer than 2 timeframes could be read;
   - **pass:** otherwise.

There is no randomness: the same bars always give the same reading. The code is `server/src/lquid/core/liquidity-read.ts` (pure, no I/O); the service and its switch are in `server/src/lquid/liquidity.service.ts`.

## The switch

`lq_settings` `_id: 'liquidity'`, mode `shadow` (default) or `off`, set from the Liquidity check tab (`POST /api/lquid/liquidity/mode`). The server's `LQUID_LIQUIDITY=off` wins over the app. There is no "on": this version cannot enforce anything.

## The review

Strategies → Whole portfolio → **Liquidity check** (`GET /api/lquid/liquidity`, read-only). It shows the readings so far and the portfolio trades that carry a reading, grouped by verdict, by how the timeframes line up, by each timeframe's direction and by strategy. Each group shows its number of trades, its closed trades, the share that won and the average return from entry to exit. A table lists each trade with every timeframe's direction. Bench strategies keep their own ledger and are not read.

## Left out

No automatic blocking. No change to strategy rules, stops, targets or sizing. No Level 2 data: the liquidity is estimated from price and volume bars.
