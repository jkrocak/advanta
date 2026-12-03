# Lab: momentum_first_pullback@1.0.0 (frozen)

**What the Lab is:** a forward test of a known idea with rules fixed up front. We do not backtest-and-tweak; we record what
the rules would have done, live, every weekday morning, and judge after a month or two. Paper/simulated only. Nothing in
the trading path reads lab tables or services (enforced by `server/src/lquid/lab/lab-isolation.spec.ts`).

Source: Ross Cameron (Warrior Trading) 1-minute first-pullback momentum day trade. Author results are unverified.

## Schedule and data
- Weekdays, passes every 10 minutes from 6:00 to about 9:45 AM CT (07:00–10:45 ET; entries only 07:00–10:00 ET, flat at 10:30 ET).
- Yahoo: screener `day_gainers` and `most_actives`, quote (volume vs 3-month average volume), quoteSummary `floatShares`,
  1-minute chart with premarket. Session cookie and crumb, ≤40 calls and ≤8 charts per pass.
- Tables: `lq_lab_candidates`, `lq_lab_trades`, `lq_lab_runs`. Code: `server/src/lquid/lab/`.

## Five pillars (all must pass; unknown = not passed)
| Pillar | Rule |
|---|---|
| Relative volume | today's volume ÷ 3-month average ≥ 5× |
| Gain | up ≥ 10% on the day |
| Price | $2 to $20 |
| Float | under 20 M shares |
| News | a headline today (or the stock is the day's #1 gainer) |

## Entry (1-minute bars)
- After a surge of at least 5% (low → high within 30 bars), wait for a pullback of at least one candle that retraces < 50%
  of the surge and never closes below VWAP or the 9-EMA; green-candle volume must outweigh red-candle volume.
- Trigger: the first candle to make a new high over the previous candle. Entry at the next bar's open (or the prior high, whichever is higher) + 0.25% slippage.
- Stop = the pullback low. Target = 2R. One trade per stock per day.

## Exits (fixed substitutes for tape reading)
Stop (stop assumed first if a bar touches both) · target 2R · topping tail (wick ≥ 2× body and ≥ ½ range, above entry) ·
close below 9-EMA or VWAP (exit next open) · flat at 10:30 ET. Exits take 0.25% slippage.

## Day walk-away rules
Stop for the day at −2R, after giving back half of a peak of ≥ 2R, or after 2 losses in a row.

## Not modelled
Level 2 / tape, halts, gaps inside a bar, queue position.

## Reading it
- `GET /api/lquid/lab`: status, days run, candidates, pillar passes, simulated trades, win rate, average R.
- `GET /api/lquid/lab/first-look?days=7`: one-week first-look summary (markdown and numbers). First look on 2026-12-10.
- `POST /api/lquid/lab/dry-run`: a live Yahoo pass that writes nothing.
- App: logo menu → Lab ("forward test · not trading").

A rule change is a new version (`@1.1.0`) tested separately; never edit 1.0.0 in place.
