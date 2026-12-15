# LQUID (repo: advanta)

LQUID (styled `lquid`, site https://lquid.ai) is a paper-trading app: a locked set of rule-based strategies run forward, on paper only, as sleeves of one shared $10,000 portfolio over a 250-stock universe. The app shows them on a live "trading floor" (the v10 room with the Trade Rail, the main page) plus two sections: **Strategies** (every strategy with how it works, its trades and its money; Trades and Sleeves live here) and **Market** (Stocks, each stock, Patterns, Journal). Goal: find a real edge and magnify it ([docs/BUSINESS-GOAL.md](docs/BUSINESS-GOAL.md)). Nothing here is live trading and nothing is advice.

LQUID is its own product. It shares a dev server with other apps but no code, branches, keys, databases or pm2 apps. Never read, edit or restart anything outside this repo, `/srv/lquid`, the `advanta-api` pm2 app and `/home/dev/lquid-*` (backups, worktrees, `lquid-active`).

Product naming: **Advanta** is the repo and project name; **LQUID** is the product.

## Hard Rules

1. **Never read `server/.env*`, and never print a secret, key or token** (not in chat, logs, commits, docs or Jira). Do not open `.env` files, `~/.ssh`, `~/.pm2/dump.pm2` or any credential file. The variable names are listed in [docs/DEPLOY.md](docs/DEPLOY.md). If you need a value changed, ask the owner.
2. **The owner makes root and env changes:** Caddy, systemd, users, packages, `server/.env`, firewall, DNS. If a task needs one, write the exact steps for the owner and stop.
3. **No trading-logic change without a stated reason, goal and exit.** Strategy rules, sizing, caps, entries, exits, universe, news veto and scoring only change when the owner decides it and the change names why, what it should achieve and how we stop or undo it. Display-only work is fine. Specs: [docs/LQUID-MVP-PLAN.md](docs/LQUID-MVP-PLAN.md) and the strategy docs below.
4. **Nothing random goes into trading.** Entries, exits, sizing and ranking are deterministic and pre-registered. The random control accounts (`random_1h`, `random_4h`) were retired on Dec 4, 2026 (archived, not deleted). The `counterpart` field on real range_reversion trades is measurement only: a seeded comparison stock stored on the real position record. It has no account, no orders and never feeds a decision.
5. **Keep the paper accounts and their history intact.** Never reset, delete, rewrite, backfill or re-run them. Frozen positions stay frozen. No scripts under `server/scripts/` that write to the database unless the owner asked for that exact run.
6. **Never force-push or rewrite history.** No `--force`, `--no-verify`, `rebase`, `reset --hard`, `commit --amend` on pushed commits. Rollback is a new commit or a deploy rollback ([docs/GIT.md](docs/GIT.md)).
7. **Deploy first.** This is a dev and internal app: check your work (build, a quick headless look, console errors), put it live with `scripts/lq`, then report. There is no QC wait for dev work. Full QC only at a release, which the owner calls.
8. **Do not touch other things on the server:** other pm2 apps, other checkouts, Caddy, ports you did not start. LQUID uses API port 3010 (127.0.0.1) only.

## How The Server Is Laid Out

| What | Where |
|------|-------|
| Main checkout (edit here) | `~/projects/advanta`, branch `lquid-mvp` |
| Feature branches | worktrees in `~/projects/lquid-worktrees/<name>` |
| Live pointer (like a switch) | `~/lquid-active` -> the checkout that is live (default: main checkout) |
| API | pm2 `advanta-api`, runs `~/lquid-active/server/dist/src/main.js`, port 3010, MongoDB |
| Client (static) | built in `<checkout>/client/dist`, copied to `/srv/lquid/`, served by Caddy at lquid.ai (no site gate since Dec 13; the app sign-in is the login, sign-up closed) |
| Backups and deploy log | `~/lquid-backups/` (`deploys.log` lists every deploy) |

## Daily Loop (edit in place, see it live)

```bash
cd ~/projects/advanta            # you are on lquid-mvp
# ...edit client/src or server/src...
scripts/lq deploy --fast         # ~35 s: client (vite) + API (tsc) built, backed up, live, health-checked
scripts/lq client --fast         # client only, ~13 s (most UI work)
scripts/lq api                   # API only, auto-rollback if unhealthy
scripts/lq check                 # health + live id (curl);  scripts/lq shot  = headless look
git add <files> && git commit    # then: scripts/lq push   (normal push, never force)
```

If the session runs as root, run `lq` as dev in a clean login shell: `runuser -l dev -c 'cd ~/projects/advanta && scripts/lq client'` (a plain `runuser -u dev` keeps root's VS Code `NODE_OPTIONS` and the build fails).

`lq deploy` without `--fast` also runs `vue-tsc` on the client (about 20 s longer). Use it before pushing anything large. Run `scripts/lq` with no arguments for the full command list. All details: [docs/DEPLOY.md](docs/DEPLOY.md).

Feature branches (a couple at once): `scripts/lq new <name>` makes a branch and worktree; edit there; `scripts/lq use <name>` points the live site at it; `scripts/lq use lquid-mvp` points it back. Merge with `scripts/lq merge <name>`. Rules: [docs/GIT.md](docs/GIT.md).

## Stack

- `client/`: Vue 3 + TypeScript + Vite, Tailwind 3, Pinia, vue-router, Three.js (the 3D floor), lightweight-charts. Tests: Vitest. `npm run build` = vue-tsc + vite build.
- `server/`: NestJS 11 + TypeScript + Mongoose (MongoDB) + Redis client, Socket.IO. Global prefix `/api`; LQUID routes are under `/api/lquid`. Tests: Vitest. Built with `tsc` into `dist/`.
- Data: Yahoo daily bars (Alpaca paper keys optional), Google News with backoff, SEC EDGAR for the news layer.
- Scheduler runs inside the API process (10-minute tick: hourly and 4h passes, nightly job after 5 PM ET). Jobs go through a persisted queue in MongoDB so a restart mid-job recovers and re-runs safely ([docs/JOBS.md](docs/JOBS.md)). `pm2 watch` restarts the API when `server/dist` changes (after `lq` swaps it in). `lq` still refuses a restart while a trading job is actively running (queue `running` count > 0); the old clock-window guard is off.
- No root `package.json`: run npm inside `client/` or `server/`.

## Where Things Are

- Strategies and sizing: `server/src/lquid/core/` (`strategies.ts`, `portfolio.ts`, `range.ts`, `counterpart.ts`), services in `server/src/lquid/`.
- Floor and pages: `client/src/lib/floor/` (scene, desks, ticker, towers), `client/src/views/LiveView.vue` (the dashboard at `/`), `client/src/components/live/`.
- Health: `GET /api/lquid/health` (public). Everything else under `/api/lquid` needs a login (401 without one is correct).

## Detail Docs

- Git, branches, commit and push steps, rollback labels and tags → [docs/GIT.md](docs/GIT.md)
- Run, restart, build, rsync, backups, health checks, rollback → [docs/DEPLOY.md](docs/DEPLOY.md)
- Persisted job queue (hourly, nightly, open-fill; how to add a type; restart safety) → [docs/JOBS.md](docs/JOBS.md)
- Market journal (daily barometer: indices, VIX, rates, dollar, sectors, AI names, crypto, Fear & Greed, plus a watch-only Bitcoin halving-cycle tracker; record only, LQUID does not trade crypto) → `/journal` page, `server/src/lquid/journal/`, narratives in [docs/market-journal/](docs/market-journal/README.md)
- Crypto view (Stocks / Crypto switch, manual holdings, watch only; no crypto strategies, accounts or orders) → [docs/CRYPTO-VIEW.md](docs/CRYPTO-VIEW.md), `/crypto` page, `server/src/lquid/crypto/`
- Skeptic pre-trade check (default SHADOW since Dec 6: logs, changes nothing; On is forward-only; reason, goal, exit and review point; switch under Strategies → Whole portfolio → Skeptic or `LQUID_SKEPTIC=off|shadow`) → [docs/SKEPTIC.md](docs/SKEPTIC.md), `server/src/lquid/core/skeptic.ts`, `skeptic.service.ts`
- Strategy and sector weights (strategy_weighting@1.0.0: size multiplier from closed forward paper trades, 0.5x-1.5x per strategy after 20+ trades, 0.75x-1.25x per strategy and sector after 10+; caps unchanged; since 1.1.0 also an entry-selection tilt: weak strategy x sector or stock cells need a stronger setup score, strong ones rank higher, never gated for wolfe_wave / session_model; weekly recompute Fri 7 PM ET; switch POST /api/lquid/weights/mode, part=selection for the tilt alone) -> [docs/strategy-weighting.md](docs/strategy-weighting.md), `server/src/lquid/core/weighting.ts`, `weighting.service.ts`
- Strategy lifecycle (tiers active / bench / retired in a registry with an audit log; bench = background paper ledger outside the portfolio caps, hidden from the floor; demotion, promotion and retirement on forward results only, with minimum trades and shrinkage; consistent losers flagged as possible shorts, nothing built; the Friday 8 PM ET review writes docs/strategy-reviews/<date>-lifecycle.md; switch POST /api/lquid/lifecycle/mode) -> [docs/strategy-lifecycle.md](docs/strategy-lifecycle.md), scouting criteria and candidate queue -> [docs/strategy-scouting.md](docs/strategy-scouting.md), `server/src/lquid/core/lifecycle.ts`, `tiers.service.ts`, `bench.service.ts`, `lifecycle.service.ts`
- Strategy variants (learn from flagged buys: take now / wait for a signal / skeptic size, rolled up under the parent strategy; read-only; Strategies → Whole portfolio → Variants) → [docs/STRATEGY-VARIANTS.md](docs/STRATEGY-VARIANTS.md), `server/src/lquid/core/variants.ts`, `variants.service.ts`
- Pattern scan (research only, run by hand at the strategy review, never trades): `nice -n 19 python3 -I research/patterns/fetch.py` (about 250 Yahoo calls, outside market hours), then `nice -n 19 python3 -I research/patterns/scan.py`, review the **Patterns** page (`/patterns`), write `docs/pattern-scans/<date>.md`. Fixed, versioned rules; never computes outcomes; thresholds change only with a written reason → [docs/PATTERN-SCAN.md](docs/PATTERN-SCAN.md), `research/patterns/`, `server/src/lquid/patterns.controller.ts`
- Colors, type, the floor and 3D choices, key components → [docs/DESIGN.md](docs/DESIGN.md)
- Strategy and trading docs:
  - Goal and plan → [docs/BUSINESS-GOAL.md](docs/BUSINESS-GOAL.md), [docs/LQUID-MVP-PLAN.md](docs/LQUID-MVP-PLAN.md)
  - One shared portfolio and caps → [docs/PORTFOLIO-ALLOC.md](docs/PORTFOLIO-ALLOC.md)
  - Strategies → [docs/RANGE-REVERSION-SPEC.md](docs/RANGE-REVERSION-SPEC.md), [docs/CIPHER-V1.1-PROPOSAL.md](docs/CIPHER-V1.1-PROPOSAL.md), [docs/LQUID-TIMEFRAME-LADDER.md](docs/LQUID-TIMEFRAME-LADDER.md), [docs/ANCHOR-TRIGGER-SPEC.md](docs/ANCHOR-TRIGGER-SPEC.md), [docs/LAB-MOMENTUM-FIRST-PULLBACK.md](docs/LAB-MOMENTUM-FIRST-PULLBACK.md), [docs/WOLFE-WAVE.md](docs/WOLFE-WAVE.md) (daily sleeve, added Dec 9), [docs/SESSION-MODEL.md](docs/SESSION-MODEL.md) (15-minute ES/NQ sleeve, added Dec 9, `LQUID_SESSION=off` switch), [docs/EXIT-REVIEW.md](docs/EXIT-REVIEW.md) (guessed exits reviewed from forward trades only, new versions), [docs/VOLUME-REVIEW.md](docs/VOLUME-REVIEW.md) (HIGH PRIORITY team review: entries, stops, exits and possible shorts against volume by price; review only)
  - Phase model (display only) → [docs/LQUID-PHASE-MODEL-SPEC.md](docs/LQUID-PHASE-MODEL-SPEC.md)
  - Universe → [docs/UNIVERSE.md](docs/UNIVERSE.md); opportunity audit → [docs/OPPORTUNITY-AUDIT.md](docs/OPPORTUNITY-AUDIT.md)
  - News → [docs/LQUID-NEWS-SENTIMENT.md](docs/LQUID-NEWS-SENTIMENT.md); open-price fill → [docs/openfill/open-fill-spec.md](docs/openfill/open-fill-spec.md); mark refresh → [docs/markrefresh/](docs/markrefresh/)
  - UX features → [docs/LQUID-UX-FEATURES.md](docs/LQUID-UX-FEATURES.md)
  - Running log of what changed and what the paper accounts did → [docs/LQUID-DAILY-LOG.md](docs/LQUID-DAILY-LOG.md)

## Working Style

- **Worklog:** [docs/WORKLOG.md](docs/WORKLOG.md) is the shared short record for Jeremy, Grok and Claude: Now, Next, Waiting on Jeremy, and a dated log (newest first). Update it after every piece of work: one line per item.
- Keep responses short. Bullets over paragraphs.
- Small, targeted changes: read the file, edit, deploy. No broad exploration for a one-file fix.
- **Related features too:** when a change is asked for, look for features of the same kind across the app and update them when it fits (one table → check the other tables; a gesture on one list → the other lists). Say which ones changed and which were left alone.
- After every live change, say what changed, the time in Central Time (the server clock is UTC; CT is UTC-6), and what you checked (build, health, headless look, console errors).
- For anything user-facing, read [docs/DESIGN.md](docs/DESIGN.md) first. Match the existing look.
- Commit only files you changed, with a clear message. Do not commit `dist/`, `node_modules`, logs or anything from `~/lquid-backups`.
- Add to [docs/LQUID-DAILY-LOG.md](docs/LQUID-DAILY-LOG.md) only when asked or when a trading-relevant fact changes.
- Long-running tasks (renders, builds, big tests): say when one starts, with a rough time estimate when you can give one, then post short updates at milestones (about halfway, nearly done, final review). Keep them to one line.
- Ask the user only when there is no clear path, a business or trading decision is needed, or a root or env step is required.
- Standing approval: make display, UI, floor and tooling changes as you see fit, and commit and push them (normal push) without asking first. Then report what changed. The Hard Rules still apply: trading logic, the paper accounts, root and env changes stay with the owner.
- Questions: first answer them yourself from the code, docs and data available. Do not guess and do not invent anything. If it is truly a question for the user, ask it in a simple form; the user will ask for more detail if needed.
- One question at a time: ask the most important one first and say how many others are waiting.
- Reviews and findings: one item at a time. Name the areas in one line (for example "issues in the ticker, the desks and the header"), then give only the highest item and wait for direction. Later items often change after that discussion, so do not list them all.
- Screenshots: judge from the conversation whether the user is at a screen watching the app. If they are, send none unless they ask for a preview, mock-up or example; then send the fewest that answer it. If they say they are away (not at the desk, on a phone or tablet, remote), send screenshots when they help, still few.

<!-- helix:start · managed by Helix: this block is replaced when Helix updates its instructions -->
## Helix
This project is planned and tracked in Helix, EXDAP's project workspace. The board (tickets and units of work) is in `.helix/`; how it works and the rules for changing it are in `.helix/HELIX.md`:

@.helix/HELIX.md
<!-- helix:end -->
