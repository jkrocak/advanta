# Order Blocks / Flow view (flow_view@1.0.0): read-only, watch and learn

Market → **Flow** (`/flow`, also `?panel=market&mt=flow` on the floor). Built Dec 21, 2026 from the locked team spec
(`/home/dev/incoming/lquid-order-blocks-flow-spec-v1.md`, v1 LOCKED with the Section 6 Round 2 guards), approved by
Jeremy. Built on branch `flow-view`, merged into `lquid-mvp` and live; the branch and its build folder were removed
Dec 29, 2026 (LQ-20).

**What it is not:** no orders, no alerts or sounds, no strategy signals, no writes. Nothing in trading reads it. The score is
descriptive ("Descriptive score · not a signal"). It is not a trading-logic change (CLAUDE.md hard rule 3 does not apply),
and it touches no strategy, cap, universe, job or paper account.

## Isolation (Section 1)

- Own Nest module `server/src/lquid/flow/` (FlowModule, registered in `app.module.ts` only; LquidModule is untouched).
- **GET only**, sign-in required: `GET /api/lquid/flow/overview`, `GET /api/lquid/flow/stock/:symbol` (untracked: 404).
  Every other method on any `/api/lquid/flow` path answers **405** with `Allow: GET` (even without a sign-in).
- No models registered, no `lq_jobs` types, no scheduler or timers, no imports from the paper engine, strategies, jobs or
  order code. **Reads only:** `lq_daily_bars` (aggregate `$match`/`$project`: split-adjusted prior closes and the 20-day
  dollar volume for the list) and `lq_companies` (find: sector). Enforced by `flow.isolation.spec.ts`.
- **Off switch:** `LQUID_FLOW=off` in `server/.env` (owner), then restart the API: no fetches; the page says it is off.

## Data and refresh

- **Feed:** Yahoo chart API, `range=5d&interval=1m` (guard 1), regular session only. Prior split-adjusted closes from
  `lq_daily_bars`; symbols not stored there (the 11 sector ETFs, often SPY / QQQ) fall back to the prior session's last
  1m close, labelled "last 1m bar (approx.)".
- **Lazy, single feed, shared cache:** a refresh pass runs only when someone has the view open (a GET arrives) and the
  shown session has a newer closed 5m bar than the cache, plus one freeze pass after the close; then it is frozen. 50
  symbols in series, 0.4 s apart. Measured Dec 21, 10:25 ET: **52 s per pass**, median 0.53 s per request, 0 rate limits.
  The cache lives in the API process memory (a restart starts empty; the first open loads in about a minute).
- **429:** the pass stops at once, nothing partial is published, the last good board stays and shows
  `Stale · as of HH:MM ET` (amber); back-off 2, 4, 8, then 15 minutes. Also Stale when the board is more than two 5m bars
  behind during the session.
- **Closed bars only:** a 1m bar counts once `bar start + 60 s <= cut`; 5m bars are 09:30-aligned and exist only once
  closed. The cut is the end of the last closed 5m bar, taken **30 s after** it ends (Yahoo's last minute settles); the
  post-close freeze waits the same 30 s. 13:00 ET closes on NYSE early-close days (`market-time.ts`).

## Tracked list: exactly 50, frozen (guard 2)

11 SPDR sector ETFs + SPY + QQQ, plus 37 `universe_v1` stocks: the top 3 per sector by **20-day average dollar volume**
(close x volume) over the 20 sessions ending **2026-12-18** (`FLOW_UNIVERSE_ASOF`), then the 4 best 4th-placed names
(ties by symbol). Sector = `lq_companies.sector` (Nasdaq names, mapped one-to-one to the 11 SPDR ETFs); names with no
sector or fewer than 15 bars in the window are left out. The anchor date never moves, so the list is the same on every
run; the page shows the size and the anchor. A new list means a new anchor date (and a note here).

## Formulas (Section 2, as built)

All on RTH closed bars only (extended-hours bars never reach VWAP, POC, value area, pressure or OBs).

1. **Session move:** primary `(price - rthOpen) / rthOpen` since 09:30; gap `(rthOpen - prevClose) / prevClose` beside it;
   toggle "Since prior close" `(price - prevClose) / prevClose`. Price = close of the last closed 5m bar. Breadth flat
   band ±0.10 %; always printed as "x up · y flat · z down (of 50 tracked)" (+ "· n no data" when any).
2. **Check 1, VWAP:** Σ(TP x V) / Σ V, TP = (H + L + C) / 3, 1m bars from 09:30. Bullish > +0.05 %, bearish < -0.05 %.
3. **Check 2, POC + 70 % value area:** 28 equal rows over the session low-high; each 1m bar's volume spread evenly over the
   rows its range touches. POC = busiest row (tie: midpoint closer to VWAP, then the upper row). Value area grows one row
   at a time, busier of the next row above / below (tie: closer to the POC, then upper). Bullish above the POC row,
   bearish below it, neutral inside it; above / in / below value is shown as context.
4. **Check 3, volume pressure (est. from 1m bars — not bid/ask tape):** close > open buy, close < open sell; a doji uses the
   prior 1m close, else the prior sign. Est. Buy Share % (≥ 55 % bullish, ≤ 45 % bearish) and Est. Net Delta Σ sign x V
   shown together as one check.
5. **Order blocks (closed 5m bars, prior session + today):** bullish OB = the last bearish candle k before a leg of ≤ 3
   non-bearish closed bars whose furthest close is ≥ 2.0 x k's full range (H - L) above k's close, confirmed on the bar
   that closes above the most recent confirmed swing high (2 bars each side, strict). Zone = k's full wick. `confirmedAt`
   = that bar's close time (shown "Confirmed HH:MM ET"). Bearish mirrors it. One-way states on each later closed bar:
   **Untested → Held** (range enters the zone, close not past the far edge) **→ Broken** (close strictly past the far
   edge; a wick alone never breaks; a gap through breaks). Up to 3 nearest active zones per side; broken zones only
   with "Show broken zones". Distance %: bullish (price - zoneHigh) / price x 100, bearish (zoneLow - price) / price x 100,
   0 inside.
6. **Score (0-100, "Descriptive score · not a signal"):** 25 per check aligned with the side (max 75) + 15 if an untested or
   held OB exists on that side + up to 10, linear from 10 at 0 % to 0 at 1.5 % distance to the nearest one. Each stock
   gets a bullish and a bearish score; it is listed only on its strictly dominant side (guard 6); ranking by score, then
   |RTH move|, then symbol. Primary badge "X/3 checks"; the score is muted `85/100`; the drawer shows every term.

### Section 6 guards

1. `range=5d`: prior-session OBs and early swings work right after 09:30 (swings and OB states run across the two
   sessions). 2. Frozen 50 (above). 3. H = L and doji candles never become OBs (a zero range never passes 2.0x).
4. Untested → Broken in one step when the first touching bar closes past the far edge; Held is not counted.
5. Flat session (high = low): one profile row, POC = VAH = VAL. Σ V = 0: VWAP, Buy Share, Net Delta and the profile are
   null ("No volume", 0 points), never NaN. Opening 09:30 doji: its volume splits 50/50 (sign 0). 6. Mutual exclusion
   (above). 7. Two-row header (row 1: read-only pill, source / as of, the move toggle, "? How to read this"; row 2:
   breadth bar + "OB Held / Broken"; the session banner only when not live); muted tabular `85/100` with the tooltip;
   "Confirmed HH:MM ET" in the drawer; the guide carries the off-exchange / auction note and the midday-VWAP-chop note.
8. Separate branch / worktree; no live deploy without Jeremy's sign-off.

### Interpretations (where the spec left a choice)

- **Check 2 bands:** neutral = inside the POC row (not a fixed %), the natural band for a 28-row profile.
- **OB leg:** measured on closes from the OB candle's close (closed-bar, non-repainting); the leg's bars and the confirming
  bar are not opposite-coloured; the OB candle and the confirming bar are in the same session (no legs across the
  overnight gap). Swing highs / lows are strict (higher than both neighbours on each side).
- **Held / Broken counter:** today's transitions across all 50 symbols: first tests that held, and breaks (a zone that
  held and later broke counts once in each). A direct break counts only as Broken (guard 4).
- **Cards are stocks only** (the 37); the ETFs drive the sector bars (bar = the ETF's move; "x of y up" and the median
  sparkline come from its tracked stocks). Clicking a sector shows its stocks as small multiples on one % axis and the
  cards for that sector only.
- **Halted:** no 1m print for 10+ minutes in the session → "Halted · last trade HH:MM ET"; its chart simply stops (no
  synthetic flat line) and it never appears on the cards. A symbol whose fetch failed shows "No data · feed error".
- **Stale** also when a pass is still running and the board is more than two 5m bars old.

## Acceptance (Section 5) status, Dec 21, 2026

1. Fixture tests: `flow.core.spec.ts` (35). 2. Replay: `flow.replay.spec.ts` (6, 8 seeds bar by bar, a minute-by-minute
replay through the session clock, forming bars, wicks). 3. RTH-only: `flow.rth.spec.ts` (3, incl. the Dec 24 early close).
4. UI states: `flow.service.spec.ts` (14, at the API) and a headless browser run over mocked data built by the real server
code (pre-market, waiting, live, stale, halted, < 3 cards, closed, after hours, loading, off; 1280 / 1024 / 390 px; no
sideways scroll; 0 console errors). Client helpers: `client/src/lib/flow.spec.ts`.
5. `flow.isolation.spec.ts` (12, incl. 405 on POST / PUT / PATCH / DELETE over every path); the branch diff touches no
trading or benchmark path. **Open:** the full-day RTH soak (no 429 spike, no delayed paper jobs) needs the API running it,
so it waits for the sign-off; one real 50-symbol pass ran clean (above).

## Files

`server/src/lquid/flow/` (flow.core.ts formulas, flow.snapshot.ts board and detail, flow.universe.ts list, flow.io.ts
read-only DB and Yahoo feed, flow.service.ts refresh and cache, flow.controller.ts, flow.module.ts, specs);
`client/src/views/FlowView.vue`, `client/src/components/flow/` (FlowMini, FlowDetailChart), `client/src/lib/flow.ts`;
Market tab in `MarketPanel.vue`, `MarketTabs.vue`, `AppShell.vue`, `floorPanels.ts`, route `/flow`, guide `flow` in
`pageGuides.ts`.
