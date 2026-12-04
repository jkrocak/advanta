# Mark-refresh: result (paper only, NOT deployed)

Branch `lquid-markrefresh`, off deployed tip 35a0cff. Local commits only: no push, merge, deploy, pm2 or broker calls.

## Commits

| sha | subject | time |
|---|---|---|
| 2c976c8 | Mark-refresh 1: pure helpers (5-minute ET tick grid, env switch, mark decision) | 2026-12-04 11:30 CT |
| 0a16597 | Mark-refresh 2: MarkRefreshService (wall-clock 5-minute grid, no overlap, one spark call), markAtTs field | 2026-12-04 11:33 CT |
| 508f36e | Mark-refresh 3: portfolio() returns controlOpen (shadow opens, outside portfolio totals) | 2026-12-04 11:36 CT |
| b57eb63 | Mark-refresh 4: In Trades lists control shadow opens; muted 'updated HH:MM' from markAtTs | 2026-12-04 11:38 CT |
| (this) | Mark-refresh 5: deploy note and result | |

## Tests

- Server: 26 files, **254 tests** passed (was 238 before; +14 `core/mark-refresh.spec.ts`, +14 `markrefresh.spec.ts`, +2 `paper-controlopen.spec.ts`), `npm run build` clean.
- Client: 6 files, **58 tests** passed (+3 in `model.spec.ts`), `npm run type-check` clean, `npx vite build` OK.

## Tick grid and no-overlap

- `nextTickAt(now)` (pure, `core/mark-refresh.ts`): the next 5-minute grid instant strictly after `now`. ET offsets
  are whole hours, so the ET 5-minute grid is the epoch 5-minute grid. If that instant is not a weekday 09:30..16:00 ET
  (16:00 included), the result is the next weekday's 09:30 ET via `etInstant` (DST-safe). `nextTickMs = nextTickAt(now) - now`.
- The service arms one `setTimeout` for that slot (no `setInterval`, nothing at boot). When it fires it **re-arms
  first, from `Date.now()`**, then runs the tick, so a slow run can never shift later slots. A timer that fires early
  waits for its slot; one that fires more than 4 min late (sleep/suspend) is skipped.
- No overlap: a `running` flag; a slot that fires while the previous run is still going is skipped. A tick is also
  skipped when the nightly (`SchedulerService.busy`), the hourly pass (`IntradayService.busy`) or the morning open-fill
  (`OpenFillService.busy`) is running. That is checked before the quote call and again after it. No new getters were
  needed (all three already exist). The last slot is 16:00 ET, so it never touches the 17:00 ET (4 PM CT) nightly.
- Holidays aren't in a calendar: their slots fire, and `quoteIsToday` rejects yesterday's quotes, so nothing is written.

## Quote call

One `GET query1.finance.yahoo.com/v7/finance/spark?symbols=…&range=1d&interval=1d` per tick for the open symbols only
(same endpoint and `parseSpark` as the provisional watcher's batch path). A 429 is retried **once** after 5 s, and a
second 429 skips the tick. Per position, `markDecision` writes only `{mark, markAt: ET date, markAtTs: quote time}`
with `updateOne({_id, status: 'open'}, {$set: …})`. It skips a position when any of these holds:
- the price is non-finite or ≤ 0;
- the quote is not from today (ET);
- the quote is from before 09:30 ET;
- the existing `markAtTs` is at or after the quote time;
- the hourly `markAt` label 'YYYY-MM-DD HH:MM' (a 1h bar start) means a bar that ends (start + 1h, capped at 16:00 ET)
  after the quote time;
- a date-only `markAt` is from a later date;
- the position was entered after the quote.

Logging: debug per tick, one INFO for the 16:00 ET tick. Nothing goes to lq_job_runs.

## Symbol set

`positions.find({account: {$in: ['portfolio', ...CONTROL_IDS]}, status: 'open'})`. That covers the portfolio's open
positions plus the random-control shadow accounts (e.g. `random_4h` ADP). Closed positions and archived
per-strategy accounts are excluded (tested).

## Client (In trades)

- `PaperService.portfolio()` adds `controlOpen` (control open rows via `openRow`, with `sleeveName` = sleeve short,
  `control: true`). It is not inside `open` and not in equity, cash, invested, reserved, openRisk, today, sleeves or
  openPnl. A test checks these fields are identical with and without control positions.
- `deriveTrades` lists portfolio opens (largest move first), then control opens, then daily pending orders.
  `pnlPct` still comes from `unrealizedPct ?? 0`. Control rows carry `control: true` and their sleeve short
  ("Random 4h") as the cue, with a tooltip "Shadow benchmark (random control), not in the portfolio". The status line
  counts them separately ("N open · K shadow"). A new control entry is announced as a shadow entry, and trade pop-up
  alerts still cover portfolio positions only.
- `TradeItem.markAtTs?`: the card shows a muted "updated HH:MM" (viewer's local time) when present, and nothing when absent.

## Risks

1. **Sizing inputs see fresher marks.** `mark` is what the existing code values open positions at. The morning
   open-fill (`startEquity`, from 09:32 ET) and the hourly pass's book equity therefore value open positions at
   ≤5-minute-old quotes instead of the last 1h/daily close. The logic is unchanged, but the equity number it sizes
   from can differ slightly. The hourly pass still overwrites portfolio marks with its 1h close before its drawdown
   check (our date-only `markAt` sorts below its 'date HH:MM' label), and the nightly overwrites with the daily close.
2. **Control rows can go stale if the refresh stops.** `openRow` uses `mark ?? lastClose`. Controls had no `mark`
   until now. After the first refresh, if it stops (off switch, repeated 429s), control rows on In trades and the
   Sleeves view keep the last refreshed mark while the hourly pass keeps moving `lastClose`. Fix: run the `$unset`
   in DEPLOY-NOTE.md. Control account equity (accountSummary) still uses `lastClose`, so % and equity may differ slightly.
3. **A small race with the hourly pass.** The hourly pass's timer isn't grid-aligned, so it could start during the
   ~ms write loop (both busy checks passed). The worst case is one mark/markAt reverted to the hourly pass's slightly
   older value. Only mark fields are ever `$set` by the refresh, so trade state can't be corrupted. The portfolio lock
   is not taken.
4. **Hourly overwrites newer marks.** The hourly `markPortfolio` will overwrite a fresher refresh mark with the 1h
   close (existing rule, unchanged). The next 5-minute tick restores it.
5. Holidays are detected only by quote date. Half-days: ticks after the 13:00 close write the closing quote again
   (same time → skipped as "newer markAtTs").
6. Yahoo load: up to 79 calls/day of one batch each, alongside the provisional watcher's calls. 429s skip that tick only.
