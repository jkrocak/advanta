# Git for LQUID

Repo: `jkrocak/advanta` on GitHub. The main checkout is Helix's: `/home/dev/.helix/repos/lquid` on `lquid-mvp`. The old checkout `~/projects/advanta` (`origin` = `git@github-advanta:jkrocak/advanta.git`, an SSH host alias with LQUID's own deploy key) and its worktrees in `~/projects/lquid-worktrees` keep their history and are no longer edited; the old checkout stays because it holds `server/.env`. LQUID's branches and keys are separate from every other project on this server.

## With Helix (the normal way)

- Every ticket `LQ-N` gets a branch `idea/lq-N` and a build folder `/home/dev/.helix/repos/lquid.builds/lq-N` (a git worktree of the main checkout).
- A build commits on its own branch only, with the commit rules below, and runs the tests. It never merges, pushes or deploys, and never changes `.helix/board/` by hand.
- Helix pushes the ticket branch, runs `scripts/lq use` to put it on the site, and when a person accepts the ticket merges it into `lquid-mvp` (normal merge, never force) and pushes.
- Helix commits and pushes board changes (`.helix/`) itself.
- `scripts/lq where <branch>` shows which folder a branch lives in.

The manual steps further down (`lq new`, `lq merge`, `lq push`) stay as a fallback for when Helix is not available and the owner asks for it. `lq` keeps its old default folders, so set Helix's first in that shell:

```bash
export LQ_MAIN=/home/dev/.helix/repos/lquid LQ_WORKTREES=/home/dev/.helix/repos/lquid.builds
```

## Branches

| Branch | Use |
|--------|-----|
| `lquid-mvp` | The one working branch. The main checkout stays on it. pm2 and `/srv/lquid` run from it unless `lq use` points elsewhere. Accepted tickets are merged here. |
| `idea/lq-N` | A Helix ticket branch, in its build folder `/home/dev/.helix/repos/lquid.builds/lq-N`. |
| `<feature-name>` | Older or manual feature branches in their own worktree (`$LQ_WORKTREES/<name>`, before Helix `~/projects/lquid-worktrees/<name>`). Lowercase, digits, `.` `_` `-`, for example `lquid-sector-codes`. |
| `main` | Not used for work. Do not touch it. |
| `lquid-mvp-pre-<piece>` | Local rollback labels (see below). Never move or delete them. |

Several feature branches can exist at once. Only one is live at a time (`scripts/lq use <name>`).

## Rules

- **Never force-push or rewrite history.** No `--force`, `-f`, `--force-with-lease`, `rebase`, `reset --hard`, `commit --amend` on a pushed commit, `filter-branch`, or `--no-verify`. If a push is rejected, `git pull --no-rebase origin lquid-mvp`, resolve, and push normally.
- Do not delete remote branches. Do not rename `lquid-mvp`.
- Commit only files you changed (`git add <paths>`, not `git add -A`). Never commit `dist/`, `node_modules`, `.env*`, logs or backups. A secret that reaches a commit is a stop-and-tell-Jeremy event.
- One idea per commit; the message says what and why in one line. Display-only changes say so. A trading-logic change names its reason, goal and exit ([CLAUDE.md](../CLAUDE.md) hard rule 3).
- Commit identity: use the repo's existing identity. If `git config user.name` is empty, add `-c user.name="Grok Bot (for jkrocak)" -c user.email="jkrocak@users.noreply.github.com"` to the commit command (the author on the recent commits).

## Manual fallback: a change on lquid-mvp

```bash
cd /home/dev/.helix/repos/lquid
git status --short                 # only your files should be listed
# edit, then:
scripts/lq deploy --fast           # live (deploy first), health-checked
git add <the files you changed>
git commit -m "live: <what changed>"
scripts/lq push                    # git push origin lquid-mvp (normal)
```

## Manual fallback: a feature branch

```bash
scripts/lq new lquid-my-feature            # branch + worktree from lquid-mvp
cd "$LQ_WORKTREES/lquid-my-feature"        # LQ_MAIN / LQ_WORKTREES exported as above; lq new prints the folder
# edit, commit there (same commit rules)
scripts/lq use lquid-my-feature            # builds it, points the live site at it, restarts the API from it
scripts/lq use lquid-mvp                   # back to the main branch's code
scripts/lq merge lquid-my-feature          # normal merge into lquid-mvp (labels the state before as lquid-mvp-pre-<name>)
scripts/lq deploy --fast && scripts/lq push
```

If a branch changes `package.json` or `package-lock.json`, run `scripts/lq deps <name>` once so the worktree has its own `node_modules` (worktrees share the main checkout's by symlink otherwise). A worktree's `server/.env` is a symlink to the main one; never open it.

Worktrees made before Helix (`lquid-r7`, `lquid-polish-1205`, and so on, in `~/projects/lquid-worktrees`) are historical. Leave them. They belong to the old checkout, so `lq use <name>` finds them only with the old defaults (`LQ_MAIN` unset).

## Rollback labels and tags

- `lq deploy` tags the deployed commit `live-YYYYMMDD-HHMMSS` (UTC, local tag). `git tag -l 'live-*'` is the list of what was live.
- `lq merge <name>` creates the branch `lquid-mvp-pre-<name>` at the pre-merge tip.
- Older labels `lquid-mvp-pre-r7`, `-pre-bubbles`, `-pre-workflow` and similar mark earlier deploys. `lquid-mvp-pre-workflow` is the tip before this workflow was set up.
- Undo a bad commit that is already pushed with `git revert <sha>` (a new commit), then deploy and push. Never reset a pushed branch.
- Undo what is *live* without touching git: `scripts/lq rollback client` and `scripts/lq rollback api` ([DEPLOY.md](DEPLOY.md)).
- To see a past state without moving the branch: `git worktree add ~/projects/lquid-worktrees/old-<x> <tag-or-label>` (detached), build it by hand, or `lq new <name> <tag-or-label>` and `lq use <name>`.

## GitHub

Normal pushes only. Helix pushes ticket branches and `lquid-mvp` after an acceptance; by hand, push only in the manual fallback. Tags stay local unless Jeremy asks for `git push origin --tags`. If a push fails for access reasons, stop and tell Jeremy (do not look for another credential).
