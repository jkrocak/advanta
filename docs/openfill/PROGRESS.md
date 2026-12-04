# Open-fill (phase 1) progress

Branch `lquid-openfill` (from `lquid-mvp` f6348ec). Worktree `/home/dev/projects/lquid-worktrees/lquid-openfill`.
Phase 1 only: paper, local commits, no deploy / push / merge / prod DB.

## Steps
| # | Step | Status |
|---|---|---|
| 0 | Spec copied verbatim to `docs/openfill/open-fill-spec.md`; progress file | done |
| 1 | Extract `fillPendingDaily` (pure decision in `core/open-fill.ts`) | done (Open-fill 1) |
| 2 | Nightly step 1: `entryDate === d` stepped with `isEntryBar = true`; step 2 pending-only | done (Open-fill 1; tests in step 5) |
| 3 | `fillOpenOrders(d)` + live-open fetch/parse + preview (dry run) + `lq_job_runs` idempotency | done (Open-fill 2) |
| 4 | Scheduler (09:32–10:30 ET, max 3 attempts, `LQUID_OPENFILL=off`) + API (preview / run) | done (Open-fill 2: `openfill.service.ts`, own 60 s timer; `GET jobs/openfill/preview`, `POST jobs/openfill`, `GET jobs/openfill`) |
| 5 | Tests (equivalence, double fill, stale/holiday/429, entry-day exit, paused, lock, paper) | done (Open-fill 3: `openfill.spec.ts` 21, `core/open-fill.spec.ts` 12) |
| 6 | UI: deriveTrades pending, In Trades card, wall.ts, ProvisionalList fix | done (Open-fill 4) |
| 7 | DEPLOY-AND-RUN.md (Open-fill 6) + RESULT.md (Open-fill 7) | in progress |

## Blockers
none

## Last green test command
`cd server && npx vitest run && npm run build` → 223 passed, build ok (after Open-fill 5)
`cd client && npm run type-check && npx vitest run && npx vite build` → type-check ok, 55 passed, build ok (after Open-fill 4)

## 2026-12-04 11:08 CT
Jeremy: run the one-time fill now, before deploy. Open-fill 7: open-live ledger `at` is 09:30 ET (not Date.now()); one-off worktree runner `server/scripts/openfill-run.ts` (schedulers forced off; no pm2 restart). Server tests 224 passed, build ok.

## 2026-12-04 11:10 AM CT
One-time fill completed (paper). Backup /home/dev/lquid-backups/openfill-2026-12-04T17-08-44-015Z. 12 fills, 8 skips, cash 9515.11 -> 4808.08, lastProcessedDate still 2026-12-03, second run already-run. See DRYRUN-2026-12-04.md and FILL-2026-12-04.md. Deploy of this branch still required before 4 PM CT nightly. Nothing pushed. Production API not restarted.
