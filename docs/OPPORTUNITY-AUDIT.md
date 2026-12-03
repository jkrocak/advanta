# Are there really no close strategies? (opportunity audit, 2026-12-03)

Jeremy (t2335u): "I see a few that are 9 out of 10 for Cipher 1.1… fairly new stocks, less than 1 year… I have to believe there's some type of strategy that can look at some type of opportunity here… I feel like we're focusing on something that maybe isn't realistic."

This is an honest review. It uses forward data from the lock date (2026-12-02 close) for the near-miss counts. The one exception is the firing-rate table in section 3: a counts-only replay (no trades, no P&L, no parameter search), the same kind the MVP plan already used once per rule set. No rule was changed because of anything here.

## 1. The three Cipher 1.1 "9/10" stocks

| Stock | History | Read quality | What is actually missing |
|---|---|---|---|
| **CRWV** (CoreWeave) | **1.7 years** (IPO 2025-03-28) | **Low confidence.** Under the 2-year line for the 3-year volume shelf. The monthly WaveTrend is skipped (22 of 40 months). | The trigger. The wave **already crossed up on 2026-11-30**, and that day was a full Cipher 1.1 match. It came before the forward start, so it was never traded. |
| **RDDT** (Reddit) | **2.7 years** (IPO 2024-03-21) | Confident shelf (≥ 2 years). The **monthly leg is skipped** under the documented rule (34 of 40 months), so it is a 2-timeframe read, not 3. | The trigger. The wave **already crossed up on 2026-11-24**, but the weekly wave was still bearish that day, so it did not match. |
| **LCID** (Lucid) | 6.2 years | Full read (monthly, weekly, daily). | The trigger. The wave **already crossed up on 2026-11-30**, a full match before the forward start. |

**What this means:**
- **Only one of the three is a young stock.** CRWV is 1.7 years old. RDDT is 2.7 and LCID is 6.2, not under a year.
  - The screener's chart shows the last ~1 year of bars, which may be why they looked new.
- **None of the three is about to signal.** "9/10" meant every condition was met except "a second green dot **today**". For all three, that dot had already printed 2–5 sessions earlier. The next dot needs a fresh dip and cross, which usually takes weeks.
  - The 9/10 was a stale state, not a near miss. The count also included the shelf row, which is scored and always "passes", and the monthly row, which "passes" when it is skipped.
- **Indicator history (weekly WaveTrend, shelf anchor, 3-year lookback):**
  - Weekly WaveTrend needs about 31 weekly bars to warm up. All three have enough (89+ weeks).
  - Monthly WaveTrend needs 40 months. Only LCID has that.
  - The 3-year shelf anchor is cut to the full history when a stock is younger than 3 years. Under 2 years it is flagged low confidence.

**Changes made:**
- **history_gate@1.0.0:** a Cipher-family signal (v1.0 and v1.1) on a stock with **under 2 years** of history is recorded as **vetoed ("low confidence")** and never traded.
  - The rule outputs themselves are unchanged. It works like the news veto.
  - Today it affects CRWV and SNDK (1.8 years).
- **Screener:**
  - Shows a visible **<2y** flag on those stocks.
  - Never picks a low-confidence read as the "closest" strategy.
  - In the detail sheet, the Cipher rows are labelled "low confidence: never traded".
- **Condition counts:**
  - The scored shelf row and rule-skipped rows (monthly under 40 months) no longer count as conditions. Cipher 1.1 now reads LCID 8/9, RDDT 7/8, CRWV 7/8 (low confidence).
  - The trigger row now says where the wave stands, e.g. "already crossed up on 2026-11-30 (2 sessions ago); the next dot needs a new dip first".
- **Not changed:**
  - RDDT and other 2–3.3-year stocks (GEV, ALAB, NBIS) are confident by the 2-year rule but have no monthly leg.
  - Whether to raise the gate to 40 months (a full 3-timeframe read) is **Jeremy's call**. It would ship as history_gate@1.1.0, forward only.

## 2. Within one condition of a signal (forward data: the 2026-12-02 close, the only logged session so far)

| Strategy | Conditions | Signals | Within 1 | What the missing one is |
|---|---|---|---|---|
| pullback_rsi2 | 3 | 0 | 140 | RSI(2) under 5 (138). The lowest RSI(2) above the 200-day was 7.9 (HCA) |
| base_breakout | 6 | 0 | 4 | The close above the pivot (2), breakout volume (2) |
| pead | 5 | 0 | 8 | "Reaction window ends today" (5): the report is weeks old, so these are not near |
| cipher_confluence 1.0 | 7–8 | 0 | 3 | Second green dot today (all 3: LCID, RDDT, CRWV, see above) |
| range_reversion | 9 | 0 | 7 | Oscillation (3), floor intact (2), earnings blackout (1) |
| cipher_confluence 1.1 | 8–9 | 0 | 3 (1 low confidence) | Second green dot today |
| double7_pullback (new) | 3 | 3 matches (DAL, HCA, WMT) | 144 | Not live until the 12-03 close |
| high52_momentum (new) | 3 | 8 matches (AMGN, DIS, MSI, PG, PTC, REGN, SBUX, TGT) | 241 | Not live until the 12-03 close |

**Reading it honestly:**
- **"Within 1" is a poor gauge.** The missing condition is almost always the **trigger itself** (an RSI(2) under 5, a close above the pivot, a dot today, a new high), not a filter. A 2-of-3 pullback is not "two thirds of the way" to a trade.
- **The screener now counts conditions, not distances**, and says so.
- **Only one forward session has been logged (2026-12-02),** so "over the logged days" is one day. From the next nightly scan on, each day's per-strategy counts are stored in `lq_scans` and can be re-counted forward.

## 3. How often can each strategy fire? (counts-only sanity replay, 250 stocks, 2024-12-02 → 2026-12-02, 502 sessions)

| Strategy | Signals | Per stock-year | Per week (whole universe) | Sessions with ≥ 1 signal | Stocks that fired |
|---|---|---|---|---|---|
| pullback_rsi2@1.0.0 | 3,257 | 6.5 | ~32 | **88%** | 246 |
| base_breakout@1.0.0 | 655 | 1.3 | ~6.5 | 50% | 187 |
| range_reversion@1.0.0 | 257 | 0.5 | ~2.6 | 30% | 110 |
| cipher_confluence@1.0.0 | 33 | 0.07 | ~0.3 (one every ~3 weeks) | 6% | 27 |
| cipher_confluence@1.1.0 | 4 | 0.01 | ~0.04 (about **2 a year**) | 1% | 4 |
| pead@1.0.0 | 4 | n/a | n/a | n/a | n/a: earnings history is collected forward only (41 reports on file, Nov–Dec 2026) |
| double7_pullback@1.0.0 (new) | 12,801 | 25.7 | ~128 | 99% | 249 |
| high52_momentum@1.0.0 (new) | 6,537 | 13.1 | ~65 | 85% | 233 |

**Conclusions:**
- **The set is not too narrow overall.** Pullback alone had at least one signal on 88% of sessions, and breakout on half.
  - **Zero signals on 2026-12-02 was an unremarkable day.** Only 138 of 250 stocks were above their 200-day, and none had a deep enough one-day pullback.
  - Expect the first pullback/breakout paper trades within days, not weeks.
- **Cipher 1.1 really is rare:** about 2 signals a year across 250 stocks. That is the cost of requiring three timeframes plus an extreme first dip plus a same-day dot.
  - It is a fine forward experiment, but it will not produce paper trades in a 1–2 week window.
  - **Do not loosen it to make it fire.** That would be fitting.
- **PEAD is seasonal and data-starved right now.** The earnings calendar is collected forward, and early December is between seasons. It should start firing when Q4 reports begin (mid-January).
- **Universe and timeframe are not the bottleneck:**
  - 250 liquid US stocks is plenty for the daily rules.
  - The 1h / 4h range sleeves add intraday chances.
  - The rare part is the Cipher confluence by design.

## 4. Recommendations (each as a new versioned paper sleeve under portfolio_alloc@1.0.0)

**Implemented now:**
- They are published, mechanical, long-only and daily, with no new data needed.
- Rules were written down before the counts above were run, and nothing was changed after.
- They trade forward from the **2026-12-03 close**.

| Sleeve | Source | Entry | Exit | Expected firing |
|---|---|---|---|---|
| **double7_pullback@1.0.0** ("Double 7s") | Connors & Alvarez (2008), the same book as pullback_rsi2 | Close above the 200-day; the close is a 7-day closing low; price > $5 | A close at the 7-day closing high → next open. Same rails as pullback: 8% stop, 7-session time stop | ~25 per stock-year: several a day. The 20% sleeve cap (about 4 positions) binds; the rest are logged as skipped |
| **high52_momentum@1.0.0** (52-week-high momentum) | George & Hwang (2004, J. Finance); ranked by the 6-month return (Jegadeesh & Titman 1993) | SPY above its 200-day; a new 52-week closing high; price > $5; ≥ 252 sessions of history | The paper's 6-month hold (126 sessions) or the 8% stop | ~13 per stock-year. Fills its 4 slots quickly and then holds, so expect few trades but long ones |

**Proposed, not built:**

| Candidate | Why not now |
|---|---|
| Volatility contraction / NR7 breakout (Crabel 1990) | It needs a **buy-stop entry** above the narrow day's high. The paper engine fills at the next open only, so building it honestly means a new order type first. Next candidate after that is built |
| Relative-strength leaders rotation (e.g. dual momentum, Antonacci 2014) | A monthly rebalance of a ranked basket, not an entry signal. It needs a rebalancing sleeve type. Worth doing as `rs_rotation@1.0.0` if Jeremy wants a "always invested in leaders" sleeve |
| Gap-and-go on news | Intraday at the open on 1-minute data (we keep only 7 sessions of it). News quality is uneven, and slippage dominates. Not suited to honest paper results on free data |
| Trend-following continuation (e.g. 20-day breakout, Turtle-style) | Overlaps heavily with base_breakout and high52_momentum. Adding a third would mostly duplicate their signals |

**The honest bottom line for Jeremy:**
- **The strict, Cipher-style strategies will rarely fire,** a few times a year across the whole list. That is expected, not a bug.
- **The portfolio is not short of opportunities:**
  - The pullback and breakout sleeves fire most weeks.
  - The two new sleeves fire almost every day.
- **What to watch over the next 1–2 weeks:**
  - Trades should start appearing.
  - The "skipped" counts will show how much the 20% sleeve cap and 5% position cap are leaving on the table. That is a portfolio dial, which Jeremy can adjust forward if he wants more trades per strategy.
