# strategy_lifecycle@1.0.0: tiers, bench, promotion, demotion

> **Requested 2026-12-09 (Jeremy, t2922u):** the weekly review should look at the strategies, and look for new ones. A strategy that rarely produces or is not doing well moves to the back burner and stays on paper, not displayed. New ideas run quietly as a second level and are promoted if they outcompete something. A strategy that stays poor after adjustments is treated as random. A consistent loser is a possible short, noted only. Paper only. Forward paper results only: no backtest sets or tunes anything.

Code: `server/src/lquid/core/lifecycle.ts` (pure; `LIFECYCLE_V1` is the only place the numbers live), `core/bench.ts` (bench trade mechanics), `tiers.service.ts` (registry and audit log), `bench.service.ts` (bench ledger runner), `lifecycle.service.ts` + `lifecycle.controller.ts` (weekly review, API). Tests: `core/lifecycle.spec.ts`, `core/bench.spec.ts`, `core/candidates.spec.ts`, `tiers.spec.ts`, `bench.service.spec.ts`, `lifecycle.service.spec.ts`.

## Reason, goal, exit (CLAUDE.md hard rule 3)
- **Reason:** nobody reviewed strategies as a set, there was no place for a new idea to prove itself, and a weak or idle strategy kept a desk.
- **Goal:** move strategies between tiers on forward paper results only, with clear minimums and shrinkage, so nothing moves on thin data (about 5 closed trades today: nothing moves).
- **Exit / undo:** `POST /api/lquid/lifecycle/mode {"mode":"off"}` (stored in `lq_settings` `_id: lifecycle`) or `LIFECYCLE_V1.enabled = false`: the weekly review then only proposes and moves nothing. Any tier can be set back by hand (`POST /api/lquid/lifecycle/tier`, audit-logged). Tiers are display and signal-generation only: no stop, size, cap or exit rule of any strategy changes.

## Tiers
| Tier | Signals | Where its trades live | Shown on the floor, desks, walls |
|---|---|---|---|
| **active** | yes | the shared paper portfolio (all caps apply) | yes |
| **bench** | yes | the **bench ledger**: `lq_bench_trades`, its own virtual $10,000 book per trade | no |
| **retired** | no | history kept (portfolio positions, bench trades, the tier log) | no |

A tier belongs to a strategy **family** (versions share it: `cipher_confluence` and `cipher_confluence_v1_1` are one). The registry covers the 8 desk families and the scouted candidates. The 1h / 4h range sleeves and the session model are **pinned active** (not tier-managed): they are intraday sleeves with their own loops and no desk decision to make. `alab_channel` (Dec 16, [ALAB-CHANNEL.md](ALAB-CHANNEL.md)) is in the registry but **pinned**: the weekly review reports it and never moves it, it takes no desk slot, it cannot go to the bench, and it is retired by hand (`POST /lifecycle/tier`) when its own exit is met.

- **Where tiers are stored:** `lq_strategy_tiers` (one row per family: tier, since, last change, reason, who) and the **append-only** audit log `lq_strategy_tier_log` (every placement and change: from, to, kind, reason, who, evidence). A family with no row is placed on first load from code defaults: the original strategies active since their first forward session, the candidates on the bench since 2026-12-09.
- **What respects a tier:** active families only generate portfolio signals (`PaperService`) and potential buys (`ProvisionalService`). The floor reads `pf.sleeves`, which now lists a sleeve only if its family is active **or it still has open positions or pending orders to finish**, so a stepped-back strategy keeps its desk until its last trade closes, then the desk goes dark. Open positions of a benched strategy exit by their own rules (nothing is closed early). A promoted candidate gets a desk automatically (new ID mapped in `client/src/lib/floor/strategyCode.ts`).
- **The Stocks screener** (`AnalysisService.scan`, the per-stock checklist) still evaluates the original rule sets for every stock: it is a reading tool, not a trade list, and is unchanged.

## How bench trades are kept separate (and why)
The bench is **a separate ledger, not a tag on the portfolio**. A bench trade never touches the portfolio account, its cash, ledger rows, caps or the floor, so it cannot use up the 5% per trade, 20% per sleeve, 80% invested, 4% open-risk or 15% single-stock caps that active strategies share.

- **Same code path as an active sleeve:** `signalAt` (entries), `decideDailyFill` (next-open fill, buy zone, managed stop plan), `stepPosition` / `stepManaged` (stops, targets, signal and time exits), the same 5 bp cost per side. Signals decided on a close fill at the next open.
- **Sizing:** each trade is sized alone on a virtual $10,000: risk 0.5% of it to the stop, at most 5% of it in one stock. No other trade limits it. Because **R** (profit in units of the initial risk) does not depend on size, bench trades and portfolio trades are comparable on R, and R is what every decision uses.
- **Differences from an active sleeve (deliberate, documented):** no news veto, no skeptic check, no entry-selection tilt, no strategy weight, no cap skips. So a bench strategy trades every signal it gets. Promotion needs a clear margin partly for this reason.
- **When it runs:** after the nightly paper pass (`SchedulerService`, `summary.bench`), one session at a time, each session all-or-nothing (`atomic`), a cursor in `lq_bench_state` so a restart or re-run never repeats a session. A bench failure never fails the nightly job. Forward only: a family joining the bench counts signals from its join date (candidates from the 2026-12-09 close), never retroactively.
- **Stepping back from active:** its portfolio positions keep their own exits; the bench engine takes over signal generation from the next session. **Promotion:** bench trades still open finish in the bench ledger (no double counting); the portfolio starts generating signals at the next close.

## Rules (all in `LIFECYCLE_V1`)
**Measure.** For a family, the closed forward trades' R (each clipped to [-2, +3]); `shrunk R = sum(R) / (n + 15)`. A thin record sits near zero: 5 trades at -1R is -0.25, 30 at -0.5R is -0.33, 60 at -0.5R is -0.40. "In tier" = trades that exited since the family entered its tier (bench: bench-ledger trades only). "All" = both ledgers.

| Decision | Rule | Notes |
|---|---|---|
| **Demote: rarely produces** (active to bench) | at least 8 weeks in the tier and fewer than 3 entries in that time | strict patterns (wolfe_wave) are slow by design; if one is benched for this reason it keeps its exact rules on the bench |
| **Demote: poor** (active to bench) | at least 30 closed trades in the tier and shrunk R at or below -0.10 | same 30-trade floor the exit review and phase model use |
| **Retire** (bench to retired) | on the bench 8+ weeks, 60+ forward trades in all, an **adjusted version** has been tried (2+ versions of the family), the newest version has 30+ trades, and both the family and the newest version have shrunk R below +0.05 | treated as random: no demonstrable edge after adjusting. Never retired before an adjustment has been tried (a weak one just stays on the bench). Adjustments ship as new strategy versions only (EXIT-REVIEW.md) |
| **Retire: too rare** (bench to retired) | 12+ weeks on the bench and fewer than 3 entries | nothing to learn from |
| **Promote** (bench to active) | 4+ weeks on the bench, 30+ closed bench trades, shrunk R at or above +0.10, not flagged as a consistent loser | into a **free desk** (12 desks) if there is one |
| **Promote by swap** | no free desk: the candidate's shrunk R beats the weakest active strategy's by at least 0.10, and that strategy has 20+ closed trades | the weakest moves to the bench in the same step |
| **Short flag** (report only) | 30+ closed trades, shrunk R at or below -0.15, win rate at or below 40%, at least 60% of the 10-trade blocks losing (3+ blocks), and the 90% upper bound of the mean R below zero | **No short is built, sized or placed.** The flag is a note in the weekly report for Jeremy to consider later |
| **Guards** | at most 2 demotions and 2 promotions per review; never fewer than 4 active; no change within 4 weeks of the family's last change (manual changes count) | stops whiplash |

With about 5 closed trades and a portfolio that is a week old, every threshold is out of reach: **nothing moves**. The first weeks the review only reports. The earliest a "rarely produces" demotion can happen is the week of 2027-01-27 (8 weeks after 2026-12-02); the earliest a performance move is when a family reaches 30 closed trades.

## Weekly review
- **When:** automatically every Friday from **8 PM ET** (7 PM CT), after the nightly job and the 7 PM ET weights recompute; queue job `lifecycle_review` (dedupe per week; a weekend catch-up if the API was down). Also on request.
- **What it does:** reads closed forward trades (portfolio since 2026-12-02 plus the bench ledger), decides moves (`reviewLifecycle`), applies them with an audit entry each (unless auto-apply is off), writes **`docs/strategy-reviews/<date>-lifecycle.md`** and stores the same report (rows, moves, notes) in `lq_lifecycle_reports` (append-only).
- **The report:** what moved tiers and why; why nothing else moved; every strategy's tier and stats; bench leaders; scouting additions since the last report and the next queued idea; short flags.
- **Read-only preview** (what Friday would do right now, writes nothing): `cd ~/projects/advanta/server && npx ts-node --transpile-only scripts/lifecycle-report.ts` (add `--json` for JSON).

## API (all under `/api/lquid/lifecycle`, signed-in users)
| | |
|---|---|
| `GET /` | tiers, bench stats and the switch (the Trades page line reads it) |
| `GET /preview` | the review as it would run now, with its markdown (no writes) |
| `POST /review` | the Friday review now: decide, apply, write the file, store the report |
| `GET /report` | the latest stored report |
| `GET /history?limit=` | the tier audit log, newest first |
| `GET /bench?limit=` | recent bench trades |
| `POST /tier {family, tier, reason}` | set a tier by hand (reason required, audit-logged) |
| `POST /mode {mode: "on"\|"off"}` | auto-apply switch (off = proposals only) |

## Display
- **Trades page:** one muted line under the strategy weights line: `Bench (paper, off the floor): IBSR ... · TRTL ... · RSHI ... · a desk needs 30+ trades`, with each strategy's closed, open, average R and win rate in the tooltip. Nothing else on the page changes.
- **Floor:** unchanged apart from respecting tiers (see above).

## Not built (deliberately)
- No shorts: no short signals, orders, sizing or accounts. Only the flag.
- No auto-adjustment of any rule: a poor strategy waits for a new *version* (reviewed by hand or by the exit review) before it can be retired.
- No bench for the intraday sleeves or the session model.
- No intraday-bar candidates yet (see `strategy-scouting.md`).
