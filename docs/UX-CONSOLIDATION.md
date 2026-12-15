# UX consolidation: a dashboard-only lquid

Running record of the move from many pages to one dashboard. Jeremy's direction (Dec 14, 2026): a professional trading
dashboard where the floor is the site and every detail opens on top of it; refine and consolidate, never lose a feature;
iterate fast and he corrects. Git history is the rollback (every step below is its own commit; `scripts/lq` keeps
client backups in `~/lquid-backups/`).

## Where we are

**Floor** (`/`, the v10 room with the Trade Rail, default since Dec 14; `?room=v9` brings back the desk room).
Everything else opens as a sheet over the running floor (`?panel=strategies|market`):

| Open it by | Opens |
|---|---|
| Menu → Strategies | Strategies sheet: the whole portfolio, every strategy, its trades, money and rules |
| Tap the strategy strip under the Trade Rail | Strategies sheet on that strategy |
| Menu → Market | Market sheet: Stocks, Patterns, Journal |
| Tap a stock, then the Full view button | Market sheet on that stock |
| Tap the portfolio on the wall | Portfolio details (unchanged) |
| Phone: bottom bar | Portfolio, Strategies, Market |
| Any stock / Strategies / Market link inside a sheet | switches the sheet; you never leave the floor (`lib/floorPanels.ts`) |

The same views still work as pages for direct links (`/strategy`, `/stocks`, `/stocks/:symbol`, `/patterns`,
`/journal`); `/trades` and `/paper` redirect into Strategies. Lab is off the menus (still at `/lab`).

## Done (Dec 14, 2026)

1. Page guides ("How to read this page") with drawn cues; trade detail panel (chart, R bar, plain-words story, why its
   strategy bought it); stock "In plain words" + strategy closeness bars; shared `dx-*` dashboard styles.
2. v10 room is the main page.
3. Three places: Floor, Strategies hub (Trades and Sleeves inside), Market (Stocks, Patterns, Journal).
4. Bench pairs (close-based + `_live`) are one list entry with a "When it buys" switch.
5. Strategies and Market open over the floor; Portfolio details and Lab off the floor menu; Full view on a floor stock.
7. Batch price lines (`/api/lquid/sparks`); login hardened; Money tab tables folded; phone bottom bar (Portfolio, Strategies, Market).
8. Performance view first under Strategies → Whole portfolio: equity vs S&P 500 / Nasdaq-100, drawdown, per-desk dollars and R with a 30-trade "too early" mark (`components/strategy/PerformanceCard.vue`, `lib/perf.ts`).
6. Market screener: Cards / Table switch (Top 10 opens as cards, All as the table); cards add trend, RSI(2), sector and a news-veto flag. Filters, saved views, columns and CSV unchanged.

## Next (in order)

1. Screener cards: a small price line per card (needs a light batch price endpoint; one stock call per card is too heavy).
2. "Watching" group in Strategies: patterns Claude and Grok spot, drawn, with the stocks showing them now; marked as
   ideas until Jeremy approves a strategy (forward-only; no backtests).
3. Money tab: fold the four tables (open, pending, closed, orders, ledger) into one filterable list with the drawn charts.
4. Phone floor: a way into the sheets without the menu (the strategy strip is desktop / tablet only).

## Decisions and rules

- No trading-logic change in any of this; display only (CLAUDE.md hard rule 3).
- Never drop a feature: move it into a sheet or a tab.
- New UI goes into the floor, the Strategies sheet or the Market sheet, never a new standalone page.
