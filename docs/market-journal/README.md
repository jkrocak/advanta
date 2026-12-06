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

## LQUID
- Signals, fills, exits, anything a strategy did (facts only).
```

Rules:

- Real values only, taken from the journal entry for that day or from a cited source. If something is unknown, say so.
- Supported Markdown: `#` to `###` headings, paragraphs, `-` and `1.` lists, `>` quotes, `**bold**`, `*italic*`, `` `code` ``, and `[text](https://…)` links (http and https only). Raw HTML is shown as text, never run.
- Keep it under about 400 words. Do not edit past days except to fix an error, and note the fix.
- Record only: nothing in this folder feeds trading.
