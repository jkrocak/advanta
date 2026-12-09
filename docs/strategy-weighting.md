# strategy_weighting@1.1.0: adaptive strategy and sector weights, and entry selection

> **Requested 2026-12-09 (Jeremy, t2911u):** strategies that start winning should get more emphasis, and a strategy may work better on certain sectors or stocks, so give it a bounded boost or cut per segment "so we're not completely out of the other sectors". Paper only. Forward paper results only: no backtesting is used to set or tune anything.

> **Added 2026-12-09 (Jeremy, t2915u), version 1.1.0:** the 5% per-trade cap stays. What he wants is *selection*: lean toward taking a strategy's trades in a sector or stock where it is working, and pull back where it is not. See "Entry selection" below. The size weighting above is unchanged.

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

## Entry selection (1.1.0): how likely, not how much
A tilt on which setups are taken. Never an exclusion; always bounded; neutral until there is data.

- **Cells:** per strategy x sector, and per strategy x stock. Same forward inputs (closed `portfolio` trades from 2026-12-02), same clipped average R, same shrinkage.
- **Minimums:** the strategy needs **20** closed trades before any selection tilt. A sector cell ramps in from **10** to full at **30**. A stock cell needs much more: from **25**, full at **75**. A stock shrinks toward its sector, which shrinks toward the strategy, so one stock never moves the bar on its own with a small sample.
- **Shift (in "span" units):** `shift = clamp(-0.25 x (effective avg R of the cell - avg R of the strategy), -0.15, +0.25)`. Positive = stricter (weak cell), negative = easier (strong cell). A cell that is 1R worse than its strategy at full strength gets the maximum +0.25.
- **The bar:** each strategy's own setup score has a pre-registered floor `lo` (what its frozen rules already accept) and a natural width `span` (`SELECTION_REF` in `core/weighting.ts`: for example pullback_rsi2 `-RSI(2)` lo -5, span 5; base_breakout volume multiple lo 1.4, span 1.4; pead reaction vs SPY lo 0, span 0.10; range_reversion reward:risk lo 1.5, span 1.5; high52_momentum 6-month return lo 0, span 0.5; double7 `-RSI(2)` lo -60, span 40). Nothing here was fitted.
  - **Weak cell:** the setup must score at least `lo + shift x span`. A borderline setup (one that only just passes the rules) is skipped with the reason "selection tilt: ..."; a setup well above the floor still goes through. At most +0.25 span, so a strong enough setup always passes.
  - **Strong cell:** no extra bar, and the setup ranks higher (`score - shift x span`). The pass / fail entry rules are frozen and are already the lowest bar allowed, so "easier" shows up as no extra gate plus a higher place in the queue, not as looser rules. (Loosening a rule, for example a wider buy zone in strong cells, would change the strategy itself and needs Jeremy's decision; not built.)
- **Ranking:** where slots or room are limited, candidates inside one strategy are ordered by `score - shift x span` instead of the raw score. Strategy priority (the pre-registered sleeve order) is unchanged, so one strategy never jumps another. With no tilt the order is identical to before.
- **Where it applies:** the nightly daily signals (all daily strategies, before the skeptic and news steps), the 1h / 4h range sleeves (only the real sleeves; the random controls are retired and mirror nothing new), and the daily fill order. Open positions are never touched.
- **Strict patterns:** `wolfe_wave` (pattern rules unchanged; reward:risk is a pattern rule, so it is never gated, only ranked) and `session_model` (a fixed time-of-day pattern with no candidate pool: recorded only, no effect). `cipher_confluence`'s score is only a ranker (wave-low rise plus a shelf bonus), so it is rank-only too.
- **On each order:** `selection` = `{ shift, threshold, adjusted, gated, level (neutral / sector / stock), sector, score, on, table, key }`. Neutral orders show shift 0. session_model positions carry it in `sizing.selection`.
- **Kill switch:** `POST /api/lquid/weights/mode {"mode":"off"}` turns off size weights and selection; `{"mode":"off","part":"selection"}` turns off only the selection tilt (`on` with the same part turns it back). Config: `WEIGHTING_V1.selection.enabled = false`. Any of them gives shift 0 everywhere.
- **Limits worth knowing:** early on a few losses can make a cell look weak by luck, which is why nothing moves below the minimums and the shift is capped at +0.25 span. The forward sample is small for months; most cells will stay neutral for a long time.

## Storage and audit
`lq_strategy_weights` (append-only, one document per recompute): `computedAt`, `slot`, `reason`, `mode`, `config` (the full `WEIGHTING_V1`), `inputs` (trade count, since, account, last exit date), `table` (per family: n, meanR, winRate, λ, weight; per family and sector: n, meanR, λ, tilt; `selection` per family: sector and stock cells with n, meanR, λ, shift), `changes` (size moves and selection bar moves) (what moved since the previous table) and `prevId`.

## When it recomputes
- **Weekly:** queue job `weights_recompute` (lane `weights`), Fridays from 7 PM ET after the nightly job; Saturday / Sunday catch up if the API was down. Dedupe key `weights:<Friday date>`, so once a week. New weights apply from the next signals (Monday's).
- **New config version:** when the stored table's key differs from the running version (1.0.0 -> 1.1.0), one audited recompute is queued right away (`weights:key:<key>`).
- **First boot:** if no table exists, one is computed (`weights:init`).
- **On demand (the Friday review):** `POST /api/lquid/weights/recompute` (signed in; optional body `{"reason":"..."}`). It stores a new table and returns it with `changes`.
- Read: `GET /api/lquid/weights` (current table, switch, counts) and `GET /api/lquid/weights/history?limit=12`.

## On screen
Trades page, one muted line under the strategy chips: "Strategy weights: all x1.00 · N closed trades so far; a strategy needs 20+ to move · entry selection neutral", or the strategies that moved, how many sector tilts are on, and how many selection cells are stricter or easier. Hover for each strategy's trades, average R, win rate and weight, and the selection cells with their bar shift.

## Friday review checklist
1. `POST /api/lquid/weights/recompute` (or read the Friday 7 PM ET table with `GET /api/lquid/weights/history?limit=2`).
2. Read `changes` (it now includes selection bar moves, for example "pead selection / Energy: bar 0.00 -> +0.20 (stricter, 14 trades)"). Tell Jeremy only when something moved, in one line per strategy (for example "PEAD x1.00 → x1.15, 45 trades, +0.30R").
3. If a weight looks wrong (bad data, a broken `r`), switch it off (`POST /api/lquid/weights/mode {"mode":"off"}`) and look at the inputs. Never edit or delete stored tables.
4. Changing a number in `WEIGHTING_V1` is a new version (next: `1.2.0`), applied forward only, with Jeremy's OK.
