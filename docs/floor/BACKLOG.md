# Floor backlog (waiting for the owner's go)

> **Since Dec 15, 2026 open work lives on the Helix board** (`.helix/board/`, shown in Helix). New items go there as
> tickets, not here. This file keeps its history below.

Items the owner asked for before the move to Helix. Display only: nothing here changes trading.

## Open items (already known)

- **Make v10 the default room** once the owner approves it (`room9()` / `room10()` in `lib/floor/room.ts`).

## Done

- **Dec 11: the big screen plays each chart as Day → Week → Month** (v10): 4 s a view (`WALL_TF_MS`), then the next
  stock or index, with `D W M` chips in the header. About three years of daily bars per chart (`?days=800`) give 64 days,
  ~100 weeks and ~38 months. Volume by price is its own column at the right edge; no last-price tag on the chart.

- **Dec 12: market wall rotations** (every room; the faster chart dwell is v10 only).
  - Portfolio panel: Day → Week → Month → Year → Total, 3 s each (`D W M Y All` chips, the period's $ and %, the
    equity line for the period with its start as a dashed base). Periods longer than the history say "since start
    (date)". Data: `pf.equityCurve`, `startedOn`, `returnPct`; helpers in `lib/floor/wallPanels.ts`.
  - Chart: v10 dwell 4 s a stock, 5 s an index (`WALL_FAST`). Indices show ~100 **weekly** bars (the stock read takes
    `?days=720` for these; display only). Open trades show the daily chart with dashed entry, stop and target lines
    and the stretch since entry shaded. In v10 the wall walks the full lists on its own clock (a lane page turn no
    longer restarts it, which had kept it on the buys).
  - **Volume by price** on the right of every chart over the bars shown (up volume green, down red, the busiest
    price brighter with a faint line across), and the last close as a tag on the price scale.
  - Right panel: Sectors → Market (S&P 500, Nasdaq, Dow, VIX, 10-yr, dollar) → Crypto (Fear & Greed dial, BTC, ETH,
    BTC vs record, halving), 4 s each, from the market journal. The barometer card left the middle rotation.
  - A pointer over a side panel holds it; reduced motion shows Day and Sectors only.
- **Dec 12: half ticker gaps.** A strategy with no open trades gets an empty slot one card wide (ordered with the
  others by open P&L, idle = 0); the footer then reads "<strategy> · No open trades". Its footer dot is dimmed.
- **Dec 12: room v10b plate** (`scripts/floor/build_room.py`): no desks; one long curved counter (walnut top, bronze
  lip, black body, amber floor line) on the band's arc with the band's black housing; smaller ring brought forward;
  side screens 1.6 to 4.62 m under a ceiling-edge cove; market screen 12.2 m wide from behind the counter to 4.3 m,
  inside dark wood columns; EXDAP finishes: plank ceiling with small warm downlights, dark horizontal-grain wood
  feature wall washed by an amber cove, polished dark marble floor with fine veins, navy-steel glass corners.
