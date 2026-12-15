---
id: LQ-1
title: Bring lquid into Helix
type: feature
units: 2
approved: 2026-12-15
approved_by: Jeremy (temporary) (in chat: "Yes")
submitted: 2026-12-15
accepted: 2026-12-15
accepted_by: Jeremy (temporary)
final_units: 2
batch: no
needs:
blocks:
relates:
---
Make lquid run under Helix while keeping its own scripts/lq helper, backups, health checks and rollback.

Pipeline file to add as .helix/pipeline.json:

{
  "branch": "lquid-mvp",
  "ticketBranch": "idea/{id}",
  "env": { "LQ_MAIN": "{root}", "LQ_WORKTREES": "{builds}" },
  "links": {
    "server/.env": "/home/dev/projects/advanta/server/.env",
    "client/node_modules": "{root}/client/node_modules",
    "server/node_modules": "{root}/server/node_modules"
  },
  "setup": ["npm --prefix client ci --no-audit --no-fund", "npm --prefix server ci --no-audit --no-fund"],
  "serve": {
    "url": "https://lquid.ai",
    "show": "scripts/lq use {branch}",
    "refresh": "scripts/lq deploy --fast",
    "check": "scripts/lq check"
  }
}

Changes:
- scripts/lq: MAIN and WT come from LQ_MAIN and LQ_WORKTREES (defaults stay /home/dev/projects/advanta and /home/dev/projects/lquid-worktrees). Live pointer, backups, lock, /srv/lquid and the pm2 app stay as they are.
- scripts/lq use: resolve a branch to its folder through git worktree list (works for idea/lq-12 and for old feature names); lquid-mvp means the main checkout.
- scripts/lq where: dry run of that lookup, for checking without touching the live site.
- scripts/lq check: non-zero exit when health is not 200, so Helix can tell a broken site.
- scripts/lq shot --local: use the checkout client/dist instead of /srv/lquid.
- CLAUDE.md, docs/DEPLOY.md, docs/GIT.md: Helix checkout /home/dev/.helix/repos/lquid is the main checkout; ticket branches idea/lq-N in Helix build folders; builds commit on their branch, run tests and never run lq deploy or lq use; Helix puts work on the site, merges on acceptance and pushes. Hard rules on secrets, paper accounts, history and the owner's root and env steps stay unchanged.
- Trading safety: while a ticket holds the site, its server code runs against the real paper accounts. A ticket that changes trading logic must state its reason, goal and exit in the ticket before approval.
- Worklog and floor backlog: open work lives on the board; the files keep their history.

Cut-over: once this ticket is accepted, Helix runs scripts/lq use lquid-mvp from its own checkout, which moves the live site from /home/dev/projects/advanta to /home/dev/.helix/repos/lquid (same pm2 app, same /srv/lquid, health-checked with automatic rollback). After that, the old checkout is no longer edited; it is kept because it holds server/.env.

## Acceptance criteria
- [x] Helix pipeline file .helix/pipeline.json added as in the description
- [x] scripts/lq reads the main checkout and worktree folders from LQ_MAIN and LQ_WORKTREES (defaults stay the current paths)
- [x] lq use accepts a Helix ticket branch such as idea/lq-12 and finds its build folder; lq use lquid-mvp means the main checkout
- [x] New lq where <branch> prints the folder lq use would put live and changes nothing
- [x] lq check exits with an error when the API health check fails
- [x] New lq shot --local takes screenshots of the checkout's own built client so a build can show its work without being live
- [x] CLAUDE.md describes the Helix way of working: Helix folders are allowed places; builds commit on their own branch and never deploy; Helix shows the work on the site and merges and pushes it (replacing the daily loop and the standing commit-and-push approval)
- [x] CLAUDE.md: a ticket that changes trading logic states its reason and goal and exit in the ticket before its size is approved
- [x] docs/DEPLOY.md and docs/GIT.md describe the Helix checkout and ticket branches and say Helix runs lq use and the merge and push; manual lq new / merge / push kept as a fallback
- [x] docs/WORKLOG.md and docs/floor/BACKLOG.md point to the Helix board for open work; builds no longer add worklog lines; history kept
- [x] Server and client tests pass and lq where is checked on the main checkout and on a build folder

## History
- 2026-12-15 created, 2 units proposed (Claude (Helix chat))
- 2026-12-15 edited acceptance criteria (Claude (Helix chat))
- 2026-12-15 approved at 2 units (Jeremy (temporary) (in chat: "Yes"))
- 2026-12-15 backlog → ready (Claude (Helix chat))
- 2026-12-15 ready → in-progress (Claude (Helix chat))
- 2026-12-15 ticked criteria 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 (Claude (Helix chat))
- 2026-12-15 ticked criterion 11 (Claude (Helix chat))
- 2026-12-15 in-progress → review (Claude (Helix chat))
- 2026-12-15 accepted (Jeremy (temporary)), 2 units
