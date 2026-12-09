# wolfe_wave@1.0.0 (frozen v1, 2026-12-09)

Paper only. A new sleeve of the shared $10,000 paper portfolio ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md)). Jeremy asked for it on 2026-12-09 (t2879u/t2880u). **Forward results only:** signals count from the 2026-12-09 close. No backtest was used to choose or tune any number, and none is shown in the app.

Source: Bill Wolfe's Wolfe Wave, a five-point wedge. Points 1, 3, 5 are swing lows on a falling line; points 2 and 4 are swing highs on a second line that closes on the first; point 5 overshoots the 1-3 line; the target is the line through points 1 and 4. Author and community results are unverified. Bullish side only (the portfolio is long-only).

## Rules (frozen)

| Item | Rule |
|---|---|
| Timeframe, instruments | Daily bars, the lquid universe (250 names, free Yahoo data) |
| Swing point | A bar whose low (high) is the extreme of the 3 bars on each side, so it is confirmed 3 sessions later. Consecutive same-type points keep the more extreme. |
| Pattern | The last 5 alternating swing points inside the last 120 sessions are low, high, low, high, low (points 1 to 5). Point 5 is confirmed on the signal day (the signal fires once). |
| Order | Point 3 below point 1. Point 4 below point 2 and above point 1. |
| Wedge | The gap between the 2-4 line and the 1-3 line is smaller at point 4 than at point 2 (both positive). |
| Overshoot | Point 5 below point 3 and below the 1-3 line. |
| Size | Point 1 to 5 spans 20+ sessions; every leg 3+ sessions. |
| Stop | Point 5 low minus 0.25 x ATR(14); at most 8% below the signal close. |
| Target | The 1-4 line at the next session. Reward to risk from the close at least 1.5:1. Price above $5. |
| Entry | Next open (+0.05% cost), only if the open is no higher than the midpoint of target and stop (reward to risk from the open still at least 1:1). |
| Exit | Stop (gap fills at the open; stop wins a both-touch day), target (sell all; gap above fills at the open), or the next open after 20 sessions held. 5 bp cost per side. |
| Sizing | Risk 0.5% of equity to the stop, at most 5% per trade, 20% per strategy, then the portfolio caps. Same-day signals rank by reward to risk after the older sleeves. |

Code: `server/src/lquid/core/wolfe.ts` (pure geometry, `WOLFE_PARAMS`), `evalWolfe` in `core/strategies.ts` (`WOLFE_V1`), tests `core/wolfe.spec.ts`. It runs in the nightly job and the morning open-fill like every daily sleeve (managed exits: per-trade stop and target).

## Versioning

Any change is a new version (`@1.1.0`), tested separately; never edit 1.0.0. Exit: remove `WOLFE_V1` from `STRATEGIES` (open trades then need a manual close decision from Jeremy), or ignore the sleeve.

## Sanity check (counts only, not performance)

A count-only run over 250 stocks and about 4.3 years of daily bars fired 253 times in about 271,000 stock-sessions (about 0.23 a day across the universe, roughly 55 a year). It confirms the rule is not broken; the numbers were not used to change anything.
