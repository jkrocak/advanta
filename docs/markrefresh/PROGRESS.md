# Mark-refresh progress (paper only, NOT deployed)

Branch `lquid-markrefresh` off deployed tip 35a0cff. Local commits only. Resume from the first unchecked step.

- [x] 1. Pure helpers `server/src/lquid/core/mark-refresh.ts` (+ spec): tick grid (`nextTickAt` / `nextTickMs`, `isTickTime`, `isLastTick`), env switch, `refreshSymbols`, `markDecision`.
- [x] 2. `markAtTs` on PaperPositionSchema; `MarkRefreshService` (wall-clock setTimeout, no overlap, busy skips, one batched spark call, one 429 retry) registered in lquid.module.ts; service spec with in-memory fakes.
- [x] 3. `PaperService.portfolio()` returns `controlOpen` (not in totals); server spec.
- [x] 4. Client: deriveTrades concatenates pf.open + pf.controlOpen; TradeItem.markAtTs; muted 'updated HH:MM' on In Trades cards; client tests.
- [ ] 5. DEPLOY-NOTE.md, RESULT.md, final report.

## Notes
- Hourly `markAt` labels are 1h bar starts ('YYYY-MM-DD HH:MM' ET); treated as ending 1h later (capped at 16:00 ET).
- Date-only `markAt` (nightly close, open fill, our own refresh) only wins over a quote if its date is later.
