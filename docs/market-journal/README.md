# Market journal narratives

One Markdown file per day, named `YYYY-MM-DD.md` (the ET calendar date), in this folder. The Journal page (`/journal`) shows it under that day. The API reads it from the live checkout (`GET /api/lquid/journal/<date>`), so a new or edited file shows up without a deploy. It does need to be in the checkout that `~/lquid-active` points at (normally `~/projects/advanta`).

The numbers for each day come from the `journal_snapshot` job (`lq_market_journal` in MongoDB; see [docs/JOBS.md](../JOBS.md)). The narrative is the words around them: what happened, why it mattered, what to compare later.

## Format

```markdown
# Sat Dec 5, 2026: extreme fear in crypto, equities closed

**Mood:** one line (for example "risk-off, crypto capitulation watch").

## What moved
- S&P 500 ..., Nasdaq-100 ..., VIX ...
- NVDA / AI names: ...
- BTC ..., crypto Fear & Greed 8 (Extreme Fear)

## Why (the story)
Two to five sentences. Name the sources, for example ([MarketWatch](https://www.marketwatch.com/...)).

## Barometer
- Compared with the extremes so far: ...
- What to watch next: ...

## lquid
- Signals, fills, exits, anything a strategy did (facts only).
- Write the brand lowercase, `lquid`, in visible copy (Jeremy, Dec 7, 2026).
```

Rules:

- Real values only, taken from the journal entry for that day or from a cited source. If something is unknown, say so.
- Supported Markdown: `#` to `###` headings, paragraphs, `-` and `1.` lists, `>` quotes, `**bold**`, `*italic*`, `` `code` ``, and `[text](https://…)` links (http and https only). Raw HTML is shown as text, never run.
- Keep it under about 400 words. Do not edit past days except to fix an error, and note the fix.
- Record only: nothing in this folder feeds trading.

## Bitcoin halving cycle (watch only)

The Journal page also has a **Bitcoin halving cycle** panel (Jeremy, Dec 5, 2026). It is **watch only**. LQUID trades stocks, and no strategy, paper account, order or signal uses it. Code: `server/src/lquid/journal/halving.*`, `client/src/components/journal/HalvingPanel.vue`. API: `GET /api/lquid/halving`. Data: `lq_halving`.

- **Next halving:** block 1,050,000. Each day the `halving_estimate` job (dedupe `halving:<UTC date>`) estimates it from the chain tip and the average block time over the last 2,016 blocks. It uses mempool.space and falls back to blockstream.info; both are free and need no key. Every day's estimate is kept (`estimate:<date>`).
- **Reference marks:** the dates 500 days before and 500 days after each halving, plus a countdown and where today sits in the cycle (days since the last halving, % of the way to the next one).
- **Past halvings:** blocks 210,000 (2012-11-28), 420,000 (2016-07-09), 630,000 (2020-05-11) and 840,000 (2024-04-20). Dates are the UTC date of each block, checked once against the block's own timestamp (`verify`).
- **Past cycles:** the BTC close at −500 d, at the halving and at +500 d, from Yahoo BTC-USD daily data, which starts on 2014-09-17. **Informational: not traded, not used to tune.** A mark that the data does not cover is reported as not covered.
- **Journal tags:** halving days and the ±500-day marks get a tag (for example `halving −500 d`). Marks for the next halving say `(estimated)` and move with the estimate. Each snapshot day also stores a `halving` countdown block.
