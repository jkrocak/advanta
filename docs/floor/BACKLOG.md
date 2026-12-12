# Floor backlog (waiting for the owner's go)

Items the owner has asked for but not yet released for work. Build them only after the owner says go; then move
each one to "Done" with the date. Display only: nothing here changes trading.

## Next round: the market wall (room v10 first)

Added Dec 12, 2026. The wall is the screen on the back wall under the ticker ring: Portfolio (left), the chart
(middle), Sectors (right). Each panel rotates on its own clock. Quick-scan panels move fast; the chart stays longer.

1. **Portfolio panel (left): rotate the period.** Day → Week → Month → Year → Total, about **3 s** each (a full
   pass in about 15 s). Each view shows the return % and $ for that period (plus equity, open P&L as today).
   - Data: `pf.equityCurve` (daily equity, `{ d, equity }`) and `pf.startedOn` from `/api/lquid/portfolio`;
     Day is today's change as the panel shows it now; Total is since start.
   - Decided (no question needed): a period longer than the history (the book started in late Nov 2026, so Month
     and Year are not full yet) is labelled honestly as "since start (date)" rather than estimated. Nothing is
     invented.
2. **Chart (middle): about 3 to 5 s per item** (today: stock 12 s, index 15 s, news 12 s, barometer 15 s in
   `lib/floor/wall.ts`).
   - Indices (S&P 500, Nasdaq-100, ...): a **weekly** chart. Weekly bars are built on the page from the daily bars
     (the stock endpoint returns about 260 days, `analyze(days = 260)`; the page keeps only the last 64 to 90 today,
     so it needs the longer slice for this view).
   - An open trade we are in: the **daily** chart with its **stop** and **target** (take profit) lines and the
     entry, kept simple (no extra studies). The detail view stays one click away.
3. **Right panel: rotate market context, a couple of seconds each** (owner: "a quick scan").
   Sectors → the market in general (S&P 500, Nasdaq-100, Dow, VIX, 10-yr, dollar from the market journal) →
   crypto (BTC, ETH and the crypto Fear & Greed dial, watch only) → back to Sectors.
   - Data: sectors from `/api/lquid/sectors/live`; the rest from the market journal barometer (`lib/live/baro.ts`,
     today shown as the "baro" card in the middle). The barometer moves from the middle rotation to this panel.
   - Timing to confirm by eye when built: start at about 4 s per view (sectors list may need a little longer).

Notes for the build: keep the wall's type capped by width (v10 wall is taller); respect reduced motion (no
auto-rotation, a static first view); the wall rotation still highlights the matching lane card for stocks.

## Open items (already known)

- **Blender pass for room v10** (last, after the HTML is settled): bake the curved counter and band, the smaller
  ticker ring brought forward, the taller side screens over the wall light and the taller market screen into the
  plate; remove the desks. Script edits are staged in `scripts/floor/build_room.py` (uncommitted until rendered).
- **Make v10 the default room** once the owner approves it (`room9()` / `room10()` in `lib/floor/room.ts`).
- **Question for the owner:** strategies with no open trades: add a quiet "no open trades" card on the half ticker
  so every strategy passes through the footer readout, or leave them off the band (current).

## Done

- (move items here with the date when built)
