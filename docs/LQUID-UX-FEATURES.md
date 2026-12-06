# LQUID UX audit and feature plan (t2303u)

Jeremy: "The stock view, dashboard and similar pages need filtering, sorting, and all the things any typical application would have."
Date: 2026-12-02. Scope: every page that exists today. Rule: **only what the data supports** — no invented fields, no new data sources except where noted.

## 1. Audit of the current app (before this change)

| Page | What it has | Gaps vs. a typical trading / screener app |
|---|---|---|
| **Overview** | headline cards, 4-row side-by-side table, pending-signals table, data/jobs box, ALAB read | pending signals can't be filtered/sorted; no equity curve; vetoed signals not visible; nothing links a signal to its strategy filter; counts hard to scan on a phone |
| **Stocks** (250 rows) | one fixed order (signals first, then most oversold), a ticker filter and a "signals only" box, clickable rows | **no column sorting**; no company name, sector, size or liquidity columns although the data exists; no filter by strategy, news state, trend, size or held; no pagination (250 rows in one page); no column chooser, presets, favourites, export or shareable URL; no header tooltips explaining metrics; the table is wide with no mobile treatment |
| **Stock detail** | price chart, cipher charts, one rule checklist per registered strategy, news card, phase read | no prev/next stock navigation, no "back to my filtered list", no favourite toggle, no links to the strategy page for each rule set |
| **Paper trading** | per-strategy account picker, summary cards, tables for open / pending / closed / orders / ledger | no equity curve (data is stored: `lq_equity`), tables unsortable and unfiltered, orders log capped at 30 and closed trades at 100, no status/date/exit-reason/symbol filters, no CSV export, no pagination on the ledger |
| **Strategies** | comparison table, locked rules, sources, risk rails | static by design; comparison table not sortable (4 rows — fine) |
| **Settings** | none exists | no per-user preferences (see "later") |
| **Everywhere** | dark theme, loading text | inconsistent empty/error states, no keyboard shortcuts, no skeletons, header nav not tuned for 390 px |

## 2. What a typical trading / screener app has, and whether the data supports it

| Feature | Data support | Verdict |
|---|---|---|
| Click-to-sort columns | all columns exist client-side | **v1** — the single most expected feature |
| Text search by ticker **and company name** | name stored in `lq_companies` (SEC name) | **v1** |
| Multi-filter: strategy signal (any / per strategy) | `strategies[id].signal` on every scan row | **v1** |
| Filter: news state (veto / absorbed / any bad category) | `news` on scan rows | **v1** |
| Filter: trend (above 200-day), RSI(2) range, phase | `aboveSma200`, `rsi2`, `phase` | **v1** |
| Filter: held vs. not held | open positions per account | **v1** (needs `openSymbols` on the compare API) |
| Filter: size bucket, liquidity ($ volume) | market cap + 50-day $ volume already computed for the news layer | **v1** (expose on scan rows) |
| Filter: sector / industry | Nasdaq quote summary already fetched for market cap returns Sector + Industry | **v1** (store two more fields from a call we already make; no new source) |
| Presets / saved views | UI state | **v1**: built-in presets + "save current view" in the browser (localStorage) |
| Column chooser | UI state | **v1** (localStorage) |
| Pagination for 250+ rows | — | **v1**: 50 per page, page-size choice; virtual scroll is overkill at 250 rows |
| URL-persisted filters / sort / page | — | **v1** (shareable and survives reload) |
| Watchlist / favourites | UI state | **v1, browser-local** (star column + "favourites only"); server-side sync later |
| Export CSV | rows in memory | **v1** for Stocks (current filtered view) and Paper (trades, orders) |
| Date-range, status, symbol and exit-reason filters on orders/trades | all stored per order/position | **v1** |
| Sortable, paginated closed-trades / orders / ledger | stored | **v1**; server limits raised (500 orders, 500 trades, 500 ledger rows) |
| Equity curve with ranges per strategy | `lq_equity` daily snapshots | **v1** on Paper (All / 3M / 1M). Overview multi-strategy overlay is **later** — only one day of data exists, nothing meaningful to compare yet |
| P&L views by strategy | already the comparison table; closed-trade P&L column sortable | **v1** (no new view) |
| Empty / loading / error states | — | **v1**: one consistent pattern on every list |
| Header tooltips explaining each metric | static text | **v1** |
| Keyboard: `/` focuses search, `Esc` clears | — | **v1** |
| Mobile layout (390 px) | — | **v1**: nav scrolls horizontally, filter bar wraps, tables scroll inside their card, sticky first column |
| Prev / next stock on the detail page within the current list | list order known client-side | **done 2026-12-05** (list carried in router history state) |
| Alerts / notifications for new signals | needs a delivery channel (email/push) and Jeremy's approval of what gets sent | **later** — out of scope until he picks a channel |
| Server-side saved views / favourites, per-user settings page | needs a user-prefs collection | **later** |
| Intraday data, live quotes, order entry | no such data; paper-only | **not planned** |
| Backtest-style performance views | explicitly dropped by Jeremy | **not planned** |
| Charts comparing strategy equity | see above | **later** (after weeks of data) |
| Multi-user / roles | single user | **not planned** |

## 3. Lean v1 (what gets built) and why
1. **Stocks screener**: sortable columns, search (ticker + name), filter bar (strategy signal, news state, trend, RSI(2) max, sector, size bucket, min $ volume, held, favourites), presets + saved views, column chooser, pagination, URL state, CSV export, header tooltips. *Why:* this is the page Jeremy uses to find candidates; 250 rows without sorting is unusable.
2. **Paper trading**: equity curve with range buttons; filters (status, symbol, date range, exit reason) and sorting on open / pending / closed / orders; pagination; CSV. *Why:* the scorecard is the product; he needs to slice trades and see why orders were skipped or vetoed.
3. **Overview**: sort/filter the next-open signals by strategy; vetoed-today count; consistent empty/loading/error states. *Why:* the dashboard should answer "what needs attention tonight" in one glance.
4. **App-wide**: URL-persisted state, keyboard shortcuts, tooltips, phone layout.

## 4. Later list (with reasons)
- ~~Prev/next navigation on stock detail within the filtered list~~ — **done 2026-12-05** (see "Stock detail navigation" below).
- Server-synced favourites, saved views and a Settings page — needs a per-user prefs store; browser-local covers one user on one device today.
- Signal alerts (email/push) — needs Jeremy to choose the channel and approve what is sent.
- Overview equity overlay of all registered strategies — no meaningful history yet.
- Virtual scrolling — pointless below ~1,000 rows.
- Sector/industry-relative metrics (e.g. RSI(2) rank within sector) — would add derived metrics not yet specified; revisit once sectors are stored and Jeremy asks.

## 5. Review
The brief asked for a critique from the other LQUID review agents (and a test plan from Qucy). From inside this run I have no channel to other agents, so the first pass below is my own self-review. Qucy and Deva reviewed the document afterwards (relayed by the parent); their feedback is recorded under "Reviewer feedback".

**Self-review (Grok Bot executor, three passes — correctness, data honesty, scope):**
- *Data honesty:* every v1 filter maps to a stored field; sector/industry is the only addition and comes from a response we already fetch. Favourites/views are labelled browser-local so nobody assumes they sync.
- *Correctness risks found and handled:* sorting must put missing values (n/a) last in both directions; CSV must export the filtered, sorted view and the displayed units; held-by filter must read open positions, not pending orders; date filters use the session date strings (no timezone math); the 30/100 server caps would silently hide older rows, so they are raised and the UI states the cap.
- *Scope cuts:* no virtual scroll, no overlay chart, no alerts, no server prefs.

**Test plan (written here; Qucy's test plan not obtained):** unit tests for the pure sort / filter / CSV / URL-state helpers (n/a ordering, multi-filter AND semantics, preset round-trip, CSV escaping, page clamp); API check that scan rows carry name/sector/size/adv/held; browser click-through behind the gate at 1440 px and 390 px (sort, filter, preset save/apply, column chooser, pagination, CSV download, equity range, order filters).


### Reviewer feedback
Recorded 2026-12-02 (Central). Reviewers: **Qucy** and **Deva**, both reviewed this document only (no live-site check). The parent relayed their feedback as one combined list, so the items below are attributed to "Qucy + Deva" together, not per reviewer. Direction from Jeremy: he wants a full-featured app, so saved views, the column chooser and page sizes stay as built.

| # | Feedback (Qucy + Deva) | Outcome |
|---|---|---|
| 1 | Show "data as of" (last scan time) on Stocks and Overview; mark stale if the last scan failed; add an as-of note on sector / size / $ volume | Done: Stocks and Overview show the bar date, scan time and last nightly run; a "stale" marker appears when the last daily run is not ok or the scan is older than the latest bars; sector/size/market-cap carry their own as-of time |
| 2 | Visible active-filter count and chips, "N of 250 shown", one-click reset; "filtered" marker next to the Overview signals count | Done |
| 3 | Label favourites and saved views "this browser only" | Done (views row, save button, favourites filter, footnote) |
| 4 | CSV: raw numbers with units in headers, displayed columns only, guard cells starting with = + - @ against formula injection; test filtered CSV row count equals the visible count with 5 strategies | Done, with tests |
| 5 | Verify Paper totals/equity are not computed from the 500-row capped list; add limit/offset if cheap; 0-or-1-point equity curve must not draw a broken line | Verified: scorecard, equity, drawdown and the curve use all rows; only the three displayed lists are capped to the newest 500. The API now returns true totals and the page says "newest 500 of N" when capped. Curve with < 2 points shows a message instead of a chart. Limit/offset not added (not needed at current volumes) |
| 6 | Finish the vetoed-today count card on Overview | Done (buys blocked by the news veto on the latest signal date, plus stocks currently flagged, linking to the filtered Stocks list) |
| 7 | Performance: debounce search ~150 ms, memoize filtered/sorted list, cache the company-facts overlay for a few minutes, never call Nasdaq per request, lazy-load charts | Done: 150 ms debounce; filtered and sorted lists are computed values; overlay cached 5 minutes in memory and reads Mongo only (sector/industry/market cap are written by the nightly/weekly job; the only network fetch is the POST job endpoint); chart code loads only where a chart is shown (stock page, Paper equity curve), not on Overview or Stocks |
| 8 | Strategy filter and compare table driven from the registered list, not hard-coded to four; test for a missing strategy in a scan row; fix docs that say "four" | Done: columns, filter, chips and compare table come from the registered list; a strategy absent from a scan row shows n/a, sorts last, never crashes; docs and page text say "N rule sets" |
| 9 | One shared definitions file for metric tooltips; "paper" visibly labelled on every Paper/Overview page; nothing reads as advice or a live feed | Done: `client/src/lib/metrics.ts`; PAPER banner on Overview, Strategies and Paper; "Buy up to" became "Max paper fill"; "Signal today → buy" became "Paper signal today → simulated buy"; end-of-day data stated |

## 6. Status of lean v1 (built 2026-12-02)

Shipped: sortable columns (nulls last, stable, URL-persisted) and 25/50/100/250 paging on every table; Stocks screener with ticker+company search, signal / news / trend / RSI(2) / sector / size / $-volume / phase / held / favourites filters (AND), six built-in views plus browser-saved views, column chooser (stored in browser), favourites, `/` to focus search, Esc to clear, CSV export of the filtered+sorted rows, tooltips on every metric header; Paper page equity curve with 1M/3M/6M/All range, filters (ticker, exit reason / status / type, date range) on closed trades, orders and ledger, sortable open/pending tables; Overview signals table with strategy+ticker filter and sorting, sortable compare table; consistent loading / error / empty states; phone layout (wrapping header, scrollable nav, collapsible filters, horizontal scroll inside tables only).
Data additions: sector / industry (Nasdaq quote summary), market-cap bucket and 50-day $ volume on every scan row, `openSymbols` per account; fresh company facts are overlaid on the cached nightly scan at read time.
Tests: client `lib/table.spec.ts` (16 tests: sort, pagination, CSV, URL state, screener filters, row filters); server 57 tests unchanged and passing. Click-through (Playwright, desktop 1440 and phone 390) passed: sort asc/desc, search by ticker and name, empty state, filters, CSV row count equals filtered count, presets, saved views and favourites surviving reload, URL state surviving reload, column chooser, pagination and page size, `/` shortcut, row click, equity ranges, order filter, no page-level horizontal overflow on phone.
Not done in v1 (still on the later list): vetoed-count card on Overview, alerts, watchlist sync across devices, per-strategy P&L attribution charts.

## 7. Overview redesign: high level first (2026-12-03, t2327u)

Jeremy: "very obvious what's going on ... not a lot of information thrown at me ... high level, then click in for details."

**Overview** (mobile-first, about one phone screen):
1. **Headline:** total paper equity, today's change against the last close, and the return since the start next to the S&P 500 (SPY) and Nasdaq-100 (QQQ) over the same days.
2. **One status line,** for example "Paper trading. 0 trades open, 100% in cash. Nothing needs attention." It adds at most three attention items: a health check failing (stale prices, a nightly or hourly job failure, the portfolio behind) or the drawdown pause (with a resume button).
3. **Money in trades vs cash:**
   - One bar for the whole portfolio, split by strategy (one color per strategy everywhere), plus room held for the next open, plus cash.
   - A dashed line marks the 80% maximum.
   - Each strategy's mini bar shows its share against its 20% cap.
   - Every segment and row is clickable.
4. **Open trades:**
   - The count, plus the count waiting for the next open and the count skipped for lack of room.
   - Strategy chips with their counts.
   - A small stacked chart of open trades at each close by strategy.
   - All of it is clickable.
5. **What happened:** at most 5 lines (entries, exits, news vetoes, skips) for the latest session.
6. **Details** (collapsed, loaded only when opened):
   - the strategies side by side (sleeve table);
   - the random-entry controls as shadow benchmarks;
   - exposure against the caps;
   - market arrows;
   - the signals table;
   - data, jobs and health checks;
   - archived per-strategy accounts;
   - the ALAB read.

   Nothing useful was deleted.

**Trades** (new page, `/trades`):
- Tabs: Open (entry, stop, target, now, P&L, R, why), Waiting (room held), Skipped (counts by reason, then each signal), By strategy, Activity.
- `?sleeve=` filters every tab to one strategy.

**Sleeves** (`/paper`):
- **One strategy's view inside the portfolio:** money in trades against its cap, P&L, closed trades, average R, and skipped signals, followed by the existing tables.
- **Controls** are labelled as shadow benchmarks.
- **Archived per-strategy accounts** open read-only with `&archive=1`.
- **On a phone,** the strategy chooser is a single select instead of 10 chips.

## 8. Stocks: one Strategy column, Top 10 first (t2335u, 2026-12-03)
- **Strategy column:** one chip per stock.
  - It shows the **closest** strategy as its short name plus conditions met, e.g. "Cipher 1.1 8/9".
  - A stock in a trade shows **In trade · <strategy>**.
  - **Colors:** solid green = in a trade; green = signal; teal = at least 85% of conditions met; amber = at least 60%; grey = less.
- **Condition counts:**
  - Conditions are the rows of each strategy's documented entry checklist.
  - Scored-only rows (the Cipher 1.1 shelf) and rows the rule skips for that stock (monthly WaveTrend under 40 months) are not counted.
  - No rule changed.
- **Closest:** the highest fraction met. Ties go to the older strategy, using the portfolio's sleeve order. A low-confidence read is never picked.
- **Order:** in a trade first, then the fraction met, then strategy order, then A–Z. It is computed on the server, so it never looks random.
- **Tap a chip** to open a sheet that lists every strategy's score and the missing conditions with their values.
- **Top 10 (default):** the first 10 rows in that order, after any filters.
  - **All** lists every stock A–Z by default.
  - The sort toggle is **Closest / A–Z**. Column sorting, filters, saved views (which now also store Top 10/All) and CSV export still work.
- **Per-strategy columns:** still available in Columns, off by default. The column preference key was bumped to v2 so the new default shows.
- **<2y flag:** shown on stocks with under 2 years of history (low confidence).

## 9. Waiting list: provisional watch (t2339u / t2340u, 2026-12-03)
- **Location:** Trades → Waiting.
- **"Watching today":**
  - Rows with a chip: **Likely (provisional)**, **Confirmed** or **Didn't confirm**.
  - Each row shows the strategy, timeframe, price now, trigger level, first seen (CT), and the reason when a row stops holding or does not confirm.
- **Real orders** are listed below under "Orders for the next open (real)".
- **Review sections:** "Yesterday (date)" for daily rows and "Last bar (1h / 4h)", each with the outcome.
- **Honest label on screen:** provisional = not a signal, and it never buys anything.
- **Overview:** the status card links "Waiting: N likely (provisional), M confirmed" to that tab.
- **Rules and the log:** `core/provisional.ts` (`WATCH_TF`, `WATCH`) and `lq_provisional_signals`.


## Dashboard = Live Floor (/), v3 2026-12-03

The Live Floor is now the dashboard. `/` renders `LiveView.vue` and `/live` redirects to `/`, keeping the query string. The separate "Live" nav entry is gone, and the AppShell nav says "Dashboard". The old Overview page was moved with `git mv` to `components/live/DashboardDetails.vue`, so history is kept. It opens as the **Portfolio details** drill-down from the logo menu, the header KPIs, or the KPI panel, and auto-closes after 5 min. Everything the old page showed is there: headline and benchmarks, status line with attention items (and the resume button), money in trades vs cash, open trades, what happened today, and the Details section (strategies side by side, random-entry controls, exposure, market arrows, signals for the next open, data & jobs, health, archived accounts). `/?details=1` opens it. The logo menu also links Trades, Stocks, Strategies, and Sleeves.

- **Header:** logo/menu, total value, and today's P&L, plus the clock, PAPER, sound, and full screen. **Left of the drop:** value, today, open (unrealized) P&L, realized since start (equity − starting equity − open P&L), since-start return, invested, cash, S&P 500 / Nasdaq-100, and the status line. Status uses the old attention rules: a pause or any failing health check shows amber, and a tap opens details. **Right of the drop:** sector bars, all from real data only.
- **Sectors:** `GET /lquid/sectors/live` (read only, cached 5 min). The sector per stock comes from `lq_companies.sector`, which the nightly job fills from Nasdaq's per-symbol quote summary (250/250 have one; a stock without one gets no chip). Today's move uses the latest 1h bar if it is from a newer session than the daily bars, otherwise the last daily close, against the previous close. The week move is against the close 5 sessions earlier. Each sector shows the plain average over our universe stocks. Sector chips on cards, headlines, and details use the sector's color for today (green up, red down).
- **Drop clock:** a true teardrop (tip on the nozzle, round bulb). It falls every `DROP_MS` (5 min, t2360u) with a ~70 ms let-go. If Potential buys gained items since the last drop, it splashes out to the strategy nodes that produced them (they flash), then the new cards come into view on page one. Otherwise it lands with one soft ripple.
- **Buy → trade:** the Waiting card slides across the screen into the trades list. The river is gone.
- **Card drops (news):** Potential buys get them at the top right, above the price. Trades get them at the top left. Both sit inside the card.
- **Detail beside the card:** for a Potential buy it pops out to the right, for a trade to the left, with a notch pointing at the card. The lists stay visible, and clicking another card swaps the detail. ✕ or tapping away closes it, and it auto-closes after 2 min. On phones it is full width.
- **Paging:** fixed the bug where nearly every stock was pinned, so pages repeated. Now only orders and strong news are pinned, at most a third of a page. Old page drops down, new page slides in from the top. Page dots are clickable, and rotation resumes `PAGE_RESUME_MS` (30 s) after the last click. Dwell is `PAGE_DWELL_MS` (15 s).
- **News feed:** an arrow plus a green/red edge only for scored headlines, "SYM · Company" and a sector chip.

## Live Floor (/live), v2 2026-12-03

- **Layout:** Potential buys are on the left as compact cards. Each card shows a closeness ring, strategy dot, timeframe chip, symbol, company name, price, and sparkline. In trades are on the right. There is no ticker. A thin river runs along the bottom: when a Waiting item becomes a trade, its drop falls into the river, flows right, and rises into the trades list.
- **Paging:** Both lists show the cards that fit and turn the page every ~15 s. They are ordered by importance: closest to tripping first on the left, biggest move first on the right. Items with hot news or about to trip stay pinned on page one. Hover or tap pauses paging.
- **News:** Scored headlines flow top-down through the center. A headline about a stock on screen hangs, the feed pauses, and the headline collapses into a news droplet at the card's bottom-left. Color is direction (green bullish, red bearish). Size is importance, and the biggest ones tremble. Data comes from `GET /lquid/news/live` (record-only `sentiment_dir@1.0.0` rows, newest 12 per stock with scored rows first, plus company names). Droplets only appear for scored headlines.
- **Expand in place (no drawers):** Clicking a card, droplet, or headline expands it from where it sits toward the center. The expanded view shows a bigger chart with flagged/entry/stop/target lines, the closeness checklist, strategy chips, and that stock's news. The news feed holds while it is open. Close with ✕ or by tapping away; it auto-closes after 2 min so an unattended screen keeps moving.
- **Sound (`lib/live/sound.ts`):** Synthesized water drips via Web Audio (no files): soft drip for strong news (lower for bearish, brighter for bullish), drip-drip on a fill, rising drip-drip for a profitable close, softer descending pair for a loss, and a quiet drip for a newly confirmed Waiting item. Muted by default. An "Enable sound" tap, an on/off toggle, and volume are stored in localStorage under `lq.live.sound`. Browsers still need one tap after a reload. Under reduced motion, cues are single and softer.
- **Pop-ups:** Only real fills trigger them. A newly open position means bought (fill, size, stop). A position that disappears means closed (P&L from the exit fill in `activity`, %, hold time, strategy). The first load is the baseline. Each pop-up stays 30 s and can be dismissed. They show newest first, at most 3 at once (1 on phones), with "+N more" below. They sit in the center column and never cover the lists. The 30 s clock waits while a card is expanded. The sound menu's **Test** buttons demo every cue and pop-up, and those pop-ups carry a TEST badge.

## Live Floor (/live), v1 2026-12-03

An always-on, read-only "watch it play" view. The droplet is the check clock: it fills toward the next result and hangs until results land. A splash sends drops to newly added Waiting items, and trades drip into the events ticker. Code: `client/src/views/LiveView.vue`, `client/src/lib/live/{model,engine}.ts`. Pure data logic is tested in `model.spec.ts`. `?preview=1` compresses the cycle for review.

## Live: 3D trading floor (Dec 2026)

The Live main screen is a 3D virtual trading floor (brief: lquid-trading-floor-brief.md).

- **New dependency:** `three@^0.170` (+ `@types/three`, dev). Loaded lazily (`import('lib/floor/scene')`) only on the Live view, so other pages don't pay for it (~128 kB gzip chunk).
- `lib/floor/desks.ts` builds one desk per configured strategy (`pf.sleeves`) from the provisional board (`prov.board`); nothing is hard-coded. Desk status: opportunities / idle / disabled (rung inactive) / error (last watch step failed).
- `lib/floor/wall.ts` is the single market-wall rotation controller (brief §5): index first, then the visible cards top to bottom, alternating Potential Buys and In Trades; pauses on a manual selection and resumes after 45 s idle.
- `lib/floor/scene.ts` renders the room (≈30 fps cap, pauses when hidden, lite mode on slow frames, DPR cap). `components/live/TradingFloor.vue` lays the live HTML (market wall, desk labels) over the projected scene; without WebGL, or on phones/portrait tablets, it shows a 2D strategy grid instead.
- (Dec 3) The drop and its 5-minute ring timer were removed at Jeremy's request; the ceiling ring is a static light.
- Header index chips: S&P 500 (SPY), Nasdaq-100 (QQQ) and Dow (^DJI, a display-only context series fetched from Yahoo with the others), daily change as of the last close; a missing series shows "—" with an "unavailable" tooltip.
- Desk layout (Dec 3, rev. 3): tidy rows facing the market wall, no basin, no plants. Desks are ranked by opportunities (then confirmed count); the busiest fill the front row nearest the viewer, left to right, then the rows behind toward the wall. The ranking only changes when a new watch step lands. No drop: the ceiling ring is a static light; when new potential buys arrive (each load) the desks that produced them flash and the new cards glow on page one.
- Phone (portrait, under 600 px wide): the whole page scrolls vertically (no inner scrolling lists): wall, strategies (swipe side to side), Potential buys full width in groups of three (swipe between groups, dots follow), then every In trades card below. Tablets keep the fitted layout.
- Each desk has one large flat monitor: the current stock's candle chart with ticker, price and day change; a label above shows the strategy (with its count) and the current stock (initial-letter logo placeholder, ticker, sector, number of strategies watching it).
- Rendering budget: static meshes are merged (≈160 draw calls without reflections), floor reflections update at half rate and switch off in lite mode; the 2D grid is used when the room between the panels is narrower than 700 px or WebGL is unavailable.
- Paper-only and all trading logic are unchanged; the floor is presentation only.
- Polish (2026-12-05, 11:15 AM CT check): the status pill's closed-market line is weekend / pre-open aware (`closedLine` in `lib/live/model.ts`); on phones the wall chart header wraps the price and change under the title instead of cutting them off. The Live/floor backlog is otherwise empty; ticker news mode and the trade card redesign wait on Jeremy.

## Stock detail navigation (2026-12-05, CC-31, display only)

Closes the three stock-detail gaps from section 1 The favourite toggle on the detail page shipped Dec 6, 2026 (☆/★ next to Back; same browser-local list as the screener, lib/favs.ts).
- **Back to list:** opening a stock from the Stocks screener (table row, phone tile, or the strategy sheet's Open button) hands the detail page the screener query (filters, sort, view, page, page size) and the symbols in the order shown. "← Back to list" returns to `/stocks?<that query>`; without a list it reads "← All stocks" and goes to plain `/stocks`.
- **Prev / next:** "‹ Prev · N of M · Next ›" (the neighbour's ticker shows on wide screens), plus ← / → keys when not typing in a field and no modifier is held. It walks the whole filtered + sorted list (all pages, the same order as the table or, on phones, the tiles), disabled at the ends, and uses `router.replace` so the browser Back button still returns to the screener. Hidden on a direct link or when the stock is not in the carried list.
- **How:** the list rides in router history state (`history.state.lqNav`), so it survives a reload of the detail page but never leaks into a fresh link. `DataTable` exposes its `sorted` rows for this. Helpers in `client/src/lib/stocknav.ts` (`makeNav`, `readNav`, `navPosition`, `backHref`, `arrowTarget`, `strategyAnchor`), tests in `stocknav.spec.ts`.
- **Rules → link:** each strategy checklist card on stock detail links to `/strategy#s-<id>`; the Strategies page gives every strategy an `id="s-<id>"`, opens that section and scrolls to it.

