# Open-fill: deploy, one-time run, rollback (PHASE 2 runbook)

> **Status, 11:10 AM CT Dec 4, 2026.** The one-time paper fill for 2026-12-04 already ran from the `lquid-openfill` worktree (see `docs/openfill/FILL-2026-12-04.md` and `DRYRUN-2026-12-04.md`). Do not run it again. What remains is the server+client deploy of this branch onto `lquid-mvp` **before the 4:00 PM CT nightly**, so tonight’s nightly uses `isEntryBar` for today’s new positions and only fills leftover `pending` orders (there are none). Production checkout is still `f6348ec`; live client build id is `2026-12-03T22:38:22.562Z` (`985a8ed`).


Written 2026-12-04 in phase 1 (branch `lquid-openfill`). **Phase 1 ran none of this.** Nothing was deployed, pushed,
merged, restarted or run against the live database. Every command below is for phase 2, after the Qucy gate, and
only when Jeremy / Captian say go. Paper only throughout: `TRADING_MODE` stays `paper`, no broker calls exist.

Spec: [open-fill-spec.md](open-fill-spec.md) (verbatim, approved 2026-12-04 10:37 AM CT).

---

## a) What is live now (rollback targets), verified read-only on 2026-12-04

| Piece | Live now | How verified |
|---|---|---|
| Server checkout `~/projects/advanta` (branch `lquid-mvp`) | `f6348ec70cd084fa7e534e1e2ee65e48b638e2f1` "Daily log: 7:15 AM CT check (pre-open; lastProcessedDate explained)" | `git -C /home/dev/projects/advanta log -1 --format='%H %s'` |
| Live client https://lquid.ai (`/srv/lquid`) | `version.json` id `2026-12-03T22:38:22.562Z` | read `/srv/lquid/version.json` (read only) |

- The client id is Vite's `BUILD_ID` (build timestamp), not a git SHA. It is 3 s after commit
  `985a8edacfd6e65fe7c2a4fb9fd17f89c709c8ac` (2026-12-03 16:38:19 CT, "Live floor batch 4 ...").
- The three later commits (`154c5e8`, `de961b1`, `f6348ec`) change **no client file**
  (`git diff --stat 985a8ed f6348ec -- client` is empty; only docs and two server comment edits). So the live
  client = the client at `985a8ed` = the client at `f6348ec`. **One rollback target covers both: `f6348ec`.**
- Note on git layout: the phase-1 worktree `/home/dev/projects/lquid-worktrees/lquid-openfill` is a worktree of the
  repo whose git dir is `/home/dev/projects/advanta/.git`. Its commits therefore exist in that object store as
  branch `lquid-openfill`. Branch `lquid-mvp` and the live checkout's working tree were **not** touched.

## b) Deploy (server + client)

`deploy.sh` is **not** in this repo or worktree. It lives at `/workspace/lquid-mvp/deploy.sh` on the operator box.
Usage: `./deploy.sh <base-commit> [server] [client] [push]`.
- `<base-commit>` is the commit **already on the server checkout** (`f6348ec`), not the new tip.
- It bundles `$BASE..lquid-mvp` from `/workspace/lquid-mvp/advanta`, then on the server
  `git pull --ff-only` into `~/projects/advanta`.
- `server`: `npm run build` + `pm2 restart advanta-api`.
- `client`: `npm run build` + `rsync -a --delete dist/ /srv/lquid/`.
- `push`: `git push` of `lquid-mvp` to GitHub from the server.

**Never run `deploy.sh` from the phase-1 worktree. Never merge inside `/home/dev/projects/advanta`.** That is the
live checkout: a merge there changes the running tree before any build and breaks the `f6348ec` base. The phase-1
commits are local-only until the steps below.

Sequence (phase 2):

1. **Qucy gate.** Review `git log --oneline f6348ec..lquid-openfill` (the commits are listed in [RESULT.md](RESULT.md))
   and the test counts.
2. **Re-check that nothing moved** (read only, on the server):
   `git -C ~/projects/advanta log -1 --format='%H %s'` must still print `f6348ec70cd0...`. If it doesn't, stop:
   the base below is wrong.
3. **Get the commits onto the operator box's `lquid-mvp`** (fast-forward, no merge commit, no rebase):
   - On the server: `git -C /home/dev/projects/lquid-worktrees/lquid-openfill bundle create /tmp/openfill.bundle f6348ec..lquid-openfill`
   - Copy `/tmp/openfill.bundle` to the operator box.
   - On the operator box, check that `git -C /workspace/lquid-mvp/advanta rev-parse lquid-mvp` is `f6348ec...`
     (or a descendant that you understand), then:
     `cd /workspace/lquid-mvp/advanta && git checkout lquid-mvp && git pull --ff-only /tmp/openfill.bundle lquid-openfill`
   - Check: `git log --oneline -8 lquid-mvp` shows the `Open-fill N:` commits on top of `f6348ec`.
4. **Pick the moment.** The deploy restarts `advanta-api` (pm2). Don't restart during the hourly 1h pass or the
   nightly. A safe slot is about :45 past an hour once `GET /api/lquid/intraday/status` shows the hour's `lastRun`
   finished. It must be before 17:00 ET (4:00 PM CT, the nightly window).
5. **Deploy from the operator box** (one command):
   ```bash
   cd /workspace/lquid-mvp && ./deploy.sh f6348ec server client push
   ```
   Expected output: the new tip from `git log --oneline -1`, then `server-ok`, `client-ok`, and the push line.
6. **Check after deploy:**
   - pm2 shows `advanta-api` online.
   - `GET /api/lquid/health` returns 200.
   - `/srv/lquid/version.json` has a new id.
   - `GET /api/lquid/jobs/openfill` returns `[]` (no run yet).
   - `LQUID_OPENFILL` is unset, so the job is on. It schedules only 09:32–10:29 ET on weekdays, so it does **not**
     auto-run today (deploy is after 10:30 ET). The first automatic run is Monday 2026-12-07 at 09:32 ET.

## c) Rollback (server and client). deploy.sh can't do it; it only fast-forwards

Before rolling back, record what is live:
`cd ~/projects/advanta && git rev-parse HEAD && git log -1 --oneline`. Also read `/srv/lquid/version.json`.

**Server + client together** (the target is `f6348ec`; its client equals the live `985a8ed` client, see a):
```bash
cd ~/projects/advanta
git switch --detach f6348ec            # the commit that was live before the deploy
cd server && npm run build && pm2 restart advanta-api   # RESTARTS THE API: intraday loop, watch, nightly timers restart too
cd ../client && npm run build && rsync -a --delete dist/ /srv/lquid/
```
- **Server only:** run the first two lines and the server line.
- **Client only:** use `git switch --detach 985a8ed` (or `f6348ec`), then the client line. If
  `/srv/lquid/version.json` shows a build newer than `2026-12-03T22:38:22.562Z` from some other deploy, roll the
  client back to that commit instead.
- `pm2 restart` drops any in-flight request and pass. Same timing rule as the deploy: not during the hourly pass,
  not during the nightly. Check `pm2 status` and `/api/lquid/health` afterwards.
- **Do not push a rewritten `lquid-mvp`.** The rollback only moves the server's working tree (detached HEAD) and
  `/srv/lquid`. GitHub `lquid-mvp` keeps the open-fill commits; reverting them there is a separate, explicit decision.
- To undo the rollback: `git switch lquid-mvp` (the branch still points at the deployed tip), then rebuild server
  and client the same way. A later `deploy.sh` needs the checkout back on `lquid-mvp` first, because it pulls with
  `--ff-only`.
- **Data after a code rollback is safe as is.** Positions the morning job opened (`entryDate` today,
  `fillSource: 'open-live'`) are normal open positions, and their orders are `filled`:
  - the old nightly steps them with `isEntryBar = false`. A new position has no pending exit, so stops, targets and
    partials come out the same;
  - the old nightly never re-fills them, because it only selects `pending`;
  - the only loss is the record-only `fillContext` snapshot, which stays empty.
- Restoring the database from the backup (d1) is a **separate decision for Jeremy**. A restore of those collections
  would also erase every intraday fill, provisional row and job run written since the backup.

## d) The one-time fill today (2026-12-04), through the app's own job path

Jeremy approved filling today's ~20 pending daily orders **once**, at the **real 09:30 ET open** (first 1-minute bar
at/after 09:30 ET), not the current price. The spec expects about 7–9 fills with about $9.5k cash. The rest are skipped
by the caps, each with a reason.

It must run **in the running app**, through the API, not from a script or a second process. The portfolio lock
(`withPortfolioLock`) is in-process. Only the running `advanta-api` shares it with the hourly intraday loop and the
nightly. It must also run on ET date 2026-12-04 and before the nightly (17:00 ET). After the nightly has processed
today, the job refuses ("the nightly already processed 2026-12-04"), and the nightly will have filled the orders from
the daily bar as before.

### d1) Backup first (read-only)

On the server, from the live checkout (after the deploy, so the script exists):
```bash
cd ~/projects/advanta/server && npx ts-node --transpile-only scripts/openfill-backup.ts
```
- It **reads only**. It exports `lq_paper_accounts`, `lq_paper_orders`, `lq_paper_positions`, `lq_ledger`,
  `lq_equity`, `lq_job_runs` and `lq_provisional_signals` to `~/lquid-backups/openfill-<UTC stamp>/` (mode 700/600).
- It prints only counts and the folder path. It takes the connection from the server's own environment
  (`dotenv/config`, the same pattern as `scripts/sanity-counts.ts`) and **never prints it**. Nobody needs to open or
  cat `.env`.
- **Operator confirmation needed:** the script was type-checked in phase 1 but never run, because phase 1 has no
  database access by design. Confirm `ts-node` runs there (the existing scripts use the same command). Confirm the
  counts look sane: about 20 pending orders today, one `portfolio` account. If the script can't run, stop and ask.
  Do not fall back to a `mongodump --uri ...` that needs the URI in the shell.

### d2) Preview (no writes)

In a browser tab logged in to https://lquid.ai, open the devtools console. The token is the app's own; this neither
prints nor copies it:
```js
const h = { Authorization: 'Bearer ' + localStorage.getItem('accessToken') }
const p = await (await fetch('/api/lquid/jobs/openfill/preview', { headers: h })).json()
console.log(p.status, p.summary.signalDate, p.summary.note ?? '', 'cash', p.summary.cashBefore, '->', p.summary.cashAfter)
console.table(p.summary.fills.map((f) => ({ strategy: f.strategyId, ticker: f.symbol, action: f.action, qty: f.shares ?? '', price: f.price?.toFixed(2) ?? '', open: f.open, reason: f.reason ?? f.binding })))
console.table(p.summary.missing)
```
- `GET /api/lquid/jobs/openfill/preview` runs the same fetch (first 1m bar at/after 09:30 ET per pending symbol) and
  the same decisions as the real run with `dryRun`. It writes no order, ledger, position or cash, and no `lq_job_runs`
  row.
- `action`:
  - `fill`: shows qty and price. The price is the open plus 0.05% slippage, the same as the nightly.
  - `skipped`: a cap (sleeve full, cash floor, stock cap, open risk cap) or portfolio paused.
  - `cancelled`: opened above the buy zone, at or below the stop, already holding, or no stop plan.
  - `wait`: no live open for that stock; it stays pending for the nightly.
- If the access token has expired (401), reload the page and repeat.

### d3) The one-time run

Only if the preview looks right:
```js
const r = await (await fetch('/api/lquid/jobs/openfill', { method: 'POST', headers: h })).json()
console.log(r.status, r.key, r.summary.note ?? '')
console.table(r.summary.fills.map((f) => ({ strategy: f.strategyId, ticker: f.symbol, action: f.action, qty: f.shares ?? '', price: f.price?.toFixed(2) ?? '', reason: f.reason ?? f.binding })))
```
- `POST /api/lquid/jobs/openfill` is one attempt of the scheduled job for today's ET date. It is
  `OpenFillService.run({ final: true })`, so stocks that have an open fill and any without one stay pending for the
  nightly.
- The fills happen under the portfolio lock, through `PaperService.fillOpenOrders` → `fillPendingDaily`, the nightly's
  own fill code.
- It is recorded as `lq_job_runs { name: 'openfill', key: '2026-12-04' }`.
- Expected `status`:
  - `ok`: every order decided.
  - `partial`: some stocks had no open and stay pending.
  - `skipped`: nothing eligible; the note says why.
  - `stale` / `error`: nothing was touched (quotes not from today, or HTTP 429); you may retry once later.
- A second POST returns `already-run` and changes nothing.

### d4) Verify afterwards

- `GET /api/lquid/jobs/openfill`: today's run has status `ok` (or `partial`).
- `GET /api/lquid/portfolio` → `pending`: no daily order with `signalDate` `2026-12-03` is left, except `wait` ones
  whose reason you understand. Those fill tonight from the daily bar.
- The `filled` orders have `fillDate` `2026-12-04` and `fillSource: 'open-live'`. Their positions are open with
  `entryDate` `2026-12-04`. Cash dropped by the sum of the fills.
- `lastProcessedDate` is still `2026-12-03`. The nightly moves it, as before.
- Tonight's nightly can't double-fill:
  - step 2 selects only `status: 'pending'`;
  - the morning positions are stepped once, as their entry bar (`isEntryBar = true`);
  - tomorrow, check that the ledger has exactly one `buy` row per filled order for 2026-12-04
    (Overview → activity; or each sleeve's ledger), and that the 2026-12-04 nightly `lq_job_runs` row is `ok`.
- The Live view shows the remaining pending orders as "Pending - fills at the open" under In trades. The Waiting list
  shows Filled $X / Skipped · reason.

**Report to Captian** (copy from the d3 table):
```
Open fill 2026-12-04 (paper, real 09:30 ET open), run <status> at <CT time>; cash <before> -> <after>
FILLED  <strategy>  <ticker>  <qty> @ <price>          (one line per fill)
SKIPPED <strategy>  <ticker>  <reason>                 (skipped / cancelled)
WAITING <strategy>  <ticker>  <reason> -> nightly fills (if any)
```

## e) Risks and deviations from the spec

1. **Entry-day events no longer free room at the same open.** The nightly-only path applied an earlier-ranked fill's
   same-day exit or partial (an intraday event) before sizing the next order at the same 09:30 open. That was
   look-ahead. The morning job can't see it, so later orders are sized without it. In the test fixture the shares
   come out the same and only the recorded limits differ (test "documented difference" in `openfill.spec.ts`), but
   on a busy day a later order could get fewer shares or be skipped.
2. **Sizing basis is the book at the open.** Equity comes from the latest marks (yesterday's close, or an intraday
   mark for 1h/4h positions). Cash is before today's daily exits. The nightly-only path used cash after today's
   daily exits, which is the same look-ahead as 1. This matches PORTFOLIO-ALLOC "cash from a daily exit becomes
   usable at the nightly run".
3. **The open price.** The morning job uses the first 1-minute bar at/after 09:30 ET. The nightly used Yahoo's daily
   bar open, and the two can differ by a few cents. Equivalence (tested) holds for the same opens.
4. **Conservative eligibility.** The morning job fills only when the nightly processed exactly the previous weekday.
   It skips (recorded `skipped`) on the day after a market holiday or a missed nightly, and the nightly then fills
   from the daily bar.
5. **Partial mornings.** If a stock still has no open after 3 attempts (or in the one-time `final` run), the others
   fill in the morning and that stock fills at night. It can lose room to later-ranked orders that filled in the
   morning.
6. **A crash mid-run** leaves the run `running`, which blocks more attempts that day. Each order is saved as it is
   decided, and the nightly fills whatever is still pending.
7. **Endpoint guard.** `POST /api/lquid/jobs/openfill` uses the same `JwtAuthGuard` as the other `jobs/*` endpoints:
   any logged-in user can trigger it. It is idempotent per day.
8. **Live view change (judgment call).** Daily pending orders now show under In trades as pending and are removed
   from Potential buys in the Live view, so a stock is in one place. `deriveWaiting` itself is unchanged; its
   existing test still passes. Intraday pending orders stay in Potential buys.
9. **ProvisionalList.** The board and the review now use one wording: "Pending - fills at the open" until the fill,
   then Filled / Skipped / Cancelled / Vetoed (cancelled and vetoed are no longer shown as "Skipped"). The 09:25 ET
   daily review section is titled "Yesterday (Thu, Dec 3)", or "Last session (...)" when it wasn't the previous
   weekday.
10. **Schema additions only.**
    - `fillSource` on orders and positions (`'open-live'` | `'nightly-bar'`).
    - `'skipped'` added to the `lq_job_runs` status enum. The provisional watch already wrote `'skipped'`, which
      mongoose would have rejected on save, so that latent bug is fixed as a side effect.
    - No API field was removed or renamed.
11. **Yahoo load.** About 20 extra chart calls per weekday morning, 0.4 s apart, with the same 429 back-off as the
    1h refresh (15 s, 45 s). On repeated 429 the batch stops, the run is `error`, and it retries up to 3 times.
12. **Not built:** Phase B (rough-market behaviour), any broker or live-trading path.

---

## Phase 2 record: rollback note taken before the deploy (Dec 4, 2026, 11:19 AM CT)

- Server checkout `~/projects/advanta` HEAD before deploy: `f6348ec70cd084fa7e534e1e2ee65e48b638e2f1` (branch `lquid-mvp`, clean).
- Live client `/srv/lquid/version.json` before deploy: `{"id":"2026-12-03T22:38:22.562Z"}`.
- `advanta-api` pm2 process: `/home/dev/projects/advanta/server/dist/src/main.js`.
- Exact rollback (server + client): `cd ~/projects/advanta && git switch --detach f6348ec && cd server && npm run build && pm2 restart advanta-api && cd ../client && npm run build && rsync -a --delete dist/ /srv/lquid/`
- Qucy note b (write `account.cash` per fill / in a finally in `fillOpenOrdersLocked`) is NOT in this deploy; later item.
- Deploy method: `./deploy.sh f6348ec server client` from the operator box (no `push` flag; GitHub push is not part of this approval).

## Phase 2 record: deployed (Dec 4, 2026, 11:19 AM CT)

- Deployed commit: `c2d8023` (Open-fill 9) on `lquid-mvp`; server checkout fast-forwarded from `f6348ec`. Server `npm run build` ok, `pm2 restart advanta-api` at 11:19 AM CT (before the 11:35 CT hourly pass), client built and rsynced to `/srv/lquid` (new `version.json` id `2026-12-04T17:18:32.953Z`). No `push` flag: nothing was pushed to GitHub.
- Method note: the first `./deploy.sh f6348ec server client` call was aborted by the tool after its fast-forward step. The build, rsync and restart steps were then run by hand on the server exactly as deploy.sh does them (server build, client build, `rsync -a --delete dist/ /srv/lquid/`, `pm2 restart advanta-api`).
- Verified after: `advanta-api` online, `/api/lquid/health` 200 with `mode: paper`; the 12 new positions present, cash 4808.08, no pending orders, `lastProcessedDate` 2026-12-03, one `openfill/2026-12-04` run (ok); a preview for 2026-12-04 now returns "no pending daily orders" (no writes); the new client bundle contains the "Pending - fills at the open" wording.
- Marks: `scripts/openfill-markonly.ts` ran `IntradayService.markPortfolio()` once (stored 1h bars, no Yahoo); `scripts/openfill-marks.ts` is the read-only check. The 12 new fills still carried their opens as marks because the last hourly pass (10:33 CT) ran before the 11:10 CT fill.
- Watch: first automatic morning run Mon Dec 7 at 8:32 CT; `LQUID_OPENFILL=off` needs an API restart; after tonight's nightly (after 4 PM CT) check the 12 positions stepped without errors and there are no unexpected buys.
