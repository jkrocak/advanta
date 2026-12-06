# STRATEGY VARIANTS: learn from the skeptic, do not exclude (variants_v1@1.0.0)

Paper only. Added Dec 6, 2026 (Jeremy's direction). **Display and measurement only:** nothing here places, sizes, blocks or changes a trade ([CLAUDE.md](../CLAUDE.md) hard rule 3 is not triggered). Code is read-only and a test enforces that.

## The idea

- One **parent strategy** (the strategy's own rules) keeps making its own buys. The skeptic ([SKEPTIC.md](SKEPTIC.md)) runs in **Shadow** by default, so a flagged buy is still taken. That is the default arm.
- A flagged buy (REDUCE or VETO) is a **branch point**. We track what a few **variants** of the same buy would have done. No new standalone strategies.
- Shallow tree: **All strategies** -> **parent strategy** -> **variant** -> **flagged trades**. Passed buys are the baseline.

## The variants (three, all computed after the fact from daily bars)

| Arm | Rule |
|-----|------|
| **Take now** (default) | Buy as the strategy said: the real fill, else the next open. |
| **Wait for a signal** | Do not buy yet. Buy at the next open after the first session close that is **above the prior day's high**, or when the **skeptic re-run says PASS** at that close. Give up after **5 sessions** (nothing bought, scores 0). |
| **Skeptic size** | What the skeptic would have done: take-now result times its multiplier (VETO = 0). |

"Wait" covers Jeremy's "put it on the list and wait for the news to flip or the stock to give a signal". The news half is **cleared** = the skeptic re-run no longer sees a red flag (the bad headline aged out or no new one, no earnings in the window, price no longer in free fall). A true "positive news flip" needs sentiment scoring on the signal; that is a later step if this shows promise.

## Watchlist

Every flagged buy that is still pending, or whose wait arm has not triggered or expired, is on the **Variants** tab watchlist with its reason, state ("waiting, 3 sessions left", "triggered, buys at next open") and the trigger.

## How it is scored

- Result after **1, 3, 5 or 10 sessions** from the take-now entry. **All arms are measured to the same end date**, as a return on the capital the order was given. An arm not in the market on that date scores 0 (cash). This keeps "wait" honest: waiting that misses a rebound shows as a loss against take-now.
- Per variant: n, mean return, % positive, **paired difference vs take-now** (mean and t-stat), and for wait: bought / gave up / still waiting.
- No look-ahead: bars after the decision are used only to score, never to decide (test-covered).
- Rows with no logged verdict (orders from before the skeptic existed, e.g. the NVDA buy) are **replayed** read-only as of their decision time and labelled `replay`. They use the news stored now, so late-stored items are included. Orders still pending show a `preview`.

## When is the evidence enough (promotion rule)

A variant is **candidate** only when, at the **5-session** horizon, at least **20 flagged buys** have results for both it and take-now **and** the paired difference is positive with **t >= 2**. `worse` is the mirror (t <= -2). Under 20 it says `collecting n/20`. Between, `no clear edge`. Nothing promotes itself: **Jeremy decides** any move from Shadow to On, or making a variant the default, with a stated reason, goal and exit (CLAUDE.md rule 3). Three variants and four horizons means a lucky result is possible; a candidate should hold again on the next 20 before it is trusted.

## Where

- Core (pure): `server/src/lquid/core/variants.ts`; service `variants.service.ts`; `GET /api/lquid/variants` (login, read-only, cached 5 min).
- UI: **Trades -> Variants**: horizon chips, watchlist, an All-strategies card and one per parent strategy; tap a card for the variant rows, tap a variant for the flagged trades and what that variant did on each.
- Tests: `core/variants.spec.ts` (arms, same-end-date scoring, look-ahead, evidence rule, no write calls and no trading-engine imports).

## Exit

Pure display. To remove: revert the merge (named in DEPLOY-NOTES) and `scripts/lq deploy --fast`; or just ignore the tab. No collection was added.

## Not in this first pass (ideas, in order)

1. A reduced-size-then-add arm; a stop-aware arm (use the strategy's own stop and target instead of fixed horizons for range_reversion).
2. Positive-news-flip trigger from the sentiment layer.
3. Persisting the watchlist triggers as journal rows if the live view is not enough.
