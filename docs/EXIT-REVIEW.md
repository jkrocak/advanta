# Exit review (guessed exits, forward paper trades only)

**Rule (Jeremy, Dec 9, 2026):** strict-pattern strategies (Wolfe Wave, the Power of Three session model, and any exit that comes from the pattern itself) play out as designed. The **guessed** exits (initial stop, take-profit, trailing stop) are reviewed from **real forward paper trades** once there are enough, and any change ships as a **new strategy version in its own paper sleeve**. The locked version keeps running untouched. No backtest tuning, one dial at a time, and the reason, goal and exit of each change go in that strategy's doc.

**High priority (Dec 11, 2026):** review stops and targets against volume by price, including possible shorts, with the team before any exit change. See [VOLUME-REVIEW.md](VOLUME-REVIEW.md).

## What counts as guessed (from `server/src/lquid/core/strategies.ts`)

| Strategy (locked version) | Guessed exit dials | Pattern or rule exits (not reviewed here) |
|---|---|---|
| base_breakout@1.0.0 | stop 8% below the fill, target 20% above | none |
| pullback_rsi2@1.0.0 | stop 8% | close above the 5-day average; 7-session time stop |
| double7_pullback@1.0.0 | stop 8% | close at a 7-session high; 7-session time stop |
| pead@1.0.0 | stop 8% | 60-session hold (from the paper) |
| high52_momentum@1.0.0 | stop 8% | 126-session hold (from the paper) |
| cipher_confluence@1.0.0 / v1.1.0 | stop 8% (v1.1.0: support stop) | cipher / wave exits |
| range_reversion@1.0.0 (+ 1h / 4h rungs) | max stop %, 50% partial, 3×ATR trail, 15 / 40 bar limits | range floor / target from the range |
| wolfe_wave@1.0.0 | none (stop and target come from the wedge) | pattern |
| session_model@1.0.0 | none (sweep extreme stop, range target, flat 15:00 CT) | pattern |

## When a review is allowed

- **Minimum sample (proposal, Jeremy can change it):** at least **30 closed forward paper trades** for that strategy version and rung, the same floor the phase model uses before any dial moves (LQUID-PHASE-MODEL-SPEC.md, "Minimum sample"). Fewer trades: record only, judge nothing.
- **What is measured:** per closed trade, exit reason, R at exit, and the best and worst price reached while open (MFE / MAE, from stored marks and `highSinceEntry` where kept). The question is only whether the guessed dial stopped trades that later recovered (stop too tight), or gave back gains the pattern had earned (target or trail too loose).
- **What ships:** one dial on one strategy, as `<id>@<next version>` in a separate paper sleeve, with the reason, goal and a stop-or-undo point written in its doc before it runs.

## Status

| Date | Closed forward trades | Note |
|---|---|---|
| 2026-12-09 | 5 (all stops, −$125.34): range_reversion_4h 3, range_reversion 1, high52_momentum 1 | far below 30 for every strategy; nothing reviewed, nothing changed |
