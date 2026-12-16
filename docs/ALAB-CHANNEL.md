# ALAB channel ladder: alab_channel@1.0.0 (paper only)

Requested by Jeremy, Wed Dec 16, 2026, 2:23 PM CT. A strategy for ALAB only that trades the sideways channel it has
been in since Nov 5, 2026: scale in with 25% tranches on dips, scale out in tranches on rallies, no stop loss (Jeremy is
happy to hold ALAB long term).

## Trading-logic record (CLAUDE.md hard rule 3)

- **Reason:** Jeremy asked for an ALAB channel test.
- **Goal:** see whether laddering a channel Jeremy identifies works in forward paper trading.
- **Exit:** retire the sleeve if the channel breaks down for good or Jeremy ends the test. How:
  `POST /api/lquid/lifecycle/tier` with `{ "family": "alab_channel", "tier": "retired", "reason": "..." }` (audit-logged).
  Retired = no new buys; shares already held keep selling at the ladder's sell levels (there is no stop to exit on).
- **Nothing else changes:** no other strategy, cap, universe entry or portfolio rule.

Levels were fixed from the channel's structure on Dec 16, 2026 and locked. Nothing was tuned on past results and no
historical simulation was run. Judge it only by forward paper trading. Any change to a level or rule ships as a new
version (alab_channel@1.1.0) in its own sleeve; 1.0.0 stays as it is.

## The channel (ALAB daily bars, Yahoo, read Dec 16, 2026)

- Before: peak 499.48 on Jun 30, 2026; fell in steps from about 400 (Oct 6 high 401.74) to 177.61 on Nov 5.
- **Upper bound 240** (Nov 11 high 237.76, Nov 19 high 240.05, Dec 1 high 232.45). **Lower bound 175** (Nov 5 low 177.61,
  Nov 20 low 176.78, Dec 11 low 174.36; Nov 25 wicked to 167.14 but closed at 190.34). **Midline 207.5.** Horizontal.
- Typical swing about 55 to 65 dollars; average daily range in the channel about 18.6 dollars (9%). Dec 16 close 209.16.

## Rules (as built)

| | Level | Size |
|---|---|---|
| B1 / B2 / B3 / B4 | buy at or below 205 / 195 / 185 / 175 | 25% of X each |
| S1 / S2 / S3 | sell at or above 218 / 229 / 240 | one selling unit |
| S4 | sell at or above 250 | everything left |

- **X** = 15% of portfolio equity (the one-stock cap), fixed in dollars when a cycle's first buy fills. Tranche = 25% of X,
  whole shares rounded down.
- **Fills:** each tranche once per cycle, in order; a session that trades through several levels fills each. Buys fill at
  the level or at the open if it opens below; sells at the level or at the open if it opens above. 5 bp cost per side.
- **Below the channel:** a daily close under 175. Then no new buys, hold, no selling. Adding resumes after a daily close
  back at or above 175.
- **Selling unit** = shares bought in the cycle ÷ buys filled in the cycle (rounded down). The sell that brings the sells
  filled up to the buys filled, or S4, sells everything left.
- **Same session:** if a session touches an unfilled buy level and an unfilled sell level, the buys fill and nothing is
  sold that session (logged); sells can fill from the next session.
- **Re-entry:** a cycle ends when shares are back to zero after at least one buy; the ladders reset and the next touch of
  205 or lower starts a new cycle with a new X. No buying a breakout.
- **No stop loss,** no trailing stop, no time stop.

## Sizing without a stop

The portfolio allocator sizes by risk to the stop and rejects a missing stop. This sleeve sizes each tranche by its
dollars (25% of X) instead, still limited by the portfolio's per-trade (5%), strategy (20%), cash-floor / deployed (80%)
and one-stock (15%) caps, read from portfolio_alloc@1.0.0 and never changed (`sizeTranche` in
`server/src/lquid/core/alab-channel.ts`). The risk-per-trade and open-risk limits need a stop and do not apply; this
sleeve's open risk counts as 0 toward the 4% open-risk cap. A drawdown pause blocks new tranche buys (sells continue).
A tranche a cap shrinks or blocks is logged with the reason; a blocked one is also a "not taken" (skipped) order.

## How it runs

- **Where:** a sleeve of the shared portfolio (`SLEEVES` in `paper.service.ts`), run by the nightly job: step 2b of each
  session in `PaperService.portfolioDay`, after the open fills and before the mark to market, inside the same transaction.
  No new scheduler job. Daily bars (spec section 10): a buy level is touched when the day's low is at or below it, a sell
  level when the day's high is at or above it.
- **Forward only:** the first session it may trade is Dec 17, 2026. It is evaluated only on sessions the nightly processes
  after it is live; earlier sessions are never back-filled.
- **One position per cycle:** shares grow with buys and shrink with sells (`partials`, each with its own P&L); average
  cost; the position closes when the cycle sells out (P&L in dollars, `r` empty: no stop means no 1R).
- **State:** the ladder lives on the portfolio account (`sleeveState.alab_channel`).
- **Log (spec section 12):** `lq_alab_channel` (append-only): every fill (date, cycle, tranche, level, fill price, shares,
  dollars, version), every skip and its reason, state changes (below entered / cleared with the close, above 240, cycle
  start, cycle complete with bought, sold, realized and days held) and a daily row (close, shares, average cost, value,
  unrealized and realized P&L, tranches filled). Ledger rows and orders carry the version.
- **Registry:** the `alab_channel` family is in the tier registry, **active and pinned**: the Friday lifecycle review
  reports it but never moves it, and it never takes one of the floor's desk slots. It cannot be put on the bench.
- **App:** Strategies (How it works: the channel drawn with the locked levels and the ladder now; Trades; Money and
  positions; Exact rules), the Performance view (dollars and closed cycles, no R), and the floor like the newer
  strategies: its open ALAB position rides the Trade Rail and the In trades list with code ALCH (no desk on the older
  baked floors, like the session model). `GET /api/lquid/alab-channel` is the read-only view.

## Interpretations (where the spec left room)

1. Daily bars in the nightly, not intraday checks: the app's intraday price checks are built for signal strategies, and
   the spec allows daily bars. A level touched during the day is filled at the level that night.
2. The same-session rule counts a buy level as touched even when that buy could not fill (no room, below the channel).
3. If a buy fills after some sells in the same cycle (for example B1, B2, S1, then B3), the sells already filled stay
   filled and the selling unit is recomputed from all shares bought in the cycle.
4. "Below the channel" is set by the close, so a tranche touched during the session that closes under 175 still fills.
5. "Breakout above 240" is logged on a daily close above 240.
6. At $10,000 equity a tranche is about $375, so 1 or 2 ALAB shares at about $200 (whole shares, per the spec).

## Related idea (note only)

A volume-profile shelf ladder (two ladders on stacked high-volume shelves, no stop, a runner on a breakout) is noted in
[strategy-scouting.md](strategy-scouting.md#ideas-from-jeremy-notes-only-not-queued-not-built). Jeremy wants to see how
this channel ladder does first; the two might be combined later.
