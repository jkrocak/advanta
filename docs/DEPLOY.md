# Run, deploy and roll back LQUID

Everything below runs on the dev server as user `dev`. The helper is `scripts/lq` (in the repo). The server clock is UTC; Central Time is UTC-6.

## Helix runs the site

lquid is run from Helix. The main checkout is Helix's: `/home/dev/.helix/repos/lquid` on `lquid-mvp`. Each ticket is built in its own folder, `/home/dev/.helix/repos/lquid.builds/lq-N`, on branch `idea/lq-N`. `.helix/pipeline.json` tells Helix how to drive `scripts/lq`:

| Helix step | Command (Helix runs it in the main checkout) |
|------------|----------------------------------------------|
| Folders | `LQ_MAIN={root}` (main checkout), `LQ_WORKTREES={builds}` (build folders). Without them `lq` keeps the old defaults `~/projects/advanta` and `~/projects/lquid-worktrees`. |
| Links | `server/.env` in every checkout links to `/home/dev/projects/advanta/server/.env` (never opened); build folders link `client/node_modules` and `server/node_modules` to the main checkout's. |
| Setup | `npm ci` in `client/` and `server/` of the main checkout. |
| Show a branch | `scripts/lq use {branch}` (a ticket branch such as `idea/lq-12`, or `lquid-mvp` for the main checkout). Same build, backup, health check and automatic rollback as before. |
| Refresh | `scripts/lq deploy --fast`, only by the build that holds the site. |
| Check | `scripts/lq check`: exits 1 when the API health is not 200. |

On acceptance Helix merges the ticket branch into `lquid-mvp`, puts `lquid-mvp` back on the site (or the next ticket in progress) and pushes. Builds never run `lq deploy`, `lq use`, `lq merge` or `lq push`, and never restart the API. A build shows its work with `scripts/lq shot --local` (its own `client/dist`, nothing live read or changed).

`scripts/lq where <branch>` prints the folder `lq use` would put live and changes nothing, for example `LQ_MAIN=/home/dev/.helix/repos/lquid LQ_WORKTREES=/home/dev/.helix/repos/lquid.builds scripts/lq where idea/lq-12`.

Cut-over (once, after LQ-1 is accepted): Helix runs `scripts/lq use lquid-mvp` from its own checkout. That moves `~/lquid-active` from `~/projects/advanta` to `/home/dev/.helix/repos/lquid` (same pm2 app, same `/srv/lquid`, health-checked with automatic rollback). After that the old checkout is not edited; it stays because it holds `server/.env`.

The live pointer, backups, deploy lock, `/srv/lquid` and the pm2 app below are unchanged.

## How it runs

- **API:** pm2 app `advanta-api`, defined by `ecosystem.lquid.config.js`. It runs `/home/dev/lquid-active/server/dist/src/main.js` with that directory as its cwd, on `127.0.0.1:3010`, `NODE_ENV=production`. `~/lquid-active` is a symlink to the live checkout (the Helix main checkout after the cut-over; `~/projects/advanta` before it). The API reads its own `server/.env`; nothing here ever opens it.
- **Client:** static files built by Vite into `<checkout>/client/dist`, then copied with `rsync -a --delete` into `/srv/lquid/`. Caddy serves `/srv/lquid` at https://lquid.ai (no site gate since Dec 13, 2026: the app sign-in is the only login and sign-up is closed) and forwards `/api` to port 3010. The client polls `/version.json` and an open dashboard reloads itself after a deploy.
- **API watch.** `pm2 watch` is on for `advanta-api`. It watches only the live `server/dist` tree (the compiled build) with a 3 s delay, and ignores `dist-prev`, `dist-tmp`, `dist-next`, `node_modules`, logs, data, client, worktrees and backups. `lq api` / `lq deploy` build into `dist-next` and swap it in as `dist`, so watch fires only after a finished build, not mid-compile. The client stays static (rebuild + rsync).
- Ports used by other apps on this server (3001, 3002, 3005, 3101, 3102, 5174) are not LQUID's. Never use them.

## Commands

```bash
scripts/lq status           # active checkout, pm2 cwd, live client id, health, worktrees, last deploys
scripts/lq deploy [--fast]  # client + API from the active checkout (the usual command)
scripts/lq client [--fast]  # client only (vue-tsc + vite; --fast = vite only)
scripts/lq api              # API only
scripts/lq check            # curl: health, live id, /status 401, pm2 line; exit 1 when health is not 200
scripts/lq shot [sizes] [ms]# headless Chromium on /srv/lquid; sizes tv,phone,tabL; signed in: floor + Strategies sheet; console errors, screenshots to /tmp/lq-shots
scripts/lq shot --local ... # the same on this checkout's own client/dist (build first: cd client && npx vite build); LQ_OUT=<dir> picks the folder
scripts/lq shot-user [--reset] # make the screenshot test account and its login file (see below)
scripts/lq where <branch>   # dry run of lq use: which folder would go live
scripts/lq test             # vitest, server then client
scripts/lq logs [n]         # last n API log lines
scripts/lq new|use|merge|push|deps ...   # branches, see GIT.md (Helix runs use, merge and push; by hand only as a fallback)
scripts/lq rollback list|client|api
```

**Screenshot login (LQ-5, Dec 17, 2026).** `lq shot` signs in with the screenshot test account whose login is in `/home/dev/lquid-shot.env` (outside every checkout, mode 600, owner `dev`; `LQ_SHOT_FILE` picks another path). It then takes the signed-in floor and the Strategies sheet at each size (`tv.png`, `tv-strategies.png`, `phone.png`, ...) and prints console errors for each. Every Helix build uses it for its screenshots. Never open, print or commit that file, and never paste its contents into a chat.

- **No login file:** `lq shot` says so and still takes the login-page check (proves the bundle boots with no console errors).
- **Make or recreate it:** `scripts/lq shot-user` creates an ordinary user `shot-bot@lquid.ai` with a long random password and writes the file. It does nothing when the file is already there; `scripts/lq shot-user --reset` gives the test account a new password and rewrites the file. It writes only that one user (marked `shotBot`) and refuses if a real account has the same email. It never touches the paper accounts and prints no login.
- **What the account can do:** the same as any signed-in user (there are no roles). Sign-in itself is unchanged: no special username or bypass.
- `LQ_EMAIL` and `LQ_PW` in the environment still override the file for one command.

## What a deploy does

- **Client:** build in `<active>/client` (a failed build changes nothing live) → copy the current `/srv/lquid` to `~/lquid-backups/srv-lquid-auto-<UTC stamp>/` (the newest 15 are kept) → `rsync -a --delete dist/ /srv/lquid/`.
- **API:** `tsc -p tsconfig.build.json --outDir dist-next` (the running `dist` is not touched while compiling) → tar the current `dist` to `~/lquid-backups/server-dist-<stamp>.tgz` → `dist` becomes `dist-prev`, `dist-next` becomes `dist` → `pm2 restart advanta-api` → wait for `GET /api/lquid/health` to answer 200. If it does not within about a minute, the previous `dist` is put back and restarted automatically.
- `lq deploy` builds both first, so a build error leaves everything as it was. It tags the commit `live-<stamp>` and appends a line to `~/lquid-backups/deploys.log` (UTC).
- The working tree is deployed as it is, committed or not (that is the point: edit, see it live). Commit what you keep; `lq status` shows `+uncommitted` while the live build contains uncommitted edits.
- Do not run `tsc -p tsconfig.build.json` by hand in the live checkout, not even with `--noEmit`: it is incremental and writes `server/dist/tsconfig.build.tsbuildinfo`, and pm2 watch then restarts the live API (happened Dec 10, 2026 at 3:28 AM CT; no job was running). Type-check with `npx tsc -p tsconfig.build.json --noEmit --incremental false` (writes nothing) or let `lq api` build into `dist-next`.
- Restart guard: the persisted job queue ([JOBS.md](JOBS.md)) recovers a job that was mid-run, so the old clock-window guard is off. `lq` still refuses to restart the API while a trading job is actively running (`GET /api/lquid/health` → `jobs.running > 0`): wait for it, or try again in a few seconds. Client-only deploys are always allowed. `LQ_FORCE=1` overrides; use it only when Jeremy says so. If `jobs.transactions` is ever false, tell Jeremy (atomic units need a replica set).
- One deploy at a time: `lq` takes `/home/dev/lquid-deploy.lock`. The old `lquid-deploy-r7.sh` still works under the same lock but is retired; use `lq`.

- **Type-check without restarting:** in the live checkout run `npx tsc --noEmit --incremental false -p tsconfig.json` (in `server/`). Plain `npx tsc --noEmit` writes `dist/tsconfig.tsbuildinfo`, and pm2 watch restarts the API on it (seen Dec 6, 2026, 11:19 AM CT; harmless then, but it skips the `lq` running-job guard). `*.tsbuildinfo` is now in `ignore_watch`, which takes effect the next time pm2 is recreated from the ecosystem file (`lq use`).

## Pointing the live site at a branch

Helix does this for ticket branches. `scripts/lq use <branch>` finds the branch's folder through `git worktree list` of the main checkout (so `idea/lq-12` finds its Helix build folder, and an old feature name finds its old worktree; a folder under `LQ_WORKTREES` with that name is the fallback), builds that worktree (client and API), copies the client to `/srv/lquid`, flips `~/lquid-active` to it, and restarts the API from it (pm2 is recreated from the ecosystem file). `scripts/lq use lquid-mvp` goes back. If the API is unhealthy after a switch, `lq` flips back and restores the client by itself. Only one checkout is live at a time. The paper accounts live in MongoDB, not in a checkout, so switching never changes them, but a feature branch's server code does run against the real database: no trading-logic change on a feature branch goes live without Jeremy's decision, and a ticket that changes trading logic states its reason, goal and exit in the ticket before its size is approved.

## Health checks

```bash
curl -s http://127.0.0.1:3010/api/lquid/health          # {"ok":true,"mode":"paper",...}
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3010/api/lquid/status   # 401 without a login is correct
cat /srv/lquid/version.json                              # live client build id (UTC)
pm2 describe advanta-api | grep -E 'status|restarts|exec cwd'
```

`ok:false` before the nightly job runs for the new session (after 4 PM CT) is normal.

`info` in the health answer is context, never part of `ok` (cached 60 s): `info.skeptic` = the skeptic's effective mode (`enforce`, `shadow` or `off`, with the `env` and `db` sources; [SKEPTIC.md](SKEPTIC.md)), and `info.newsFeed` = the newest stored story's `fetchedAt` and age. `stale: true` (older than 36 h, the skeptic's `staleFeedHours`) means every buy at the next open gets the "no news evidence" trim (x0.75): check the 10-minute Google top-up and the nightly news. `info.sessionModel` = the session_model@1.0.0 heartbeat ([SESSION-MODEL.md](SESSION-MODEL.md)): today's newest `readAt` from `lq_session_days`, its age in minutes, each instrument's read (`reads`), `inWindow` (weekdays 08:30 to 15:10 CT) and `off` (LQUID_SESSION / LQUID_SCHEDULER off); `stale: true` = from 08:50 CT inside the window with no read today or the newest older than 20 min (Yahoo 15-minute bars failing or the service not ticking): check `lq logs` for `[Session]` warnings. `lq status` / `lq check` print all three on the health line. `info.process` = the API process (`pid`, `startedAt`, `uptimeMin`); `lq check` and `lq status` print `API up since ...` under the health line and add `NOT from an lq deploy` when the process started more than 2 minutes after the last `api` / `use` / `rollback-api` line in `deploys.log` (for example a pm2 daemon restart, as on Dec 10, 2026 at 12:07 AM CT). The job queue recovers such a restart by itself; the note is there so a review sees it.

## Rollback

1. **Client (fastest):** `scripts/lq rollback client` restores the copy taken before the last client deploy. `scripts/lq rollback list` shows the copies; `scripts/lq rollback client ~/lquid-backups/srv-lquid-auto-<stamp>` picks one. It first copies the current site to a new backup, so a rollback can be undone.
2. **API:** `scripts/lq rollback api` swaps `dist` and `dist-prev` and restarts (run it again to undo). Older builds are in `~/lquid-backups/server-dist-*.tgz`: `tar xzf <file> -C <checkout>/server` after moving the current `dist` aside, then `pm2 restart advanta-api`.
3. **Code:** `git revert <sha>` for a bad commit, or check the tags and labels in [GIT.md](GIT.md), then `lq deploy`. Never reset a pushed branch.
4. **Branch switch:** `scripts/lq use lquid-mvp`.
5. **pm2 definition itself** (only if `lq init` or the ecosystem file ever breaks it): the pre-workflow pm2 state is saved at `~/lquid-backups/pm2-dump-pre-workflow-*.pm2` (do not open it; it can hold environment values). Old-style start: `cd ~/projects/advanta/server && pm2 start dist/src/main.js --name advanta-api --cwd ~/projects/advanta/server`, then `pm2 save`.
6. Pre-workflow safety copies (Dec 5, 2026, 4:46 PM CT): `~/lquid-backups/srv-lquid-pre-workflow-20261205-224619/`, `server-dist-pre-workflow-20261205-224619.tgz`, git label `lquid-mvp-pre-workflow`.

## Backups

`~/lquid-backups/` holds the client copies, API `dist` tarballs and `deploys.log`. Old hand-made copies from before `lq` stay (about 150 MB total). Only the newest 15 `srv-lquid-auto-*` copies are pruned automatically.

## Environment variable names (names only)

The API reads these from `server/.env` (Jeremy edits it; Claude Code never opens it): `PORT`, `LISTEN_HOST`, `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `FRONTEND_URL`, `NODE_ENV`, `ALPACA_PAPER_KEY`, `ALPACA_PAPER_SECRET`, `ALPACA_DATA_FEED`, `LQUID_SCHEDULER` (`off` disables the scheduler and the job types it feeds), `SEC_USER_AGENT`, `LQUID_JOURNAL` (`off` stops the market-journal timer), `ANTHROPIC_API_KEY` (the AI read of the news, LQ-16; without it the panel says it is not set up), `LQUID_NEWS_AI` (`off` stops the AI read), `LQUID_NEWS_AI_MODEL` (optional, the model the AI read uses). Changing one needs an API restart: `scripts/lq api`. Worktrees reuse the main checkout's file through a symlink.

## Needs Jeremy (root or env)

Caddy routes (for example a second preview hostname), systemd or `pm2 startup` (boot persistence), package installs, `server/.env` changes, firewall and DNS. Write the exact steps and wait.
