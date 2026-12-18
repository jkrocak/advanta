# SKIPPED BUYS: what they would have done (skipped_buys_v1@1.0.0)

Paper only. Added Dec 18, 2026 (Helix ticket LQ-6). **Measurement only:** nothing here changes a portfolio limit, an order, a position or a paper account, and it feeds no decision ([CLAUDE.md](../CLAUDE.md) hard rule 3 is not triggered). A test enforces that the code has no write calls and no trading-engine imports.

## Why

The shared portfolio caps ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md)) decide how many signals become trades. By Dec 9, 33 buys were skipped against 24 filled. The opportunity audit ([OPPORTUNITY-AUDIT.md](OPPORTUNITY-AUDIT.md)) names these caps as the setting to change for more trades, and nothing recorded whether the skipped buys would have helped or hurt. This gives that evidence. Any change to a limit is its own decision, with a reason, goal and exit.

## What it measures

For every buy the portfolio skipped from **Dec 2, 2026** on (status `skipped` on the shared portfolio account), recomputed from the stored daily bars each time the page loads:

- **Session 0** = the session it was skipped on (the order's fill date, else the ET date it was settled, never before the signal).
- **Entry** = the open of session 0 plus the per-side cost; intraday (1h / 4h) buys use the signal price plus cost.
- **Price after 1, 5 and 10 sessions** = the close that many sessions after session 0, and the return from the entry.
- **Stop** = the buy's own plan stop (cipher's 8% rail applied as at a real fill), else the strategy's fixed stop under the entry, else none (the ALAB channel has no stop). **Hit** when any daily low from session 0 through session 10 reaches it; "not hit yet" until 10 sessions have passed.

The buys that **filled** on the same days are measured the same way from their real fill price, ignoring how they were really sold, so the two compare.

## Groups

By reason: Strategy full (`sleeve full`), Open-risk limit (`open risk cap`), Cash floor, Stock limit (`stock cap`), Intraday limit (`intraday cap`), Portfolio paused, and Other reasons (under one share by the position cap or risk budget, selection tilt, skeptic size, ALAB ladder room). And by strategy.

Each group shows how many buys it skipped, their average return, the share that went up and how many stops were hit so far (of every buy measured with a stop, including ones still inside their 10 sessions), against every filled buy from the days that group skipped on, and the difference.

## When it can be read

A group is read only once **20 skipped and 20 filled buys** on the same days have a **5-session** result. Until then it says "Too few to judge" with the count. When it can be read it says whether the skipped buys did better than, worse than or about the same as the filled ones. It never recommends a limit change.

## Where

- Core (pure): `server/src/lquid/core/skipped-buys.ts`; service `skipped-buys.service.ts`; `GET /api/lquid/skipped-buys` (login, read-only, cached 5 min).
- UI: **Strategies → Whole portfolio → Skipped buys** (`client/src/components/SkippedBuysView.vue`).
- Tests: `core/skipped-buys.spec.ts`.

## Exit

Pure display. To remove: revert the merge, or ignore the tab. No collection was added.
