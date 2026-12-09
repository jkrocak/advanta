# strategy_weighting@1.0.0: adaptive strategy and sector weights

> **Requested 2026-12-09 (Jeremy, t2911u):** strategies that start winning should get more emphasis, and a strategy may work better on certain sectors or stocks, so give it a bounded boost or cut per segment "so we're not completely out of the other sectors". Paper only. Forward paper results only: no backtesting is used to set or tune anything.

Code: `server/src/lquid/core/weighting.ts` (pure; `WEIGHTING_V1` is the only place the numbers live), `server/src/lquid/weighting.service.ts` (load, recompute, store, switch), `weighting.controller.ts` (API). Tests: `core/weighting.spec.ts`.

## Reason, goal, exit (CLAUDE.md hard rule 3)
- **Reason:** every strategy gets the same risk per trade today, with no boost for winners and no sector tilt.
- **Goal:** size each new entry by how its strategy, and that strategy on that sector, has actually done in forward paper trading, within tight bounds, never to zero.
- **Exit / undo:** the in-app switch (`POST /api/lquid/weights/mode {"mode":"off"}`, stored in `lq_settings` `_id: weighting`) or `WEIGHTING_V1.enabled = false` in `core/weighting.ts`. Either one makes every multiplier exactly 1.0, which is the old sizing. No env change is needed.

## Sizing before this change (portfolio_alloc@1.0.0, unchanged)
Flat risk per trade: 0.5% of equity to the stop (0.25% for the 1h / 4h rungs; session_model 0.5%), then the smallest of every cap: 5% of equity per trade, 20% per strategy, 80% invested, 15% for all intraday sleeves together, 4% total open risk and 15% in one stock. See [PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md).

## What changes
`final risk budget = base risk per trade × strategy weight × sector tilt`, then every cap above still applies unchanged. The multiplier touches only the "risk per trade" limit, so it can never size past a cap.

| | Strategy weight | Sector tilt |
|---|---|---|
| Unit | strategy **family** (versions share one: `cipher_confluence` and `cipher_confluence_v1_1` are one; `range_reversion_1h` / `_4h` stay separate) | (family, sector); sector from `lq_companies.sector` |
| Metric | average R of closed trades, each R clipped to [-2, +3] | the cell's average R **minus** the family's average R (relative, so the strategy edge is not counted twice) |
| Formula | `1 + 1.0 × λ × meanR` | `1 + 0.5 × λ × (meanR_cell − meanR_family)` |
| Minimum trades (λ = 0 below) | **20** | **10** |
| Full strength (λ = 1) | 60 | 30 |
| Clamp | **0.5x – 1.5x** | **0.75x – 1.25x** |

- λ rises linearly from 0 at the minimum to 1 at full strength, so a weight moves gradually, never in a jump.
- Combined multiplier range: 0.375x – 1.875x. Nothing is ever cut to zero.
- Symbols with no sector (ES=F / NQ=F futures, new names) get no tilt. A per-stock tilt is not built: too little data per stock for years.
- **Inputs:** only closed positions of the shared `portfolio` account that exited on or after `PORTFOLIO_START` (2026-12-02) with a numeric `r`. The retired random controls and the archived per-strategy accounts are never counted.
- Examples: 60 trades averaging +0.30R → x1.30. 40 trades averaging +0.30R → x1.15. 60 trades averaging −0.30R → x0.70. 19 trades of anything → x1.00.

### What it can and cannot do today
With an 8% stop at 0.5% risk a daily trade wants 6.25% of equity, so the 5% position cap usually sets the size (PORTFOLIO-ALLOC.md). So in practice a **cut** (below 1.0) shrinks trades right away, while a **boost** only shows where the risk budget, not a cap, is what binds (wider stops, the intraday rungs at 0.25%). The caps are deliberately unchanged; raising them is a separate decision for Jeremy.

## Where it applies
Every new paper entry that goes through `sizeEntry`: the nightly reservation for daily signals, the daily fill (morning open-fill and the nightly fallback), the 1h / 4h ladder, and session_model. Open positions are never resized. The multiplier used is stored on the order (`reserved.weight` = `{ mult, strategy, tilt, sector, on, table, key }`), on the fill (`sizing.weight`) and on session_model positions (`sizing.weight`).

## Storage and audit
`lq_strategy_weights` (append-only, one document per recompute): `computedAt`, `slot`, `reason`, `mode`, `config` (the full `WEIGHTING_V1`), `inputs` (trade count, since, account, last exit date), `table` (per family: n, meanR, winRate, λ, weight; per family and sector: n, meanR, λ, tilt), `changes` (what moved since the previous table) and `prevId`.

## When it recomputes
- **Weekly:** queue job `weights_recompute` (lane `weights`), Fridays from 7 PM ET after the nightly job; Saturday / Sunday catch up if the API was down. Dedupe key `weights:<Friday date>`, so once a week. New weights apply from the next signals (Monday's).
- **First boot:** if no table exists, one is computed (`weights:init`).
- **On demand (the Friday review):** `POST /api/lquid/weights/recompute` (signed in; optional body `{"reason":"..."}`). It stores a new table and returns it with `changes`.
- Read: `GET /api/lquid/weights` (current table, switch, counts) and `GET /api/lquid/weights/history?limit=12`.

## On screen
Trades page, one muted line under the strategy chips: "Strategy weights: all x1.00 · N closed trades so far; a strategy needs 20+ to move", or the strategies that moved and how many sector tilts are on. Hover for each strategy's trades, average R, win rate and weight.

## Friday review checklist
1. `POST /api/lquid/weights/recompute` (or read the Friday 7 PM ET table with `GET /api/lquid/weights/history?limit=2`).
2. Read `changes`. Tell Jeremy only when something moved, in one line per strategy (for example "PEAD x1.00 → x1.15, 45 trades, +0.30R").
3. If a weight looks wrong (bad data, a broken `r`), switch it off (`POST /api/lquid/weights/mode {"mode":"off"}`) and look at the inputs. Never edit or delete stored tables.
4. Changing a number in `WEIGHTING_V1` is a new version (`1.1.0`), applied forward only, with Jeremy's OK.
