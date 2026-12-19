# Lemon filter: a 3-part pre-trade fact-check (roadmap idea, not built)

**Status: documentation only.** Noted Dec 19, 2026 from Jeremy (relayed by Captian). Nothing is built, queued or changed.
No app code, strategy, cap or portfolio rule depends on this note. When Jeremy is ready to circle back, it becomes a spec
with a reason, goal and exit (CLAUDE.md hard rule 3) and a Helix ticket.

## The idea

Don't try to predict the #1 winner, and don't curve-fit strategy parameters. Let the locked strategies fire their
candidate triggers as they do now, then run each candidate through a pre-trade fact-check that throws out the obvious
losers. The mindset is a used-car inspection: not "which car is best" but "is this one a lemon".

## The three parts

1. **Strategy:** the locked strategies trigger candidate signals as usual. Their rules don't change.
2. **News:** a catalyst check, "why is it moving, or why is it on sale?" Tell a broad pullback (the market or the sector
   is down) apart from real damage to the company, such as a guidance cut, dilution (an offering) or accounting problems.
3. **Company metrics:** a business-quality inspection.
   - ROIC and its 10-year trend, compared with the cost of capital.
   - Return on the newest capital (is new money earning as much as the old?).
   - Free cash flow compared with net income (are the earnings backed by cash?).
   - Debt and leverage health.
   - Basic valuation sanity.
   - **Weighted by the trade's timeframe:** heavier for swing trades; for short holds only a simple veto of fragile junk.

## Validation principle (when it is built)

Shadow-track **both** the accepted and the rejected triggers in forward paper trading, so we can check from real results
that the filter removes losers rather than throwing out winners. Forward only, like everything in lquid: no backtest
decides it.

## What already exists that it would build on (checked Dec 19, 2026)

- **Part 2 has a start:** the skeptic pre-trade check ([SKEPTIC.md](SKEPTIC.md)) already judges new orders against fresh
  bad news and runs in SHADOW (logs, changes nothing). The news layer ([LQUID-NEWS-SENTIMENT.md](LQUID-NEWS-SENTIMENT.md))
  already scores offerings, probes, downgrades and guidance moves by direction, from Google News and SEC EDGAR.
- **The validation side has a start:** strategy variants ([STRATEGY-VARIANTS.md](STRATEGY-VARIANTS.md)) already measure
  what the skeptic would have done to flagged buys, against what the trades did. Skipped buys
  ([SKIPPED-BUYS.md](SKIPPED-BUYS.md), LQ-6) already follows buys the portfolio did not take, 1 / 5 / 10 sessions on,
  against the buys it filled: the same shape as "rejected vs accepted triggers".
- **Part 3 is new ground:** lquid has no fundamentals feed today (daily and intraday price bars, news and EDGAR filings
  for the news layer only; see the scouting criteria in [strategy-scouting.md](strategy-scouting.md)). ROIC history, free
  cash flow, net income and debt would need a data source, which is a decision for Jeremy when this comes back.
