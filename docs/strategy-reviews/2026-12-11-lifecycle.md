# Strategy lifecycle review, 2026-12-11

Config: strategy_lifecycle@1.0.0. Forward paper trades only (portfolio since 2026-12-02, plus the bench ledger); no backtests. Paper only, nothing here is advice.

## Tier moves
- None. Nothing met a rule on enough forward trades.

Why nothing else moved:
- pead: 1 closed trades, under the 30 needed to judge; no change
- cipher_confluence: 1 closed trades, under the 30 needed to judge; no change
- range_reversion: 2 closed trades, under the 30 needed to judge; no change
- double7_pullback: 2 closed trades, under the 30 needed to judge; no change
- high52_momentum: 2 closed trades, under the 30 needed to judge; no change
- ibs_reversion (bench): 4 closed trades, needs 30 before it can be promoted

Desks: 8 of 12 in use after this review, 4 free.

## All strategies
| Strategy | Tier | Weeks in tier | Trades in tier | Shrunk R | Win % | All forward trades | All shrunk R | Entries in tier | Versions |
|---|---|---|---|---|---|---|---|---|---|
| PRSI (Pullback) | active | 1.3 | 0 | +0.00 | 0 | 0 | +0.00 | 3 | 1 |
| BRKO (Breakout) | active | 1.3 | 0 | +0.00 | 0 | 0 | +0.00 | 0 | 1 |
| PEAD (Earnings drift) | active | 1.3 | 1 | -0.06 | 0 | 1 | -0.06 | 2 | 1 |
| CIPH (Cipher 1.1) | active | 1.3 | 1 | -0.03 | 0 | 1 | -0.03 | 1 | 2 |
| RNGR (Range) | active | 1.3 | 2 | -0.12 | 0 | 2 | -0.12 | 3 | 1 |
| DBL7 (Double 7s) | active | 1.1 | 2 | +0.04 | 100 | 2 | +0.04 | 8 | 1 |
| HI52 (52-wk high) | active | 1.1 | 2 | -0.12 | 0 | 2 | -0.12 | 5 | 1 |
| WLFW (Wolfe Wave) | active | 0.3 | 0 | +0.00 | 0 | 0 | +0.00 | 0 | 1 |
| IBSR (IBS reversion) | bench | 0.3 | 4 | -0.10 | 50 | 4 | -0.10 | 69 | 1 |
| TRTL (Turtle) | bench | 0.3 | 0 | +0.00 | 0 | 0 | +0.00 | 5 | 1 |
| RSHI (RS high) | bench | 0.3 | 0 | +0.00 | 0 | 0 | +0.00 | 14 | 1 |

Shrunk R = sum of each trade's R (clipped to -2..+3) divided by (trades + 15), so a thin record sits near zero.

## Bench leaders
- TRTL (Turtle): 0 closed bench trades, shrunk +0.00R, win 0%; needs 30 trades and +0.10R for a desk.
- RSHI (RS high): 0 closed bench trades, shrunk +0.00R, win 0%; needs 30 trades and +0.10R for a desk.
- IBSR (IBS reversion): 4 closed bench trades, shrunk -0.10R, win 50%; needs 30 trades and +0.10R for a desk.

## Scouting
- Added 2026-12-09: RSHI (RS high). scouted candidate (docs/strategy-scouting.md): starts on the bench, paper traded in the background, hidden from the floor
- Added 2026-12-09: TRTL (Turtle). scouted candidate (docs/strategy-scouting.md): starts on the bench, paper traded in the background, hidden from the floor
- Added 2026-12-09: IBSR (IBS reversion). scouted candidate (docs/strategy-scouting.md): starts on the bench, paper traded in the background, hidden from the floor
- Bench holds 3 of 8. Next in the queue (docs/strategy-scouting.md): Bollinger band (20, 2) lower-band reversion above the 200-day (John Bollinger, Bollinger on Bollinger Bands (2001)).

## Short candidates (flag only; no short is built or placed)
- None. A flag needs 30+ closed trades that keep losing.
