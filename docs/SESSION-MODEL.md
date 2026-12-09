# session_model@1.0.0 ("Power of Three", frozen v1, 2026-12-09)

Paper only. A new sleeve of the shared $10,000 paper portfolio ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md)). Jeremy asked for it on 2026-12-09 (t2879u/t2880u). **Forward results only, from 2026-12-09.** No backtest was used to choose or tune any number, and none is shown in the app.

Idea (community / ICT-style teaching, unverified): Asia sets a range, London often sweeps one side of it (the fake move), New York delivers the real move the other way. The volume and volatility differences between sessions are real; "London fakes, New York delivers" is mostly backed by hand-picked charts, not studies. That is what the forward test is for.

## Sessions (US Central time, exact; a bar belongs to a session by its start time)

| Session | Window (CT) |
|---|---|
| Asia | 18:00 the evening before to 01:00 |
| London | 01:00 to 08:30 |
| New York | 08:30 (US cash open) to 15:00 |

## Rules (frozen)

| Item | Rule |
|---|---|
| Instruments, data | ES=F and NQ=F (index futures), free Yahoo 15-minute bars (about 60 days of history exist, 5 days are read live). Paper exposure in dollars of the index price (fractional units), not a contract. |
| Asia range | Highest high and lowest low of the Asia bars. Needs 22 of 28 Asia bars and 24 of 30 London bars, else "no data", no trade. |
| Setup (long) | London trades below the Asia low and never above the Asia high. London out on both sides, or on neither: no trade. |
| Trigger | The first 15-minute bar that starts at or after 08:30 CT, closes by 11:00 CT, and closes back above the Asia low. If any New York bar trades at or below the London low first, the setup is void. |
| Entry | The next 15-minute bar's open + 0.05%. Only if the service sees the signal within 10 minutes of that open (never a stale fill). Skip if reward to risk from the entry is under 1:1. One trade per instrument per day. |
| Stop | The London low (the sweep low). |
| Target | The Asia high; sell everything there. |
| Exit | Stop (gap fills at the open; stop wins a both-touch bar), target (gap above fills at the open), or flat at the 15:00 CT close. Nothing is held overnight. 5 bp cost per side. |
| Sizing | Risk 0.5% of equity to the stop, at most 5% of equity per trade, 20% per strategy, then the portfolio caps (cash floor, open risk, per instrument). Fractional units; under $10 of room is no trade. |
| Short side | The mirror (London sweeps the Asia high, a bar closes back below it) is recorded as "observed" and never traded in v1: the paper portfolio is long-only. Trading it needs shorting support and would be a new version. |

Code: `server/src/lquid/core/session.ts` (pure rules, `SESSION_PARAMS`), `core/session-config.ts` (the displayed config and sizing through the portfolio allocator), `session.service.ts` (a 5-minute pass, weekdays 08:30 to 15:10 CT; writes only `lq_session_days` and the same position / ledger / cash records as other sleeves), `session.controller.ts` (`GET /api/lquid/session`, read-only). Tests: `core/session.spec.ts`, `session.service.spec.ts`. Switch off with `LQUID_SESSION=off` (needs an env change by Jeremy).

## Where it shows

Strategies page (rules), the sleeve table, Portfolio / Trades (positions appear like any other sleeve), and `Results` for the strategy (`/paper?s=session_model`) with a per-day log of each read. It has no desk on the 3D trading floor (the floor art is baked for exactly 10 desks).

## Versioning and exit

Any change is a new version (`@1.1.0`), tested separately. Exit: set `LQUID_SESSION=off` (Jeremy) or remove the service from `lquid.module.ts`; a position left open is closed at the next pass by the 15:00 CT flat rule.

## Sanity check (counts only, not performance)

On the 60 days of Yahoo 15-minute bars that exist (about 49 weekdays) the rule produced: ES=F 2 long and 1 short setups, NQ=F 3 long and 3 short; the rest were no sweep, both sides swept, invalidated before the reclaim, or reward-to-risk under 1:1. So expect roughly one long every two weeks across both instruments. The numbers were not used to change anything.
