# LQUID job queue

The API keeps a **persisted job queue**, so a restart (deploy, `pm2 watch`, crash) never drops or half-runs the hourly pass, the nightly job, the counterpart update or the morning open-fill. Jobs live in MongoDB (`lq_jobs`) and in memory per process. Nothing random: the same scheduled slot is always the same job, and a re-run never places a duplicate paper order or double-counts a fill.

Code: `server/src/lquid/jobs/` (`job-queue.service.ts`, `job.schema.ts`, `atomic.ts`).

## 23/5 hours (from Dec 6, 2026)

US stocks trade almost around the clock on weekdays: overnight 9:00 PM–4:00 AM ET (limit orders only), pre-market 4:00–9:30, core 9:30–4:00 (1:00 PM on early-close days), after-hours until 8:00 PM, then a daily pause 8:00–9:00 PM. The week runs Sunday 9:00 PM through Friday 8:00 PM. Holidays are still observed.

Paper jobs stay on the **core session**: the morning open-fill (09:32–10:29 ET, first 1-minute bar at or after 09:30 ET), the hourly/4h ladder, mark refresh (09:30–16:00 ET), and the nightly after 5:00 PM ET. Extended-session prices are shown as information only and never fill or mark a paper position.


## What runs through it

| Type | Trigger | Dedupe key | Atomic unit |
|------|---------|------------|-------------|
| `intraday` | 5-minute tick when a 1h bar is due | `intraday:<bar key>:<attempt>` | the whole ladder step: 1h + 4h sleeves, portfolio cash and progress, counterpart advance, marks |
| `nightly` | 10-minute tick after 5 PM ET, weekdays | `nightly:<session>:<attempt>` | each session day inside the paper step (fills, exits, ledger, signals, cash, `lastProcessedDate`) |
| `openfill` | 1-minute tick, 09:32 to 10:29 ET | `openfill:<ET date>:<attempt>` | the fill batch (orders, positions, ledger, cash) |
| `journal_snapshot` | 10-minute tick from 5:30 PM ET (weekdays after that session's nightly is ok, or from 7 PM ET; weekends too, for crypto) | `journal:<ET date>` | one upsert per date in `lq_market_journal` (record only, no trading writes) |
| `halving_estimate` | 10-minute tick, once per UTC day | `halving:<UTC date>` | one estimate doc per date in `lq_halving` plus journal tags (watch only, no trading writes) |
| `journal_backfill` | once, when no backfilled entry exists | `journal_backfill:journal_v1:2018-02-01` | history from free sources, `$setOnInsert` per date (never overwrites a snapshot) |

`<attempt>` is the number of earlier finished attempts for that slot in `lq_job_runs` (interrupted ones do not count), so the schedulers' existing retry rules are unchanged. `lq_job_runs` still records each attempt for the Data & jobs view. A run left `running` by a dead process is marked `interrupted` on the next boot, so the "already running" checks do not block the re-run.

Not queued (they write nothing trading-related and redo themselves on the next tick): mark refresh, the provisional watch, sentiment capture, news backfill, the lab.

## Why a restart is safe

1. **Queue.** On boot the queue reloads every `queued` job, plus every `running` job whose owner process is dead (or whose heartbeat is older than 90 s). It counts an interruption and runs the job again. Asking for the same slot twice still makes one job, because `dedupeKey` has a unique index.
2. **Atomic units.** The trading writes of one unit run inside a MongoDB transaction (`atomic()`). Mongoose joins it automatically (`transactionAsyncLocalStorage`), so the engine code is unchanged. If the process dies mid-unit, MongoDB discards the uncommitted writes. The re-run starts from the last committed progress (`lastProcessedDate`, `sleeveT`, order `status`), so it repeats nothing that already landed.
3. **Clean stop.** On `SIGINT` / `SIGTERM` (pm2 restart, watch) the process closes its Mongo connection, so an open transaction ends at once instead of after MongoDB's lifetime limit (60 s by default). The job stays `running` and the next boot recovers it.

Fallback: if the database cannot run a transaction (not a replica set, or a unit longer than the transaction time limit), nothing was committed. The unit then runs once more without a transaction (the old behavior), and a warning is logged and counted in `atomic.fallback`.

## Read the queue

- `GET /api/lquid/jobs/queue` (login): counts, queued and running jobs, recent ones, what this boot recovered, `transactions`, and `atomic` stats (committed, fallback, slowest unit).
- `GET /api/lquid/health` (public): `jobs: { transactions, queued, running, pid }`. `lq`'s restart guard reads `jobs.running`.
- Manual triggers (`POST /api/lquid/jobs/daily|intraday|openfill`) go through the queue too (`enqueueAndWait`).

## Add a job type

Register in the owning service's `onModuleInit`:

```ts
this.queue?.register<{ day: string }, any>('my_type', {
  handler: (payload, ctx) => this.doTheWork(payload.day),   // ctx: id, attempt, recovered
  failedIf: (r) => (r?.status === 'error' ? r.error : null), // optional: a returned result that counts as failed
  summarize: (r) => ({ status: r?.status }),                 // optional: stored on the job (cut to ~8 KB)
  lane: 'my_type',      // default: the type. One lane runs one job at a time; lanes run side by side
  maxFailures: 1,       // failed (not interrupted) runs before enqueue stops re-queuing the same key
  maxInterruptions: 3,  // dead-process restarts before the job is given up
});
```

Enqueue it from a timer or a route:

```ts
await this.queue.enqueue('my_type', { day }, `my_type:${day}`);                               // fire and forget
return this.queue.enqueueAndWait('my_type', { day }, `my_type:manual:${Date.now()}`);          // manual, waits
```

Rules for a handler:

- Put the writes that must land together in `atomic(model.db, 'label', () => …)`. Use progress already in the database, so a re-run after a crash skips what committed.
- Keep external fetches (Yahoo, news) outside the atomic unit. A unit should be short (seconds; under 50 s).
- No randomness. A recovered job (`ctx.recovered`) must give the same paper result as a clean first run.
- The queue only wraps how work is triggered and recorded. Strategy, signal and sizing logic stay where they are (CLAUDE.md hard rule 3).

## How it was tested (Dec 5, 2026)

- `server/src/lquid/jobs/job-queue.restart.spec.ts` uses real child processes on a throwaway in-memory MongoDB replica set (`mongodb-memory-server`, never the live database). Child A runs a `test_engine` job that writes the way the paper engine does: order, fill, position and ledger row per stock, then cash and progress, one session per atomic unit. A is killed in the middle of session 2 (stock 3 of 5). Child B boots, recovers the job and finishes it.
  - SIGKILL: B recovered the job (attempt 2, 1 interruption). Result: 15 orders, 15 fills, 15 positions, 15 ledger rows, 0 duplicates, cash exactly $8,500, one job document. B waited about 21 s for MongoDB to expire A's open transaction (the test sets the limit to 15 s; production default is 60 s).
  - SIGINT, as pm2 sends: same result, and the re-run finished in about 3 s (the connection close ended the transaction at once).
  - Control, the same SIGKILL without `atomic()`: 18 orders for 15 slots (3 stocks duplicated). This is what a mid-run restart could do before.
- `job-queue.spec.ts`: enqueue and dedupe, failed re-queue limits, `failedIf`, boot recovery of a dead owner, a live owner left alone, queue order, give-up after repeated interruptions, and `atomic()` rollback of create, save, update and insertMany.

Run them: `cd server && npx vitest run src/lquid/jobs/` (about 45 s; the first run downloads a MongoDB test binary into `~/.cache/mongodb-binaries`).

## Boot self-check

Every live boot enqueues a `boot_check` job that waits 15 s and writes nothing but its own `lq_jobs` document. If the API restarts inside those 15 s, the next boot logs `recovered boot_check …` and lists it under `recoveredOnBoot` in `GET /api/lquid/jobs/queue`. That proves the reload path on the real database without touching paper data. `boot_check` is left out of `health.jobs` (and so out of `lq`'s guard). Finished ones are pruned after 7 days.
