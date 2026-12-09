# News direction capture (record only) — `sentiment_dir@1.0.0`

**Purpose.** Record, forward only, how each headline reads for price *direction* (bullish / bearish / neutral) for the 250-stock universe and for the market as a whole. Later question: do long bullish stretches precede drops?

**Not a signal.** Nothing in strategies, signals, orders, the portfolio, the provisional watch or the news filter (`news_v1`) reads this table. A unit test asserts that the service imports no paper/strategy/portfolio code and that no trading file mentions it. No tuning: the rules are frozen for this version; a change is a new version that applies forward only.

## Sources (what works, what does not)

| Source | Use | Status 2026-12-03 |
|---|---|---|
| Nasdaq per-stock RSS (`nasdaq.com/feed/rssoutbound?symbol=`) | per-stock headlines, via the existing daily news job and its cache (`lq_news`) | **works**: 250 / 250 ok, 0 failed |
| Google News RSS (existing history backfill, paced, stops on 429) | extra per-stock headlines and ~45 days of history already cached | partial: 20 ok / 230 HTTP 429 in the last daily run; the paced backfill keeps filling it; we do not retry past a 429 |
| Yahoo Finance news | not used here | was **HTTP 429 on all 250** (cause: the Chrome-style User-Agent; the news layer has used the plain lquid UA since Dec 8, 2026, see MVP-PLAN). This capture is unchanged |
| SEC EDGAR filings | not scored (form-type titles, no headline) | works, excluded |
| Market feeds, one GET each, at most every 3 hours, 12 h back-off after a 429/403: MarketWatch Top Stories RSS and MarketWatch Markets RSS (`feeds.content.dowjones.io`), items older than 3 days are ignored as stale | the `MARKET` series | **works** (HTTP 200, fresh items). Tried and not used: CNBC RSS (HTTP 403 from the server), Nasdaq "Markets" RSS (timeouts from the server), MarketWatch MarketPulse and realtime-headlines (stale, items dated 2025), Yahoo RSS (404) |

No paid API, no key, no new per-stock request volume: the stock side re-reads headlines the news job already fetched and cached.

## Table: `lq_news_sentiment`

One row per headline per symbol (`MARKET` = market-wide). Unique on `(symbol, key)` where key = hash of source + url (or headline), so re-runs are idempotent.

| Field | Meaning |
|---|---|
| `symbol`, `headline`, `source`, `publisher`, `url` | raw |
| `publishedAt` | UTC |
| `firstSeenAt` | UTC, when LQUID first stored the headline; used for as-of roll-ups so late-arriving history never leaks into an earlier date |
| `score` (−1..1), `label`, `method`, `hits` | result, scorer version, and the rule ids that fired |
| `broad` | Nasdaq round-up tagged with more than 5 tickers: stored, not counted |
| `phase` | `forward` if first seen at or after `2026-12-03T17:30:00Z`, else `backfill` (history returned by the Google backfill and the first load of the cache). A forward test uses `phase = forward` only |

## Scorer (`core/sentiment.ts`)

Direction, not tone: an upgrade, a beat or a guidance raise points up; a downgrade, a probe, an offering or a bankruptcy points down; a "strong" word inside a neutral story does not. Each matching rule adds its weight (see the rule list in the file, weights −3 to +2), sum clamped to −3..+3, `score = sum / 3`. Bullish if sum ≥ +1, bearish if ≤ −1, else neutral. Neutral by rule: headlines ending in "?", law-firm solicitations, fund-position write-ups. Market headlines also use a short set of market rules (rally / sell-off, rate cuts / hikes, recession fears, jobless claims). It is crude on purpose; the point is a fixed, auditable, forward-recorded measure, not accuracy.

## Daily roll-up and streak (`sentiment_rollup@1.0.0`, computed on read, not stored)

Per symbol and UTC day of `publishedAt`: headline count, bullish / bearish / neutral, mean score, `net = (bull − bear) / n`. The same story from two outlets counts once per symbol and day; broad round-ups do not count. Trailing windows of **14 and 28 days**: headlines, news days, bullish days (net > 0), bullish share, mean score, and **streak** = consecutive most-recent *news days* with net > 0 (days with no headlines are skipped, not counted as breaks). `GET /api/lquid/sentiment?asof=YYYY-MM-DD[&full=1]` returns coverage, the market roll-up, the 15 longest 28-day streaks and (with `full=1`) every stock; `asof` also excludes rows first seen later, so a roll-up for a past date is reproducible.

## Schedule

`SchedulerService.tick` calls `SentimentService.tick` every 10 minutes; it is gated to one real pass per 3 hours (persisted in `lq_news_status` id `sentiment`). The nightly run also calls `capture` right after the news refresh and records coverage in the job summary. A pass = market feeds (2 GETs) + score whatever the news job stored since the last pass.

## Forward test (later, not now)

Use `phase = forward`, roll-ups as of each date, and a pre-registered question (e.g. 28-day streak ≥ N news days vs. the next 5-session return versus all other stock-days). Decide N and the horizon before looking. Needs several weeks of forward rows before it means anything; until then this is data collection only.

## Known limits

Nasdaq's per-stock feed carries about the last 10–20 items, so quiet stocks may have no headline for several days; the streak skips news-less days for that reason. Headlines are scored independently of price, so a headline that reports a move ("shares surge") is a description, not a prediction; that is one of the things the later test can check.
