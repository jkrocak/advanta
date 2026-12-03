# LQUID UX audit and feature plan (t2303u)

Jeremy: "The stock view, dashboard and similar pages need filtering, sorting, and all the things any typical application would have."
Date: 2026-12-02. Scope: every page that exists today. Rule: **only what the data supports** — no invented fields, no new data sources except where noted.

## 1. Audit of the current app (before this change)

| Page | What it has | Gaps vs. a typical trading / screener app |
|---|---|---|
| **Overview** | headline cards, 4-row side-by-side table, pending-signals table, data/jobs box, ALAB read | pending signals can't be filtered/sorted; no equity curve; vetoed signals not visible; nothing links a signal to its strategy filter; counts hard to scan on a phone |
| **Stocks** (250 rows) | one fixed order (signals first, then most oversold), a ticker filter and a "signals only" box, clickable rows | **no column sorting**; no company name, sector, size or liquidity columns although the data exists; no filter by strategy, news state, trend, size or held; no pagination (250 rows in one page); no column chooser, presets, favourites, export or shareable URL; no header tooltips explaining metrics; the table is wide with no mobile treatment |
| **Stock detail** | price chart, cipher charts, four rule checklists, news card, phase read | no prev/next stock navigation, no "back to my filtered list", no favourite toggle, no links to the strategy page for each rule set |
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
| Prev / next stock on the detail page within the current list | list order known client-side | **later** (needs shared list state; nice-to-have) |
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
- Prev/next navigation on stock detail within the filtered list — needs shared list state across routes.
- Server-synced favourites, saved views and a Settings page — needs a per-user prefs store; browser-local covers one user on one device today.
- Signal alerts (email/push) — needs Jeremy to choose the channel and approve what is sent.
- Overview equity overlay of the four strategies — no meaningful history yet.
- Virtual scrolling — pointless below ~1,000 rows.
- Sector/industry-relative metrics (e.g. RSI(2) rank within sector) — would add derived metrics not yet specified; revisit once sectors are stored and Jeremy asks.

## 5. Review
The brief asked for a critique from the other LQUID review agents (and a test plan from Qucy). From inside this run I have no channel to other agents, so **no external reviewer has seen this doc yet**; nothing below is attributed to anyone else. What was done instead:

**Self-review (Grok Bot executor, three passes — correctness, data honesty, scope):**
- *Data honesty:* every v1 filter maps to a stored field; sector/industry is the only addition and comes from a response we already fetch. Favourites/views are labelled browser-local so nobody assumes they sync.
- *Correctness risks found and handled:* sorting must put missing values (n/a) last in both directions; CSV must export the filtered, sorted view and the displayed units; held-by filter must read open positions, not pending orders; date filters use the session date strings (no timezone math); the 30/100 server caps would silently hide older rows, so they are raised and the UI states the cap.
- *Scope cuts:* no virtual scroll, no overlay chart, no alerts, no server prefs.

**Test plan (written here; Qucy's test plan not obtained):** unit tests for the pure sort / filter / CSV / URL-state helpers (n/a ordering, multi-filter AND semantics, preset round-trip, CSV escaping, page clamp); API check that scan rows carry name/sector/size/adv/held; browser click-through behind the gate at 1440 px and 390 px (sort, filter, preset save/apply, column chooser, pagination, CSV download, equity range, order filters).

**Open for the parent:** route this doc to the LQUID review agents / Qucy; any feedback will be recorded in a "Reviewer feedback" list below with names and dates.

### Reviewer feedback
_(none received yet)_

## 6. Status of lean v1 (built 2026-12-02)

Shipped: sortable columns (nulls last, stable, URL-persisted) and 25/50/100/250 paging on every table; Stocks screener with ticker+company search, signal / news / trend / RSI(2) / sector / size / $-volume / phase / held / favourites filters (AND), six built-in views plus browser-saved views, column chooser (stored in browser), favourites, `/` to focus search, Esc to clear, CSV export of the filtered+sorted rows, tooltips on every metric header; Paper page equity curve with 1M/3M/6M/All range, filters (ticker, exit reason / status / type, date range) on closed trades, orders and ledger, sortable open/pending tables; Overview signals table with strategy+ticker filter and sorting, sortable compare table; consistent loading / error / empty states; phone layout (wrapping header, scrollable nav, collapsible filters, horizontal scroll inside tables only).
Data additions: sector / industry (Nasdaq quote summary), market-cap bucket and 50-day $ volume on every scan row, `openSymbols` per account; fresh company facts are overlaid on the cached nightly scan at read time.
Tests: client `lib/table.spec.ts` (16 tests: sort, pagination, CSV, URL state, screener filters, row filters); server 57 tests unchanged and passing. Click-through (Playwright, desktop 1440 and phone 390) passed: sort asc/desc, search by ticker and name, empty state, filters, CSV row count equals filtered count, presets, saved views and favourites surviving reload, URL state surviving reload, column chooser, pagination and page size, `/` shortcut, row click, equity ranges, order filter, no page-level horizontal overflow on phone.
Not done in v1 (still on the later list): vetoed-count card on Overview, alerts, watchlist sync across devices, per-strategy P&L attribution charts.
