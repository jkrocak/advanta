# portfolio_alloc@1.0.0: one shared paper portfolio

> **Requested 2026-12-03 (Jeremy, t2327u):** "It should be total ... the total amount we have available and then we're looking for opportunities. Within that each one has its own risk level and we find a balance of how much we allocate." Paper trading only. These defaults are live from the 2026-12-02 close. Changing a number means a new version (for example portfolio_alloc@1.1.0), applied from that day forward only. Nothing here was fitted to past results.

Code: `server/src/lquid/core/portfolio.ts` (`PORTFOLIO_ALLOC_V1` is the only place the numbers live). Tests: `core/portfolio.spec.ts`.

## What changed
- **Before:** each strategy had its own $10,000 paper account.
- **Now:**
  - There is **one $10,000 paper portfolio**. Every strategy is a **sleeve** that draws from the same equity and cash.
  - The strategies' entry and exit rules are unchanged; only sizing, and whether there is room, go through the portfolio.
  - The golden-trace test still proves the four locked v1.0 rule sets produce identical signals and exits.
- **Sleeves (8):**
  - Daily: `pullback_rsi2@1.0.0`, `base_breakout@1.0.0`, `pead@1.0.0`, `cipher_confluence@1.0.0`, `range_reversion@1.0.0`, `cipher_confluence@1.1.0`.
  - Intraday: `range_reversion_1h@1.0.0`, `range_reversion_4h@1.0.0`.
- **Random-entry controls** (`random_1h`, `random_4h`):
  - They stay **separate shadow accounts** with their own $10,000. They are comparisons, not capital that competes for room, and the screens say so.
  - They mirror their strategy's signals, so they measure stock picking, not the portfolio's room.
- **Old per-strategy accounts:**
  - They were archived read-only on 2026-12-03 and never deleted.
  - No account had any trade or pending order. This was checked before the switch: the migration refuses to run if a daily account holds a position or a pending order.
  - The archive note and the counts are stored on the portfolio record (`migration`).

## The defaults

| Limit | Default | Counted as |
|---|---|---|
| Starting equity | $10,000 | |
| One trade (position cap) | **5% of equity** | shares × entry |
| One strategy (sleeve cap) | **20% of equity** | cost of that sleeve's open trades |
| Everything in trades | **80% of equity** (so at least 20% cash) | cash after reserved daily entries |
| All 1h / 4h sleeves together | **15% of equity** | cost |
| Total open risk to stops | **4% of equity** | shares × (entry − stop), 0 once the stop is above the entry |
| One stock across all sleeves | **15% of equity** (three 5% adds) | market value |
| Drawdown pause | **10% below the portfolio high-water mark**: no new entries until reviewed | equity at the latest marks |
| Risk per trade | unchanged: **0.5%** for daily strategies, **0.25%** for the 1h / 4h rungs | |
| Stops | unchanged: each strategy's own (8% rail; range uses its floor stop) | |

**How one trade is sized:** shares are the smallest of (since 2026-12-09 the risk budget is multiplied by the strategy_weighting@1.0.0 weight, 1.0 until a strategy has 20+ closed forward trades; caps unchanged; see [strategy-weighting.md](strategy-weighting.md)):
- risk per trade ÷ (entry − stop);
- the position cap;
- the room left in the sleeve;
- the room left above the cash floor;
- the room left in that stock;
- the open-risk room;
- for 1h / 4h sleeves, the intraday room.

With an 8% stop and 0.5% risk a trade wants 6.25% of equity, so the 5% position cap usually sets the size: $500 a trade at $10,000.

**What binds in practice:**
- Each daily trade then risks 0.4% of equity, so the 4% open-risk cap allows about 10 daily trades at once (about 50% invested) before the 80% cap is reached.
- One strategy alone fills at four trades (its 20%).
- The tests show all of these cases: one trend active, two, and all six.

## When signals compete for room
The ranking is fixed and never discretionary:
1. Older sleeve first, in the order the sleeves joined: pullback_rsi2, base_breakout, pead, cipher_confluence, range_reversion, cipher_confluence v1.1, range_reversion_1h, range_reversion_4h, then double7_pullback and high52_momentum (added 2026-12-03, t2335u; appending a new sleeve at the end follows the same rule, so the version stays 1.0.0), then `wolfe_wave` and `session_model` (added 2026-12-09, t2880u; see [WOLFE-WAVE.md](WOLFE-WAVE.md) and [SESSION-MODEL.md](SESSION-MODEL.md)).
2. Then the strategy's own signal score.
3. Then the symbol, A→Z.

Reward:risk is not used because four of the six daily rule sets state no fixed target, so it is undefined for most signals. Ranking by it would quietly starve those sleeves.

## Timing: daily and intraday share one cash
- **Daily signals** are decided at the close and fill at the next open.
  - Right after the nightly signals, the portfolio **reserves room** for them in ranking order, sized at the signal close.
  - During the next session, the 1h / 4h sleeves see that reserved room as used, so they cannot spend it first.
  - At the fill, a daily order gets the smaller of its reservation and what the caps allow at the actual open.
  - A signal with no room reserved still fills if room has appeared by the open; otherwise it is **skipped**.
- **Intraday sleeves** size against everything open plus the daily reservations, bar by bar.
- **Lock:** the nightly job and the market-hours loop never run at the same time.
- **Simplifications (documented, conservative):**
  - Cash from a daily exit becomes usable at the nightly run, not at the moment of the exit.
  - Within one hourly pass, the 1h rung is processed before the 4h rung.

## Skipped signals
- **What is recorded:** every signal that gets no room is stored with status `skipped` and a plain reason: sleeve full, cash floor, stock cap, open risk cap, intraday cap, or portfolio paused.
- **Fills:** each records which limit set its size (for example "position cap").
- **On screen:** the Trades page shows skip counts by reason, which is what the limits cost.

## History gate (history_gate@1.0.0, 2026-12-03)
- A Cipher-family signal (cipher_confluence 1.0.0 and 1.1.0) on a stock with **under 2 years** of daily history is stored as **vetoed** ("low confidence: … years of history"), like a news veto. It is never traded.
- The strategy's rule output is unchanged. Only the signal's fate is.
- **Why:** these rules read monthly and weekly WaveTrend and a 3-year volume shelf. Under 2 years (the shelf's documented low-confidence line), that read is not trustworthy.
- **More:** see [OPPORTUNITY-AUDIT.md](OPPORTUNITY-AUDIT.md).

## Not changed
- The strategies' entry and exit rules, costs (5 bp per side), and fill timing (next open, or the next bar's open for 1h / 4h).
- The news veto, earnings blackout and context snapshots.
