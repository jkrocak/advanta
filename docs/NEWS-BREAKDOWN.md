# AI read of the news (LQ-16)

What today's news likely means for our stocks, written by AI from the news LQUID already collects. **Display only:** it never places, blocks, resizes or ranks a trade, and nothing in trading reads it.

## When it runs

- Market days only (the same session calendar as trading), at 8:45 ET (before the open), 10:30, 12:30 and 14:30 ET.
- A slot more than 90 minutes old is skipped (no catch-up after a long outage). A failed slot is tried once more 15 minutes later.
- It runs on its own: there is no button to press on the floor. (The API still takes a manual request, below, at most one every 10 minutes.)
- Switches: `LQUID_NEWS_AI=off` stops it; `LQUID_NEWS_AI_MODEL` picks the model (default `claude-sonnet-5-5`). It needs `ANTHROPIC_API_KEY` in `server/.env` (the owner adds it); without the key the panel says it is not set up and nothing runs.

## What it reads

- Market-wide stories from the market-news collector (last 24 h, `lq_market_news`), and up to 3 recent headlines per stock we hold or are about to buy (last 48 h, the news layer), with advice stories and single-company price moves left out, each story once, at most 90. Since 1.1.0 the big moves in crypto, oil, gas, metals, currencies, rates and bonds are kept for the AI as events (`isBroadMove` in `core/market-news.ts`), though the ribbon itself still leaves price-move stories out.
- "Our stocks": open positions (In trade), pending buy orders and live likely/confirmed signals (Watching), with their names and sectors.

## What it writes

One record per run in `lq_news_breakdowns` (append-only; every read is kept for a later accuracy check). Each holds the stories it was given (headline, source, link, time), the AI's themes after checking, the model, the version (`news_breakdown@1.1.0`; 1.0.0 before Dec 30, 2026) and the check notes. A failed run is stored as an error row.

Each theme: a title, what happened, the likely chain of effects, and the companies, sectors or regions likely to move, each with a direction (up / down), a confidence (low / medium / high), a one-line why and the stories it rests on.

**The title is the meaning, not the headline (1.1.0).** It names the event and who it likely helps or hurts, with no numbers, for example "Military action abroad could lift orders for missile makers" or "Proposed oil limits could raise diesel costs for truckers". The AI is asked to look past the obvious, across the whole market: military action → defence suppliers, energy, shipping; an oil-production rule → gasoline and diesel → refiners, airlines, truckers; a big Bitcoin drop → miners, exchanges, companies holding bitcoin, risk appetite; rates, tariffs and sanctions the same way. It may name any US-listed company, not only ours. At most 8 themes, the most consequential first.

## How claims are kept to the stories

- The AI is told to use only the stories given, to cite story ids for every theme and effect, and to label the chain as expectation, not fact. It answers through a fixed tool schema.
- On our side (`checkBreakdown` in `server/src/lquid/core/news-breakdown.ts`): story ids that don't exist are dropped; an effect or theme with no real story behind it is dropped; a "what happened" that states a number not in its cited headlines is replaced by the lead headline itself (shown as "the headline itself"); a title that does is replaced by the lead headline followed by who is likely to move ("Fed holds rates steady → Homebuilders ▼, Regional banks ▲", `meaningLine`), so the line still carries a meaning. The notes count what was dropped or replaced.

## On the floor

- The ribbon: one line per theme tagged "AI read", arriving on their own as each read is written (reads older than 20 hours stay off the ribbon). The line is the meaning; after it, who is likely to move, the surest two ("Missile makers ▲, LMT ▲"), how many stories and when. Lines that touch a stock we hold or watch lead the ribbon, flagged In trade / Watching, in that stock's expected direction. No button (removed Dec 30, 2026).
- Tapping a line opens the panel (at that theme): the summary, then each theme with what happened, the chain, who is likely to move, our stocks first, and the stories behind it as links. A selector opens earlier reads. Esc, ✕ or a tap outside closes it.

## API

- `GET /api/lquid/news/breakdown?held=A,B&watched=C&id=<run>`: the latest read (or the one asked for), matched to the given stocks, plus the last 30 runs.
- `POST /api/lquid/news/breakdown/run`: ask for a read now (refused without the key, while one is running, or within 10 minutes of the last manual one).

Code: `server/src/lquid/core/news-breakdown.ts` (pure: slots, story choice, prompt, checks, matching), `server/src/lquid/news-breakdown.service.ts`, `client/src/lib/floor/newsBreakdown.ts`, `client/src/components/live/NewsBreakdownPanel.vue`.

Left for later: the accuracy check (did the named stocks move the way the read said).
