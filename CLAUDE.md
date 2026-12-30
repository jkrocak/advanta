# LQUID (repo: advanta)

LQUID (styled `lquid`, site https://lquid.ai) is a paper-trading app: a locked set of rule-based strategies run forward, on paper only, as sleeves of one shared $10,000 portfolio over a 250-stock universe. The app shows them on a live "trading floor" (the v10 room with the Trade Rail, the main page) plus two sections: **Strategies** (every strategy with how it works, its trades and its money; Trades and Sleeves live here) and **Market** (Stocks, each stock, Patterns, Journal). Goal: find a real edge and magnify it ([docs/BUSINESS-GOAL.md](docs/BUSINESS-GOAL.md)). Nothing here is live trading and nothing is advice.

LQUID is its own product. It shares a dev server with other apps but no code, branches, keys, databases or pm2 apps. Never read, edit or restart anything outside this repo, `/srv/lquid`, the `advanta-api` pm2 app, `/home/dev/lquid-*` (backups, `lquid-active`), the Helix checkout `/home/dev/.helix/repos/lquid` and its build folders `/home/dev/.helix/repos/lquid.builds/`. The old checkout `~/projects/advanta` and `~/projects/lquid-worktrees` are no longer edited; the old checkout stays because it holds `server/.env`.

Product naming: **Advanta** is the repo and project name; **LQUID** is the product.

## Hard Rules

1. **Never read `server/.env*`, and never print a secret, key or token** (not in chat, logs, commits, docs or Jira). Do not open `.env` files, `~/.ssh`, `~/.pm2/dump.pm2` or any credential file. The variable names are listed in [docs/DEPLOY.md](docs/DEPLOY.md). If you need a value changed, ask the owner.
2. **The owner makes root and env changes:** Caddy, systemd, users, packages, `server/.env`, firewall, DNS. If a task needs one, write the exact steps for the owner and stop.
3. **No trading-logic change without a stated reason, goal and exit.** Strategy rules, sizing, caps, entries, exits, universe, news veto and scoring only change when the owner decides it and the change names why, what it should achieve and how we stop or undo it. Display-only work is fine. A ticket that changes trading logic states its reason, goal and exit in the ticket before work starts (while a ticket holds the site, its server code runs against the real paper accounts). Specs: [docs/LQUID-MVP-PLAN.md](docs/LQUID-MVP-PLAN.md) and the strategy docs below.
4. **Nothing random goes into trading.** Entries, exits, sizing and ranking are deterministic and pre-registered. The random control accounts (`random_1h`, `random_4h`) were retired on Dec 4, 2026 (archived, not deleted). The `counterpart` field on real range_reversion trades is measurement only: a seeded comparison stock stored on the real position record. It has no account, no orders and never feeds a decision.
5. **Keep the paper accounts and their history intact.** Never reset, delete, rewrite, backfill or re-run them. Frozen positions stay frozen. No scripts under `server/scripts/` that write to the database unless the owner asked for that exact run.
6. **Never force-push or rewrite history.** No `--force`, `--no-verify`, `rebase`, `reset --hard`, `commit --amend` on pushed commits. Rollback is a new commit or a deploy rollback ([docs/GIT.md](docs/GIT.md)).
7. **Builds never deploy.** A build commits on its own ticket branch. It never runs `lq deploy`, `lq client`, `lq api`, `lq use`, `lq merge` or `lq push`, and never restarts the API. Helix puts work on the site, merges it on acceptance and pushes (see "How Work Happens" below).
8. **Do not touch other things on the server:** other pm2 apps, other checkouts, Caddy, ports you did not start. LQUID uses API port 3010 (127.0.0.1) only.

## How The Server Is Laid Out

| What | Where |
|------|-------|
| Main checkout | `/home/dev/.helix/repos/lquid`, branch `lquid-mvp` (Helix's checkout; accepted work is merged here) |
| Ticket branches | `idea/lq-N`, one Helix build folder each: `/home/dev/.helix/repos/lquid.builds/lq-N` |
| Old checkout | `~/projects/advanta` and `~/projects/lquid-worktrees/` (history; not edited; holds `server/.env`, linked into every checkout) |
| Live pointer (like a switch) | `~/lquid-active` -> the checkout that is live (default: main checkout) |
| API | pm2 `advanta-api`, runs `~/lquid-active/server/dist/src/main.js`, port 3010, MongoDB |
| Client (static) | built in `<checkout>/client/dist`, copied to `/srv/lquid/`, served by Caddy at lquid.ai (no site gate since Dec 13; the app sign-in is the login, sign-up closed) |
| Backups and deploy log | `~/lquid-backups/` (`deploys.log` lists every deploy) |

## How Work Happens

Work is tracked as tickets in `.helix/` (the work record, kept by EXDAP's workspace, Helix; read it, don't edit it). One ticket, one branch, one build folder:

1. A ticket that changes trading logic states its reason, goal and exit before work starts (hard rule 3).
2. A build works in `/home/dev/.helix/repos/lquid.builds/lq-N` on branch `idea/lq-N`, does what the acceptance criteria ask and commits on that branch. When to test and when to take pictures follows STANDARDS.md ("Iterating and testing", "Screenshots and video"): not after every small change.
3. Tests: `npx vitest run` in `server/` and `client/` runs the full suites, once, when the work is finished. While iterating, run only the test file for what changed (`npx vitest run <file>`).
4. Pictures, when one is needed: `scripts/lq shot --local` takes headless screenshots of the build folder's own `client/dist` (build it first with `cd client && npx vite build`). Nothing live is read or changed. It signs in with the screenshot test account from `/home/dev/lquid-shot.env` (outside the repo; never open, print or commit it) and shoots the floor and the Strategies sheet; without the file it says so and checks the login page only. `scripts/lq shot-user` recreates the file ([docs/DEPLOY.md](docs/DEPLOY.md), Screenshot login).
5. The site: Helix runs it. `scripts/lq use idea/lq-N` puts a ticket's branch on lquid.ai, `scripts/lq check` confirms health, and the build that holds the site may run `scripts/lq deploy --fast` (the pipeline's refresh). On acceptance Helix merges the branch into `lquid-mvp`, puts `lquid-mvp` back on the site and pushes. `scripts/lq where <branch>` shows which folder `lq use` would put live, without changing anything.
6. Builds never deploy, merge or push themselves (hard rule 7). Helix sets `LQ_MAIN` and `LQ_WORKTREES` so `scripts/lq` finds its folders (`.helix/pipeline.json`).

If the session runs as root, run `lq` as dev in a clean login shell: `runuser -l dev -c 'cd /home/dev/.helix/repos/lquid && scripts/lq status'` (a plain `runuser -u dev` keeps root's VS Code `NODE_OPTIONS` and the build fails).

Manual fallback (only when Helix is not available and the owner asks for it): `scripts/lq new|use|merge|push` and `scripts/lq deploy --fast` still work as before; export `LQ_MAIN=/home/dev/.helix/repos/lquid LQ_WORKTREES=/home/dev/.helix/repos/lquid.builds` first, since `lq` keeps the old checkout as its default. Run `scripts/lq` with no arguments for the full command list. Details: [docs/DEPLOY.md](docs/DEPLOY.md) and [docs/GIT.md](docs/GIT.md).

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
- Order Blocks / Flow view (Market → Flow, `/flow`; read-only watch and learn: no orders, no signals, no writes; GET-only FlowModule, every other method 405; 50 frozen symbols, Yahoo 1m/5m fetched only while the view is open, closed bars only, non-repainting 5m order blocks; `LQUID_FLOW=off` switch) → [docs/FLOW-VIEW.md](docs/FLOW-VIEW.md), `server/src/lquid/flow/`
- Liquidity heatmap (LQ-17, display only: estimated from D/W/M price and volume with the Flow formulas, not Level 2; behind the candles on the main chart, Trade Rail, Potential Buys and In Trades; one on/off switch; its note lives in the chart's help, not on the chart) → [docs/LIQUIDITY-MAP.md](docs/LIQUIDITY-MAP.md), `client/src/lib/liquidity.ts`
- Liquidity check (LQ-18, liquidity_read@1.0.0, SHADOW only: a reading per timeframe (month, week, day; 4h and 1h where the intraday bars exist) and a pass / caution / would-veto verdict on every buy signal, stored on the order's and trade's record-only `context.liquidity` and in the append-only `lq_liquidity_reads`; never blocks or resizes; its own copy of the formulas next to the trading code, never the Flow view; switch off / shadow under Strategies → Whole portfolio → Liquidity check or `LQUID_LIQUIDITY=off`; whether it becomes a veto is LQ-19) → [docs/LIQUIDITY-CHECK.md](docs/LIQUIDITY-CHECK.md), `server/src/lquid/core/liquidity-read.ts`, `liquidity.service.ts`
- News ribbon (LQ-15, display only): news stories only, no price moves, fills or index readouts (the indices stay fixed on the right). Our stocks first (In trade / Watching, bad news flagged Negative), then market-wide news from free feeds (Fed, SEC, White House, FTC, BLS, MarketWatch, three Google News searches on business outlets; Alpaca when its keys are set), collected every 30 to 90 minutes into `lq_market_news` (each feed's state in `lq_market_news_feeds`), price-move stories and personal-finance advice columns left out (`isPriceMove`, `isAdvice`, kept in step on the server and the client), the same story from several outlets once; a down source is noted on the ribbon, never filled in; `GET /api/lquid/news/market`; `LQUID_MARKET_NEWS=off` stops the fetching → `server/src/lquid/core/market-news.ts`, `market-news.service.ts`, `client/src/lib/floor/newsRibbon.ts`
- AI read of the news (LQ-16, display only, never feeds trading): Claude reads the collected news on market days at 8:45, 10:30, 12:30 and 14:30 ET and writes themes whose title is the meaning, not the headline (second-order effects across the whole market: geopolitics, regulation, commodities, big crypto moves; what happened, likely chain, who moves which way with a confidence), each claim checked back to the stories it cites; our stocks first; every read kept in the append-only `lq_news_breakdowns`; "AI read" lines arrive on the ribbon on their own (no button) and open a panel with the reasoning and links; needs `ANTHROPIC_API_KEY`, `LQUID_NEWS_AI=off` stops it → [docs/NEWS-BREAKDOWN.md](docs/NEWS-BREAKDOWN.md), `server/src/lquid/core/news-breakdown.ts`, `news-breakdown.service.ts`, `client/src/components/live/NewsBreakdownPanel.vue`
- Crypto view (Stocks / Crypto switch, manual holdings, watch only; no crypto strategies, accounts or orders) → [docs/CRYPTO-VIEW.md](docs/CRYPTO-VIEW.md), `/crypto` page, `server/src/lquid/crypto/`
- Skeptic pre-trade check (default SHADOW since Dec 6: logs, changes nothing; On is forward-only; reason, goal, exit and review point; switch under Strategies → Whole portfolio → Skeptic or `LQUID_SKEPTIC=off|shadow`) → [docs/SKEPTIC.md](docs/SKEPTIC.md), `server/src/lquid/core/skeptic.ts`, `skeptic.service.ts`
- Strategy and sector weights (strategy_weighting@1.0.0: size multiplier from closed forward paper trades, 0.5x-1.5x per strategy after 20+ trades, 0.75x-1.25x per strategy and sector after 10+; caps unchanged; since 1.1.0 also an entry-selection tilt: weak strategy x sector or stock cells need a stronger setup score, strong ones rank higher, never gated for wolfe_wave / session_model; weekly recompute Fri 7 PM ET; switch POST /api/lquid/weights/mode, part=selection for the tilt alone) -> [docs/strategy-weighting.md](docs/strategy-weighting.md), `server/src/lquid/core/weighting.ts`, `weighting.service.ts`
- Strategy lifecycle (tiers active / bench / retired in a registry with an audit log; bench = background paper ledger outside the portfolio caps, hidden from the floor; demotion, promotion and retirement on forward results only, with minimum trades and shrinkage; consistent losers flagged as possible shorts, nothing built; the Friday 8 PM ET review writes docs/strategy-reviews/<date>-lifecycle.md; switch POST /api/lquid/lifecycle/mode) -> [docs/strategy-lifecycle.md](docs/strategy-lifecycle.md), scouting criteria and candidate queue -> [docs/strategy-scouting.md](docs/strategy-scouting.md), `server/src/lquid/core/lifecycle.ts`, `tiers.service.ts`, `bench.service.ts`, `lifecycle.service.ts`
- Skipped buys (LQ-6: every buy the portfolio skipped since Dec 2, its price 1 / 5 / 10 sessions later and whether its stop would have been hit, by reason and by strategy, against the buys filled on the same days; read-only; Strategies → Whole portfolio → Skipped buys) → [docs/SKIPPED-BUYS.md](docs/SKIPPED-BUYS.md), `server/src/lquid/core/skipped-buys.ts`, `skipped-buys.service.ts`
- Lemon filter (roadmap idea, NOT built, documentation only since Dec 19, 2026): a 3-part pre-trade fact-check (strategy trigger, news catalyst check, company quality metrics) that removes obvious losers; shadow-track accepted and rejected triggers when built → [docs/LEMON-FILTER.md](docs/LEMON-FILTER.md)
- Strategy variants (learn from flagged buys: take now / wait for a signal / skeptic size, rolled up under the parent strategy; read-only; Strategies → Whole portfolio → Variants) → [docs/STRATEGY-VARIANTS.md](docs/STRATEGY-VARIANTS.md), `server/src/lquid/core/variants.ts`, `variants.service.ts`
- Pattern scan (research only, run by hand at the strategy review, never trades): `nice -n 19 python3 -I research/patterns/fetch.py` (about 250 Yahoo calls, outside market hours), then `nice -n 19 python3 -I research/patterns/scan.py`, review the **Patterns** page (`/patterns`), write `docs/pattern-scans/<date>.md`. Fixed, versioned rules; never computes outcomes; thresholds change only with a written reason → [docs/PATTERN-SCAN.md](docs/PATTERN-SCAN.md), `research/patterns/`, `server/src/lquid/patterns.controller.ts`
- Colors, type, the floor and 3D choices, key components → [docs/DESIGN.md](docs/DESIGN.md)
- Strategy and trading docs:
  - Goal and plan → [docs/BUSINESS-GOAL.md](docs/BUSINESS-GOAL.md), [docs/LQUID-MVP-PLAN.md](docs/LQUID-MVP-PLAN.md)
  - One shared portfolio and caps → [docs/PORTFOLIO-ALLOC.md](docs/PORTFOLIO-ALLOC.md)
  - Strategies → [docs/RANGE-REVERSION-SPEC.md](docs/RANGE-REVERSION-SPEC.md), [docs/CIPHER-V1.1-PROPOSAL.md](docs/CIPHER-V1.1-PROPOSAL.md), [docs/LQUID-TIMEFRAME-LADDER.md](docs/LQUID-TIMEFRAME-LADDER.md), [docs/ANCHOR-TRIGGER-SPEC.md](docs/ANCHOR-TRIGGER-SPEC.md), [docs/LAB-MOMENTUM-FIRST-PULLBACK.md](docs/LAB-MOMENTUM-FIRST-PULLBACK.md), [docs/WOLFE-WAVE.md](docs/WOLFE-WAVE.md) (daily sleeve, added Dec 9), [docs/SESSION-MODEL.md](docs/SESSION-MODEL.md) (15-minute ES/NQ sleeve, added Dec 9, `LQUID_SESSION=off` switch), [docs/ALAB-CHANNEL.md](docs/ALAB-CHANNEL.md) (ALAB-only channel ladder, 2.0.0 since Dec 16: a daily layer in the nightly and a 4-hour layer in the intraday job, fractional shares sized by dollars, no stop; pinned in the tier registry, retired by hand), [docs/EXIT-REVIEW.md](docs/EXIT-REVIEW.md) (guessed exits reviewed from forward trades only, new versions), [docs/VOLUME-REVIEW.md](docs/VOLUME-REVIEW.md) (HIGH PRIORITY team review: entries, stops, exits and possible shorts against volume by price; review only)
  - Phase model (display only) → [docs/LQUID-PHASE-MODEL-SPEC.md](docs/LQUID-PHASE-MODEL-SPEC.md)
  - Universe → [docs/UNIVERSE.md](docs/UNIVERSE.md); opportunity audit → [docs/OPPORTUNITY-AUDIT.md](docs/OPPORTUNITY-AUDIT.md)
  - News → [docs/LQUID-NEWS-SENTIMENT.md](docs/LQUID-NEWS-SENTIMENT.md); open-price fill → [docs/openfill/open-fill-spec.md](docs/openfill/open-fill-spec.md); mark refresh → [docs/markrefresh/](docs/markrefresh/)
  - UX features → [docs/LQUID-UX-FEATURES.md](docs/LQUID-UX-FEATURES.md)
  - Running log of what changed and what the paper accounts did → [docs/LQUID-DAILY-LOG.md](docs/LQUID-DAILY-LOG.md)

## Working Style

- **Open work lives on the Helix board.** Builds do not add lines to [docs/WORKLOG.md](docs/WORKLOG.md) or [docs/floor/BACKLOG.md](docs/floor/BACKLOG.md); both keep their history up to Dec 15, 2026. A decision from a chat goes into its ticket.
- Keep responses short. Bullets over paragraphs.
- Small, targeted changes: read the file, edit, test, commit. No broad exploration for a one-file fix.
- **Related features too:** when a change is asked for, look for features of the same kind across the app and update them when it fits (one table → check the other tables; a gesture on one list → the other lists). Say which ones changed and which were left alone.
- At the end of a build, say what changed, the time in Central Time (the server clock is UTC; CT is UTC-6), and what you checked.
- For anything user-facing, read [docs/DESIGN.md](docs/DESIGN.md) first: this project's colours, type and look, on top of the design standards in STANDARDS.md. Match the existing look.
- Commit only files you changed, with a clear message. Do not commit `dist/`, `node_modules`, logs or anything from `~/lquid-backups`.
- Add to [docs/LQUID-DAILY-LOG.md](docs/LQUID-DAILY-LOG.md) only when asked or when a trading-relevant fact changes.
- Long-running tasks (renders, builds, big tests): say when one starts, with a rough time estimate when you can give one, then post short updates at milestones (about halfway, nearly done, final review). Keep them to one line.
- Ask the user only when there is no clear path, a business or trading decision is needed, or a root or env step is required.
- Scope: a build does what its ticket's acceptance criteria ask. Anything more becomes a new ticket. Builds commit on their own branch; Helix merges and pushes after a person accepts the ticket. The Hard Rules still apply: trading logic, the paper accounts, root and env changes stay with the owner.
- Questions: first answer them yourself from the code, docs and data available. Do not guess and do not invent anything. If it is truly a question for the user, ask it in a simple form; the user will ask for more detail if needed.
- One question at a time: ask the most important one first and say how many others are waiting.
- Reviews and findings: one item at a time. Name the areas in one line (for example "issues in the ticker, the desks and the header"), then give only the highest item and wait for direction. Later items often change after that discussion, so do not list them all.
- Screenshots: judge from the conversation whether the user is at a screen watching the app. If they are, send none unless they ask for a preview, mock-up or example; then send the fewest that answer it. If they say they are away (not at the desk, on a phone or tablet, remote), send screenshots when they help, still few.

<!-- exdap:start · maintained by EXDAP: this block is replaced when the standards are updated -->
## Standards
Review `STANDARDS.md` (EXDAP's standards, maintained by Exchange Data Applications, LLC; don't modify it). It is the baseline for all work here: where this file says something different for this project, this file wins, except for the items it marks Required. Project-specific standards go in this file, not in STANDARDS.md.

@STANDARDS.md

The `.helix/` folder is this project's work record (tasks and their history), kept by EXDAP's workspace: read it, don't edit it.
<!-- exdap:end -->
