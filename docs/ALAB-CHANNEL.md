# ALAB channel ladder: alab_channel@2.0.0 (paper only)

The ALAB-only channel strategy, one package of two ladders: small 4-hour trades plus bigger daily trades inside the
sideways channel ALAB has been in since Nov 5, 2026. No stop loss (Jeremy is happy to hold ALAB long term).

- **2.0.0 (active):** Jeremy, Wed Dec 16, 2026, 3:03 PM CT: "multiple levels and four of them look at the daily and four
  of them look at the four hour ... put it all together into one package ... get it ready for tomorrow." Replaced 1.0.0
  before the first forward session.
- **1.0.0 (history, never active in trading):** Jeremy, 2:23 PM CT, the daily ladder alone (section at the end). It went
  live at 2:56 PM CT but never traded: its first session would have been Dec 17. Its code stays (`core/alab-channel.ts`).

## Trading-logic record (CLAUDE.md hard rule 3)

- **Reason:** Jeremy asked for an ALAB channel test (v2: capture the intraday swings too).
- **Goal:** see how much of ALAB's sideways action laddering can capture in forward paper trading.
- **Exit:** retire the sleeve if the channel breaks down for good or Jeremy ends the test:
  `POST /api/lquid/lifecycle/tier` with `{ "family": "alab_channel", "tier": "retired", "reason": "..." }` (audit-logged).
  Retired = no new buys in either layer; shares already held keep selling by their own rules.
- **Nothing else changes:** no other strategy, cap, universe entry or portfolio rule.

Levels were fixed from the channel's structure on Dec 16, 2026 and locked. Nothing was tuned on past results and no
historical simulation was run. Judged only by forward paper trading, from **Dec 17, 2026** (`forwardFrom`). Any change
ships as a new version in its own sleeve.

## The channel (ALAB daily bars, Yahoo, read Dec 16, 2026)

- Before: peak 499.48 on Jun 30, 2026; fell in steps from about 400 (Oct 6 high 401.74) to 177.61 on Nov 5.
- **Upper bound 240** (Nov 11 high 237.76, Nov 19 high 240.05, Dec 1 high 232.45). **Lower bound 175** (Nov 5 low 177.61,
  Nov 20 low 176.78, Dec 11 low 174.36; Nov 25 wicked to 167.14 but closed at 190.34). **Midline 207.5.** Horizontal.
- Typical swing about 55 to 65 dollars; average daily range in the channel about 18.6 dollars (9%). Dec 16 close 209.16.

## Rules (2.0.0, as built)

**Stake.** X = 15% of portfolio equity (the one-stock cap), fixed in dollars when the first buy of a cycle fills. Half for
each layer; each layer has 4 slices of 25% of its half = **12.5% of X**, about $187.50 at $10,000. A **cycle** runs from
the sleeve's first buy to the moment it holds no shares in either layer; then X resets.

**Daily layer (bigger swings)** — v1's ladder on this layer's own shares, on ALAB's completed daily bar:

| | Level | Size |
|---|---|---|
| D1 / D2 / D3 / D4 | buy when the day trades at or below 205 / 195 / 185 / 175 | 12.5% of X each |
| S1 / S2 / S3 | sell at or above 218 / 229 / 240 | one selling unit |
| S4 | sell at or above 250 | everything left in this layer |

Fills at the level, or at the open if it gaps through. Selling unit = this layer's shares bought ÷ its buys filled; the
sell that brings its sells up to its buys, or S4, sells the rest. Same-session rule: a session that touches an unfilled
daily buy and sell level fills the buys and sells nothing. The ladder resets when this layer is flat.

**4-hour layer (smaller swings)** — on lquid's 4-hour bars:

| Slice | Buys on a 4-hour close at or below | Sells its own shares on a 4-hour close at or above |
|---|---|---|
| H1 / H2 / H3 / H4 | 210 / 200 / 190 / 180 (fill at that close) | its buy close + 4.5%, or 240 if lower |

Each slice holds one buy at a time and can buy again after it sells. The layers keep their own shares: neither sells the
other's.

**Both layers.** A daily close under 175 pauses every new buy in both layers and holds (no selling) until a daily close
back at or above 175. Long only, ALAB only, no stop loss, no trailing or time stop. 5 bp cost per side.

## Sizing: fractional shares

**Fractional shares, rounded down to 4 decimals.** lquid's paper engine supports them for these orders: positions,
orders and ledger rows store shares as plain numbers, cash moves by shares × price, and the session model's sleeve in the
same shared portfolio has traded fractional units since Dec 9. Whole shares would not work here: a $187.50 slice buys
0 shares of a $200 stock (1 share would be about 107% of the slice). A slice the caps leave under **$10** of room is
skipped and logged (the session model's floor). The fractional amount shows as e.g. "0.9417 sh".

Each slice is sized by its dollars (there is no stop), still limited by the portfolio's per-trade (5%), strategy (20%),
cash-floor / deployed (80%) and one-stock (15%) caps, read from portfolio_alloc@1.0.0 and never changed
(`sizeSlice` in `core/alab-channel-v2.ts`). The risk-per-trade and open-risk limits need a stop and do not apply; the
sleeve's open risk counts 0. A drawdown pause blocks new buys (sells continue). A slice a cap blocks is also a
"not taken" (skipped) order.

## How it runs

- **Daily layer: the nightly job,** step 2b of each session in `PaperService.portfolioDay` (after the open fills, before
  the mark to market, same transaction). It also sets the below / above flags from the close.
- **4-hour layer: the market-hours intraday job** (`IntradayService.processLadderLocked`, every hour on weekdays), after
  the 1h / 4h range sleeves and before the portfolio marks, in the same portfolio lock and transaction:
  `PaperService.alab4hPass` steps each completed ALAB 4-hour bar not yet processed (from Dec 17 on).
- **One position per cycle** for both layers together: shares grow with buys and shrink with sales (each sale keeps its
  own P&L in `partials`, tagged `4h H1`, `daily S2`, ...); it closes when the cycle sells out (P&L in dollars, `r` empty:
  no stop means no 1R).
- **State:** on the portfolio account (`sleeveState.alab_channel`, version 2.0.0; a stored state of any other version
  starts fresh).
- **Log:** `lq_alab_channel` (append-only), tagged by layer and slice: every fill (date, cycle, layer, slice, level,
  price, shares, dollars, version), skip and reason, state change (below entered / cleared, above 240, cycle start /
  complete with its totals, daily-layer reset) and a daily row (close, shares, average cost, value, P&L, the daily
  ladder and the 4-hour slices).
- **Registry:** family `alab_channel`, active and pinned (the Friday review never moves it; no desk slot; no bench).
- **App:** Strategies (How it works: the channel drawn and the ladder now, with both layers; Trades; Money and positions;
  Exact rules), the Performance view (dollars and closed cycles, no R), and the floor's Trade Rail / In trades with code
  ALCH. `GET /api/lquid/alab-channel` is the read-only view.

## Mechanics changes and interpretations (2.0.0)

1. **4-hour bars are lquid's own:** two per session, 09:30–13:30 ET and 13:30–16:00 ET (the last is 2.5 hours), built
   from the stored Yahoo 1-hour regular-session bars, as the range_reversion_4h sleeve uses. A bar counts once its last
   hour is complete; the intraday job runs about 2 minutes after each hour, so the slices are checked at about 13:32 and
   16:02 ET.
2. **A slice never re-buys on the bar it sold.** Example: H1 bought at a 199 close targets 207.96; a 208.50 close sells it,
   and 208.50 is still under H1's 210. Selling and re-buying at the same close would only pay two costs. It can buy again
   from the next 4-hour bar.
3. **Sells before buys** within a 4-hour bar (different slices can sell and buy on the same bar).
4. **The 4.5% is measured from the slice's buy close** (before the 5 bp cost), and the 240 cap applies to that target.
5. **The below-175 pause comes from the nightly's daily close** and holds both layers until a daily close at or above 175.
   The 4-hour layer reads the last nightly flag, so the 13:30 ET bar of the next session already sees it.
6. **Cycle and X:** one cycle for the sleeve (both layers). The daily ladder resets when the daily layer is flat; the
   cycle ends only when both layers are flat.
7. **Daily layer** as 1.0.0 except fractional shares and the 12.5% slice; its rules are otherwise unchanged (daily bars,
   fill at the level or the open, same-session rule).

## 1.0.0 (history)

Daily ladder only: X = 15% of equity; buys of 25% of X at 205 / 195 / 185 / 175; sells at 218 / 229 / 240 and 250 (the
rest); same pause, same-session rule and selling unit; whole shares. Put live Dec 16 2:56 PM CT; replaced by 2.0.0 at
Jeremy's request before its first forward session, so it never traded. The rules as written then: the git history of
this file (commit 51c6afe).

## Related idea (note only)

A volume-profile shelf ladder (two ladders on stacked high-volume shelves, no stop, a runner on a breakout) is noted in
[strategy-scouting.md](strategy-scouting.md#ideas-from-jeremy-notes-only-not-queued-not-built). Jeremy wants to see how
this channel ladder does first; the two might be combined later.
