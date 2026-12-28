# Strategy lifecycle review, 2026-12-25

Config: strategy_lifecycle@1.0.0. Forward paper trades only (portfolio since 2026-12-02, plus the bench ledger); no backtests. Paper only, nothing here is advice.

## Tier moves
- None. Nothing met a rule on enough forward trades.

Why nothing else moved:
- pullback_rsi2: 7 closed trades, under the 30 needed to judge; no change
- pead: 2 closed trades, under the 30 needed to judge; no change
- cipher_confluence: 1 closed trades, under the 30 needed to judge; no change
- range_reversion: 3 closed trades, under the 30 needed to judge; no change
- double7_pullback: 12 closed trades, under the 30 needed to judge; no change
- high52_momentum: 3 closed trades, under the 30 needed to judge; no change
- ibs_reversion: weak on the bench (+0.02R over 120 trades) but no adjusted version has been tried yet, so it stays on the bench until one has
- turtle_breakout (bench): 3 closed trades, needs 30 before it can be promoted
- rs_line_high (bench): 5 closed trades, needs 30 before it can be promoted
- value_return (bench): 4 closed trades, needs 30 before it can be promoted
- value_return_short (bench): 1 closed trades, needs 30 before it can be promoted
- value_return_live (bench): 11 closed trades, needs 30 before it can be promoted
- value_return_short_live (bench): 2 closed trades, needs 30 before it can be promoted
- two_shelf_short_live (bench): 2 closed trades, needs 30 before it can be promoted

Desks: 8 of 12 in use after this review, 4 free.

## All strategies
| Strategy | Tier | Weeks in tier | Trades in tier | Shrunk R | Win % | All forward trades | All shrunk R | Entries in tier | Versions |
|---|---|---|---|---|---|---|---|---|---|
| PRSI (Pullback) | active | 3.3 | 7 | +0.05 | 43 | 7 | +0.05 | 7 | 1 |
| BRKO (Breakout) | active | 3.3 | 0 | +0.00 | 0 | 0 | +0.00 | 0 | 1 |
| PEAD (Earnings drift) | active | 3.3 | 2 | -0.12 | 0 | 2 | -0.12 | 3 | 1 |
| CIPH (Cipher 1.1) | active | 3.3 | 1 | -0.03 | 0 | 1 | -0.03 | 1 | 2 |
| RNGR (Range) | active | 3.3 | 3 | -0.17 | 0 | 3 | -0.17 | 5 | 1 |
| DBL7 (Double 7s) | active | 3.1 | 12 | -0.02 | 50 | 12 | -0.02 | 15 | 1 |
| HI52 (52-wk high) | active | 3.1 | 3 | -0.17 | 0 | 3 | -0.17 | 5 | 1 |
| WLFW (Wolfe Wave) | active | 2.3 | 0 | +0.00 | 0 | 0 | +0.00 | 3 | 1 |
| IBSR (IBS reversion) | bench | 2.3 | 120 | +0.02 | 47 | 120 | +0.02 | 146 | 1 |
| TRTL (Turtle) | bench | 2.3 | 3 | -0.17 | 0 | 3 | -0.17 | 21 | 1 |
| RSHI (RS high) | bench | 2.3 | 5 | -0.20 | 0 | 5 | -0.20 | 21 | 1 |
| VRTN (Value return) | bench | 1.6 | 4 | +0.15 | 100 | 4 | +0.15 | 8 | 1 |
| VRTS (Value return short) | bench | 1.6 | 1 | -0.06 | 0 | 1 | -0.06 | 2 | 1 |
| TSHS (Two-shelf short) | bench | 1.6 | 0 | +0.00 | 0 | 0 | +0.00 | 5 | 1 |
| TSHL (Two-shelf long) | bench | 1.6 | 0 | +0.00 | 0 | 0 | +0.00 | 0 | 1 |
| VRNL (Value return (live)) | bench | 1.6 | 11 | +0.34 | 73 | 11 | +0.34 | 23 | 1 |
| VRSL (Value return short (live)) | bench | 1.6 | 2 | -0.12 | 0 | 2 | -0.12 | 3 | 1 |
| TSSL (Two-shelf short (live)) | bench | 1.6 | 2 | -0.12 | 0 | 2 | -0.12 | 9 | 1 |
| TSLL (Two-shelf long (live)) | bench | 1.6 | 0 | +0.00 | 0 | 0 | +0.00 | 0 | 1 |
| TRLL (Turtle (live)) | bench | 1.6 | 0 | +0.00 | 0 | 0 | +0.00 | 23 | 1 |
| HI5L (52-wk high (live)) | bench | 1.6 | 0 | +0.00 | 0 | 0 | +0.00 | 0 | 1 |
| ALCH (ALAB channel) (pinned) | active | 1.1 | 0 | +0.00 | 0 | 0 | +0.00 | 1 | 1 |

Shrunk R = sum of each trade's R (clipped to -2..+3) divided by (trades + 15), so a thin record sits near zero.

## Bench leaders
- VRNL (Value return (live)): 11 closed bench trades, shrunk +0.34R, win 73%; needs 30 trades and +0.10R for a desk.
- VRTN (Value return): 4 closed bench trades, shrunk +0.15R, win 100%; needs 30 trades and +0.10R for a desk.
- IBSR (IBS reversion): 120 closed bench trades, shrunk +0.02R, win 47%; needs 30 trades and +0.10R for a desk.
- TSHS (Two-shelf short): 0 closed bench trades, shrunk +0.00R, win 0%; needs 30 trades and +0.10R for a desk.
- TSHL (Two-shelf long): 0 closed bench trades, shrunk +0.00R, win 0%; needs 30 trades and +0.10R for a desk.
- TSLL (Two-shelf long (live)): 0 closed bench trades, shrunk +0.00R, win 0%; needs 30 trades and +0.10R for a desk.
- TRLL (Turtle (live)): 0 closed bench trades, shrunk +0.00R, win 0%; needs 30 trades and +0.10R for a desk.
- HI5L (52-wk high (live)): 0 closed bench trades, shrunk +0.00R, win 0%; needs 30 trades and +0.10R for a desk.
- VRTS (Value return short): 1 closed bench trades, shrunk -0.06R, win 0%; needs 30 trades and +0.10R for a desk.
- TSSL (Two-shelf short (live)): 2 closed bench trades, shrunk -0.12R, win 0%; needs 30 trades and +0.10R for a desk.
- VRSL (Value return short (live)): 2 closed bench trades, shrunk -0.12R, win 0%; needs 30 trades and +0.10R for a desk.
- TRTL (Turtle): 3 closed bench trades, shrunk -0.17R, win 0%; needs 30 trades and +0.10R for a desk.
- RSHI (RS high): 5 closed bench trades, shrunk -0.20R, win 0%; needs 30 trades and +0.10R for a desk.

## Scouting
- No strategies added since 2026-12-18.
- Bench holds 13 of 8.

## Short candidates (flag only; no short is built or placed)
- None. A flag needs 30+ closed trades that keep losing.
