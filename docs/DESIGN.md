# LQUID design guide

Taken from the code (`client/tailwind.config.js`, `client/src/assets/main.css`, `client/src/lib/floor/`, `client/src/views/LiveView.vue`, `client/src/components/live/`). When this file and the code disagree, the code wins; fix this file in the same commit. Match the existing look; do not introduce new colors or fonts without Jeremy.

## Feel

Dark, calm, green-on-near-black. A trading room, not a casino: red and green show direction, never alarm ("red can show on any day"). Always-on screens (a TV, a tablet) must never need scrolling and never look broken; empty states are quiet, not blank. Display-only: nothing in the UI changes trading.

## Colors

Tailwind tokens in `client/tailwind.config.js` (`lq.*`); the floor and live view also use the same hex values directly in their scoped CSS.

| Token | Hex | Use |
|-------|-----|-----|
| `lq-deep` | `#07110A` | page background, input background |
| `lq-bg` | `#0C1810` | popups, selected cards |
| `lq-card` | `#101F15` | cards (used at 80% opacity: `.card`) |
| `lq-line` | `#1C3324` | every border |
| `lq-green` | `#168A3C` | primary button |
| `lq-hi` | `#1FA64E` | hover, focus ring, counts pill |
| `lq-soft` | `#3ED67A` | positive numbers (`.up`), accents, slider accent |
| `lq-text` | `#EDF5EF` | body text |
| `lq-muted` | `#8FA396` | labels, secondary text (`.muted`) |

Other fixed values: negative numbers `.down` = Tailwind `rose-300` on pages, `#FDA4AF` in the live view; soft body text on dark popups `#C9D6CD`; a TEST badge uses amber `#FCD34D`. Selected/hit cards glow `rgba(62,214,122,.55)` with a soft green shadow. Do not use pure white, pure black or saturated red.

## Type

- Family: `Inter`, then `ui-sans-serif, system-ui, sans-serif` (no web-font file is loaded; it falls back to the system font).
- Numbers are always `tabular-nums` (tables, prices, P&L).
- Labels: 11 to 12 px, uppercase, wide tracking (`.card-title`, `.lbl`, `.tbl th`, lane titles `letter-spacing: .14em`), color `lq-muted`.
- Body 14 px (`text-sm`); floor desk tags 13 px semibold; cards on the floor lanes 13 px.
- Percent: signed, 1 or 2 decimals, `▲/▼` only where the wall shows a change.

## Shared components (CSS classes in `main.css`)

`.card` (rounded-2xl, `lq-line` border, 80% `lq-card`), `.card-title`, `.btn` / `.btn-primary` (green) / `.btn-ghost` (outlined), `.pill` (rounded-full, small, ring), `.tbl` (small table, uppercase muted headers, divider lines), `.lbl` and `.inp` (form label and input), `.up`, `.down`, `.muted`. Reuse these before writing new CSS.

Pages (`client/src/router/index.ts`): `/` the live floor (bare layout), `/stocks`, `/stocks/:symbol`, `/strategy`, `/trades`, `/paper` (Portfolio details), `/lab`, `/journal` (market journal), `/login`, `/register`. `AppShell.vue` is the header and nav; the live floor has its own bare layout. Shared widgets: `DataTable`, `RowFilters` (filters and sort persist in the URL or localStorage), `EquityChart`, `PriceChart`, `Sparkline`, `PhasePill`, `NewsCard`, `OpenTradesCard`.

## The live floor (`/`, `LiveView.vue` + `components/live/TradingFloor.vue`)

- **One screen, no scroll** at TV size (1920x1080) and on a phone. Two lanes of cards: **Potential Buys** on the left (`.lf-wc`, 62 px cards: ring, strategy dot, timeframe, symbol, price, small chart) and **In Trades** on the right (`.lf-tc`: symbol, % red/green with $ under it, sorted by $ P&L, best first). Pending daily orders are muted (`.pending`), paging rotates by importance with pins, the detail pops out beside the card.
- **Counts must agree:** the desk bubbles, the lane titles and the monitors all come from the same panel lists (`applyDeskPanels`). A stock held under several strategies shows once, on the desk with the largest position value. Vetoed names are hidden from Potential Buys.
- **Only real trades on the floor.** No benchmark or random rows. The counterpart comparison is shown as plain columns on the real trade (stacked on narrow screens), never as its own row or desk.
- **Calm motion:** a drip clock every 5 minutes, soft pulses for a new potential buy and a stronger one for a trade entry. All animation stops under `prefers-reduced-motion`. Sound is muted by default; the choice and volume are remembered in localStorage.
- **Market barometer (wall card):** once per pass the centre screen shows VIX and crypto Fear & Greed half dials plus the key day moves (S&P 500, Nasdaq-100, 10-yr, BTC, halving countdown), read from the market journal (`lib/live/baro.ts`, `.tw-baro` in `TradingFloor.vue`). Display only. Narrow walls show the dials and one line of moves. `BARO_ON = false` in `LiveView.vue` turns it off.
- **Flags:** `PB_MARKS = false` in `LiveView.vue` hides the check and met-of count on Potential Buys cards (Jeremy: off).
- **Freshness:** the page polls `/version.json` and reloads after a deploy, so a TV always shows the latest build.

## The 3D floor (`client/src/lib/floor/`, Three.js, loaded lazily)

- A fixed, slightly elevated camera on an executive trading room: **ten desks** (one per strategy slot, ranked: front row x 0, ±5.0; middle 0, ±5.4; back ±2.75, ±8.25) facing a **market wall**, glass side walls, a **ceiling ticker drum**, and a **skyline** with two **towers**. The camera never moves (the room is baked for it); only lens and tilt are fitted per screen.
- **Baked, not procedural.** The default room (`V5_DEFAULT = true` in `room.ts`) is one baked GLB, `public/floor/lquid-floor-r7b.glb`, with manifest `manifest-r7b.json` and lighting sheets `room7-*` and `desks7-*` (full and `-1k` lite). Parts are found by name: `DESK_i`, `MON_i`, `UG_i`, towers, drum, glass. Escape hatches: `?room=baked`, `?room=procedural`, `?roomDay=0..1`. To roll the default back set `V5_DEFAULT = false`.
- **Desks:** monitors are 3.5 x 0.9 m (canvas 1280 x 329, `R5_MON`), one stock at a time as a filled red/green line chart with ticker and %. A rounded **tag pill** above each monitor shows the stock; the strategy name and count sit on the **LED readout** under it. The desk **underglow** (`UG_i`) shows the health of the strategy's open trades; tone is `up`, `down` or `flat` (`deskTone.ts`; a desk holding nothing is flat). New opportunities flash the desk lights.
- **Market wall:** an HTML overlay laid over the wall (crisp text, tilted to match): index/news/chart in the middle, **Sectors · today** with a 1 week bar on the right (`tw-*` classes). Floor glow `FLOOR_GLOW = { r: 0.45, g: 0.3 }` (Jeremy: the wall's reflection "more subtle").
- **Ticker drum:** outside face = up items (green), inside face = down items (red); flat in neutral. While the market is closed each face starts with a neutral `LAST CLOSE` tag.
- **Towers and skyline:** one column per sector (left tower Tech, Discretionary, Industrials, Health, Financials, Energy; right tower Utilities, Telecom, Staples, Real estate, Materials), one window per stock, two-letter codes above each column (`TC DS IN HL FN EN | UT TL ST RE MT`, `towers.ts`).
- **Budget:** about 69 draw calls and 100k triangles per frame; keep it there (one extra mesh is noticed). **Lite mode** swaps in the 1k sheets. TV and large screens get 3D; tablets and phones, and any browser without WebGL or after a lost context, get the **2D strategy grid** (`.tf-grid`, swipeable on phones). Both must show the same numbers.
- **Bell chip (header, next to Live):** a ring that fills toward the next bell with a countdown (`Bell in 9h 10m`, `Close in 3h 15m`, `m:ss` and an amber pulse in the last 10 minutes, a gold `Opening bell` / `Closing bell` flash for the first minute). Regular NYSE hours in ET with the full-closure holidays and 1 PM early closes listed in `lib/live/bell.ts` (display only; extend the lists each year). Label hidden on phones; no animation with reduced motion. While the regular market is closed, a small tag names the 23/5 extended session (`Pre-market` 4:00 to 9:30 ET, `After-hours` close to 8 PM, `Overnight` 9 PM to 4 AM into a session day; `PRE`/`AH`/`ON` on phones; `extOf()` in `bell.ts`, display only).
- **Today scorechip (header, after the bell):** the latest session's paper events from `pf.events` as small ringed pips: green check = bought, soft arrow = sold, muted cross = news veto, muted slash = cancelled (e.g. opened above the buy zone), muted dash = skipped. Hover lists every event with its reason (e.g. `Skipped AAPL (RSI2) · open risk cap`); click opens Portfolio details. Hidden when there are no events and under 420 px wide; a short pop when the counts change (none with reduced motion). `lib/live/tally.ts`, display only.
- **Caps bound (CC-31):** how often the shared portfolio caps bound over the last 5 sessions, from `pf.capBinds` (server `core/capbinds.ts`): per cap, signals it blocked (skipped orders, by the cap in `statusReason`) and fills it cut below the risk budget (`sizing.binding`). A small muted line under "What happened" in Portfolio details shows open risk cap and sleeve full plus any cap that blocked; the hover names every trade. The Today scorechip hover adds the same summary. **Skipped since:** the same line ends with how the cap-skipped signals moved from the skip day open to the latest stored close (`skipped since avg +0.5% (3 up, 2 down)`), and the hover lists each one (server `core/skiptrail.ts` from `lq_daily_bars`, sent as `pf.capBinds.trail`). Learning only: it never changes a cap or a rule. `lib/live/caps.ts`, display only.
- **Race chip (header, after the Today chip):** the paper portfolio's return since the start against the S&P 500 (SPY) and Nasdaq-100 (QQQ) closes, from `pf.returnPct` and `pf.benchmarks`: three runners on a short dashed track with a finish line, placed by return; LQUID is the larger dot, glowing green with a soft pulse while it leads, plain while it trails. Text `Ahead of S&P +0.8 pp` / `Behind S&P −0.3 pp` against the best index (gap only on portrait). Hover ranks all three; click opens Portfolio details. Hidden under 560 px; no motion with reduced motion. `lib/live/race.ts`, display only.
- **Earnings flag (cards, CC-31):** a small gold `E` countdown after the sector tag on Potential Buys and In Trades cards when that stock reports within 7 calendar days (`E today`, `E tmrw`, `E 3d`; `E0`/`E1`/`E3` on phones), from the stored Nasdaq earnings calendar (`pf.earningsAhead`, server `EarningsService.upcoming`, 8 days ahead). Today and tomorrow glow softly (none with reduced motion). Today's pre-market report drops at the 9:30 ET open, today's after-hours one at 8 PM ET. Hover: `Earnings Wed, Dec 9, after the close (Nasdaq calendar). Display only, no rule change.` Dates are as Nasdaq lists them; nothing is estimated. `lib/live/earn.ts`, display only.
- **At the open chip (header, before the Race chip):** the paper orders already placed and waiting for the morning open fill (pending trades): a small stack of up to 5 tickets in each desk's sleeve colour that deal in one after another, the count, and `at the open` (count only on portrait). Hover names every order by desk (`Double 7: BLK, BNY, ...`) and notes the shared caps may skip some. Gone once the open fill runs. Intraday ladder desks (`_1h`, `_4h`) are labelled by when they really fill (`next 4h bar`, `next 1h bar`; a mixed queue reads `pending` and the hover tags each desk), and pending trade cards use the same label (`fillWhen()`). No motion with reduced motion. `lib/live/queue.ts`, display only.
- **Desk leader crown:** a small gold crown above the tag pill of the desk doing best on its current open paper trades (same net open P&L / cost as the underglow, `deskHealth`), and before the name on the 2D grid cell. Shown only when that desk is up at least 0.05% with an open trade; no crown when every desk is flat or down. Ties go to the strategy id that sorts first. Hover: `Desk leader (paper): Double 7 +1.2% on 3 open trades · next: RSI2 +0.4%`. A pop when it moves, a slow glow; no motion with reduced motion. HTML overlay (no draw calls). `lib/live/leader.ts`, display only.
- **Skeptic badge (cards, CC-31):** a small shield tag after the sector/earnings tags on pending paper buys (In Trades `Pending` and Potential Buys order cards) when the skeptic logged VETO (`Veto`, red) or REDUCE (`Trim ×0.75`, amber) for that order; PASS shows nothing. Dashed and transparent while the skeptic is in shadow (recorded only, the order runs as placed); solid when enforced. `V`/`T` on phones. Hover: the first reason and what the verdict does. A stock queued under several strategies shows the strictest. From the order's stored `skeptic` field in `pf.pending`. `lib/live/skep.ts`, display only.
- **R runway (In Trades cards, CC-31):** a thin track along the bottom of an open paper trade's card: the left end is the stop (−1R), a small tick marks the entry (0R), the right end is the target (brighter green) or +1R when the strategy has no fixed target, and a dot sits at the latest price (green with a soft glow above the entry, rose below, muted near it; it slides when the price moves). Hover: `NVDA open +0.42R (paper): stop … · entry … · target … · price …, 58% of the way from stop to target.` From the position's stored `stop` / `target` in `pf.open`; nothing is estimated. Not shown on pending orders or on a stock held under several strategies (their stops differ). No motion with reduced motion. `lib/live/runway.ts`, display only.
- **Hot hand flame (In Trades cards, CC-31):** a small orange flame tag with the open R (`+0.8R`; flame only on portrait) on the one open paper trade furthest along its R runway, shown only from +0.5R so a flat or losing book has none. Same open R as the runway (stored stop); ties go to the symbol that sorts first. Soft flicker, off with reduced motion. `lib/live/hot.ts`, display only.
- **Power of Three chip (header, after the Race chip, CC-31):** today's `session_model@1.0.0` day at a glance. Three linked segments (Asia 18:00 to 01:00 CT, London 01:00 to 08:30, New York 08:30 to 15:00) fill with the clock; the live one glows. Then the current phase and how far through it (`London 86%`, `NY 40%`, `Done`; phase text hidden on portrait) and one ringed pip per instrument (`ES`, `NQ`) from the stored day read (`GET /api/lquid/session?days=1`, polled with the slow 5-minute load): green check = long entered, amber arrow (soft pulse) = London swept a side and New York is being watched, muted arrow/dash = short observed only or no setup, dashed dot = no read yet (the service reads from 08:30 CT). Hover gives each instrument's read in words. From 18:00 CT it shows the next day's Asia session; hidden on weekends and under 700 px; no motion with reduced motion. `lib/live/p3.ts`, display only (the session rules are untouched).
- Presentation only: nothing under `lib/floor/` may touch trading data beyond reading the payloads the page already loads.

## When you change UI

1. Read the nearest existing component and copy its classes.
2. Check three sizes: TV 1920x1080, tablet 1180x820, phone 390x844 (`scripts/lq shot tv,tabL,phone`).
3. Zero console errors; numbers agree between the lanes, desk bubbles and monitors.
4. Respect reduced motion. Keep the empty and loading states quiet.
5. Deploy with `scripts/lq client --fast`, look at it, report the time in Central Time.
