# LQUID timeframe ladder: strategies from monthly down to 1 minute (exploration spec)

> **Approved 2026-12-02 (Jeremy, t2317u):** all open decisions in this document are resolved by using the defaults in bold (paper trading only). Implementation progress is tracked in [LQUID-DAILY-LOG.md](LQUID-DAILY-LOG.md).

Status: **approved; the 1h and 4h rungs are live in paper (see Build status). The other rungs are still spec only.** Nothing is tuned. Forward paper trading only. No rule below was fitted to past results.

Origin: Jeremy's idea (t2316u). Position size and trade frequency trade off by stock and timeframe. A volatile stock like ALAB might get about 1% of the account but many trades (daily, or on hourly, 10-, 5- or 1-minute candles, waiting for a reversal and aiming for about 5%). A steady stock like MSFT might get about 5% and one or two trades over a longer period. He asked which strategies fit which timeframe.

Related: [LQUID-PHASE-MODEL-SPEC.md](LQUID-PHASE-MODEL-SPEC.md) (phases, state machine, forward-learning protocol §6f, cross-timeframe hypothesis §6g), [RANGE-REVERSION-SPEC.md](RANGE-REVERSION-SPEC.md), [CIPHER-V1.1-PROPOSAL.md](CIPHER-V1.1-PROPOSAL.md), [LQUID-MVP-PLAN.md](LQUID-MVP-PLAN.md).

## Build status (2026-12-03, commit 41c7eca and follow-up)

> **Update 2026-12-03 (t2327u), shared portfolio:**
> - `range_reversion_1h` and `range_reversion_4h` are now **sleeves of the one shared $10,000 portfolio** ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md)), not $10,000 accounts.
> - Together they may use at most **15% of equity**, with at most 5% per trade, at the unchanged 0.25% risk per trade. The portfolio's 4% open-risk, 15%-per-stock, 20%-cash and 10%-drawdown rules apply across all sleeves and are now **enforced**, not just reported.
> - The per-day entry caps (10 a day, 2 per stock) stay per sleeve.
> - The random-entry controls stay **separate shadow accounts** with their own $10,000, as comparisons.
> - The two rung accounts held no trades; they were archived read-only, and the sleeves restarted from the same first bar (2026-12-02 14:30 / 09:30 ET).


**Built (first rungs, paper only):**
- **Data:** Yahoo chart API, 60-minute bars, regular session only, completed bars only (a bar counts once its end is 2 minutes old). Seeded with 1 year per stock, then a 5-day incremental fetch per pass. Requests are spaced 0.4 s apart; on HTTP 429 the loop waits 15 s, then 45 s, then stops the batch and retries on the next pass. Bars are kept for 400 days in `lq_intraday_bars` (one document per stock).
- **4h rung:** derived from the 1h bars as two session blocks, 09:30–13:30 and 13:30–16:00 ET, emitted only when complete.
- **Scheduler:** a market-hours loop beside the nightly job. It checks every 5 minutes and runs once per 1h bar end (10:30 … 16:00 ET, plus the 2-minute delay). Each pass is logged in `lq_job_runs` as `intraday` with status ok / partial / error. It never runs while the nightly job holds the lock.
- **Fill model (§3):** the signal is decided on a completed bar; the fill is at the next bar's open plus 5 bp per side. If that open is above the signal's maximum entry, or at or below the stop, the order is skipped. If a bar touches both the stop and the target, the stop wins. Nothing reads a bar that has not completed.
- **Processing cutoff:** each pass advances the accounts to the newest timestamp that every live stock already has. A failed fetch or a missing bar only delays processing; it never skips a bar. A stock with no new bar for 3 days is left out of the cutoff.
- **Sizing (§2, tier B):** 0.25% of equity at risk per trade. The binding limit is the smallest of: 15% of equity per stock, a 20% cash reserve, and 4% total open risk. Each account also has 10 entries a day, 2 positions per stock, and a pause after a 10% drawdown.
- **Accounts:** one versioned account per rung and strategy, each opened forward-only at the cutoff with $10,000:
  - `range_reversion_1h@1.0.0` and `range_reversion_4h@1.0.0`: the same range_reversion@1.0.0 rule set on 1h and 4h bars, with no new numbers. The managed exit (half at the target, breakeven stop, trailing stop, time exits) counts bars on that rung.
  - `random_1h@1.0.0` and `random_4h@1.0.0`: matched random-entry controls. For each real entry, the control enters a stock chosen by a seeded hash at the same time, with the same percentage stop and target geometry on that stock's own ATR. Only the choice of stock is random.
- **News veto:** uses the stored nightly news for the session before. This is a known limit: news published during the day is not seen until the next nightly run.
- **Combined exposure report:** `GET /api/lquid/exposure` and an Overview card. It shows open value and risk to stops across all 10 accounts, per stock as a share of combined equity, flagged above 15%. It is reported, not enforced across accounts.

**Not built yet (remaining, in this order):**
1. A cost-sensitivity grid that re-scores the ladder trades at 2, 5, 10 and 20 bp per side (§3). This is a report only.
2. Enforcing the combined caps across accounts (today each account enforces its own).
3. cipher_confluence on 1h bars. This needs a 1h WaveTrend context decision.
4. The 15m and 5m rungs, which need a better data source than Yahoo (Alpaca IEX paper feed).
5. Intraday news refresh.

**Storage:** Mongo use went from about 72 MB to about 122 MB with one year of 1h bars for 250 stocks. At 400 days retained it should level off near 130 MB.

## 0. What is measured and what is assumed

Everything marked **measured** comes from data pulled on 2026-12-02 (daily bars from Yahoo; hourly, 5-minute and 1-minute bars fetched from the droplet). Everything marked **assumption** or **proposal** is a design choice that has to be checked in forward paper trading.
- The intraday samples are short: hourly is 2 years (ALAB has only 501 sessions of it), 5-minute is 60 sessions, **1-minute is only 7 sessions**. They describe how big bars are. They do **not** show that any strategy works.
- I do not have measured bid/ask spreads. Costs below are a sensitivity grid, not data.

## 1. The rungs

"Target / stop" are proposals expressed in the rung's own volatility (ATR) so that the same rule scales across stocks. Where a locked strategy already has numbers, those are shown as they are.

| Rung | Keep? | Purpose and typical hold | Our strategies / playbooks that map here | Target / stop (proposal) | Trades per stock | Data needed | Cost sensitivity |
|---|---|---|---|---|---|---|---|
| **Monthly** | Keep as **context only** | Regime and direction label for the higher-timeframe constraint (§6a of the phase spec). No trades. | Phase state machine; a 10-month average trend flag (Faber 2007, documented) as a label | none | 0 | Monthly bars built from daily. Needs ≥ 36 months of history: **ALAB (about 34 months) is n/a** | none |
| **Weekly** | Keep | Position trades: weeks to months | base_breakout (weekly bases are the classic O'Neil form), cipher_confluence weekly leg, phase BASING / EARLY_RECOVERY | Existing: base_breakout target 20%, stop 8% | 0–2 per year | Daily bars (have) | very low |
| **Daily** | Keep (live today) | Swing: 1–60 sessions | pullback_rsi2 (7-session time stop), pead (60), base_breakout, cipher_confluence (60); range_reversion (not enabled) | Locked: 8% stop; base_breakout 20% target; pullback exits on close above its 5-day average | a few per year at most; real counts will come from forward paper | Daily bars (have, 250 stocks) | low: 0.05% per side assumed now (`COST_PER_SIDE`) |
| **4h** | Keep, **build from 1h** | Multi-day swings: 2–10 sessions. 4h = two bars a day (09:30–13:30 and 13:30–16:00 ET) | the same rule sets as daily on 4h bars (cipher_confluence, range_reversion, pullback); this is the cleanest test of the cross-timeframe hypothesis (§6g) | target 2–3 × 4h ATR, stop 1–1.5 × 4h ATR | about 5–20 per year if the daily rules are copied (assumption) | Yahoo 1h (free, 2 years) | low–moderate |
| **1h** | Keep, **first build** | Short swings: a few hours to ~5 sessions. Jeremy's "wait for the trend to reverse, enter for about 5%" fits here for ALAB | cipher_confluence on 1h (same WaveTrend 10/21/4, no new numbers); range_reversion on 1h; pullback on 1h as an untested analogue | target 2 × 1h ATR; stop 1–1.5 × 1h ATR (ALAB: about 4% / 2.8%; MSFT: about 1.1% / 0.8%, measured median hourly range as the ATR stand-in) | dozens per year per volatile stock (assumption) | Yahoo 1h (free from the droplet now) | moderate |
| **15m** | **Defer** (after Alpaca keys and 1h results) | Intraday, flat by the close | opening-range breakout needs the first 5 minutes; VWAP reversion; intraday momentum (first half-hour predicts the last half-hour; Gao, Han, Li, Zhou, JFE 2018) | target 1.5–2 × ATR | up to ~1 per day | Alpaca IEX 1m (keys) | high |
| **5m** | **Defer** | Intraday scalps, minutes to hours | Opening-range breakout (Zarattini & Aziz 2023 test a 5-minute version on QQQ, authors' own results, not reproduced by us); VWAP trend (Zarattini & Aziz 2023, contested, §3) | target 1.5–2 × ATR | up to ~1–3 per day | Alpaca IEX 1m/5m; Yahoo 5m is only 60 days | very high |
| **1m** | **Drop** | Scalping | none that is well documented for retail costs | n/a | n/a | 1m bars: Yahoo gives 7 days; ~24.6M bars a year for 250 stocks | extreme; see §3 |

Only well-known, published ideas are listed. Not one of them is validated by us.

**Why this scheme and not a fixed 5% everywhere.** Measured on 2026-12-02:

| | ALAB | MSFT |
|---|---|---|
| Close | $207.54 | $476.54 |
| Daily ATR(14) | $24.83 = **12.0%** | $15.58 = **3.27%** |
| Median daily ATR% over 250 sessions | 8.2% | 2.5% |
| Mean absolute daily return (250 sessions) | 5.0% | 1.5% |
| Median 1h bar range (2 years) | 1.86% (p90 4.62%) | 0.54% (p90 1.29%) |
| Median 5m bar range (60 sessions) | 0.59% | 0.17% |
| Median 1m bar range (7 sessions) | 0.33% | 0.10% |
| Hourly bars with a range of 5% or more | 8.4% | 0.1% |

For the 86 stocks in my local Yahoo download (the original universe), the 250-session median ATR% runs from 2.2% (10th percentile) through 3.8% (median) to 6.0% (90th percentile), so ALAB is far outside the middle and MSFT is below it. A 5% target is less than half of ALAB's daily ATR and about 1.5× MSFT's. So a fixed 5% target means "most of a day's move" for MSFT and "a small part of one" for ALAB. Targets and stops belong in ATR units.

## 2. Position sizing

**Formula.** For one trade on one rung:

`position $ = equity × r_tier ÷ s`, then `min(position $, cap_stock × equity − current exposure in that name, cash above the reserve)`

- `r_tier` = risk budget per trade for that rung (fraction of equity lost if the stop is hit).
- `s` = stop distance as a fraction of the entry price (entry minus stop, divided by entry). It must be larger than the round-trip cost.
- This is the existing rule in `paper.service.ts`: `shares = floor(equity × riskPerTrade ÷ riskPerShare)`, capped by the 15% position cap and the 20% cash reserve. It uses the **starting** equity ($10,000), not the current equity.

**Today's rails (real):** $10,000 per strategy account, risk 0.5% per trade ($50), 15% cap per stock, 20% minimum cash, 8% stop, entries pause at a 10% drawdown from the high-water mark.

**Worked examples, $10,000, r = 0.5% = $50, whole shares:**

| Case | Stop | ALAB ($207.54) | MSFT ($476.54) |
|---|---|---|---|
| Current locked rails | 8% fixed | $16.60 per share risk, 3 shares = **$623 (6.2%)** | $38.12 per share risk, 1 share = **$477 (4.8%)** |
| ATR-scaled | 1.5 × daily ATR | stop distance $37.25 = 17.9%; fractional $279 = **2.8%**; whole shares: 1 share = $208 = 2.1% (risk $37) | stop distance $23.37 = 4.9%; fractional $1,020 = **10.2%**; whole shares: 2 shares = $953 = 9.5% |
| Jeremy's sizes | same ATR stops | 1% = $100 → risk $17.9 = **0.18%** of equity | 5% = $500 → risk $24.5 = **0.25%** of equity |

Takeaways:
- Equal risk and a volatility-scaled stop already give "less ALAB, more MSFT" (about 2.8% vs 10.2%, a ratio of 0.27, close to the ATR ratio 12.0 ÷ 3.27 = 3.7). Jeremy's 1% vs 5% sits in the same direction, at about half the risk per trade the rails use now.
- The current **8% fixed stop is only 0.67 of ALAB's daily ATR**, so a normal day can stop it out. That is already a flagged limit of the locked daily rules for volatile names, and it is the reason ATR-scaled stops are proposed for new rungs. The locked strategies are not changed.
- At fast rungs the low-volatility stocks hit the position cap. Hourly example (1.5 × the median 1h range as the stop): ALAB stop 2.8%, `r = 0.25%` gives **8.9%** of equity. MSFT stop 0.81% gives 31%, so the **15% cap binds** and the real risk is 15% × 0.81% = 0.12%. The cap, not the risk budget, decides the size of liquid names at fast rungs.
- Per-trade `r` is smaller at faster rungs (proposal, tiers below), so a stream of small losses does not exceed the account's tolerance.

**Per-tier risk budgets (proposal):**

| Tier | Rungs | Risk per trade `r` | Cap per stock (all rungs together) |
|---|---|---|---|
| A | weekly, daily | **0.5%** (as now) | **15%** |
| B | 4h, 1h | **0.25%** | 15% |
| C | 15m, 5m | **0.10%** | 15% |

Total open risk to stops across all rungs is capped at **4%** of equity (proposal; today's rails allow up to about 12 positions at 6.25%, i.e. about 6%).

**Does smaller size call for more trades?** Not by itself. The expectancy math:
- Expected net return per trade, as a fraction of the position: `e = p·T − (1−p)·S − c`, where `T` is the target, `S` the stop, `c` the round-trip cost and `p` the win rate. Break-even win rate: `p* = (S + c) ÷ (T + S)`.
- The account gains about `N × f × e` over a period, where `N` is the number of trades and `f` the size as a fraction of the account. If `e` is zero or negative, more trades only add cost: `c` is paid on every trade.
- Hypothetical illustration (**invented numbers, for the algebra only**): with `e = +0.3%` per trade, ALAB at `f = 1%` and 250 trades gains 250 × 1% × 0.3% = 0.75% of the account. MSFT at `f = 5%` and 2 trades gains 0.03%. With `e = −0.1%`, the ALAB stream loses 0.25%. So many trades help only if each trade keeps a positive edge **after costs**.
- The fair version of Jeremy's intuition is the "fundamental law" of active management (Grinold): the information ratio grows with the square root of the number of **independent** bets, if the skill per bet is unchanged. Hourly trades on one stock in one week are strongly overlapping and not independent. Spread across 250 stocks they are more independent. That favours many names over many trades in one name.

## 3. Honest cost model for fast timeframes

**Measured:** the existing paper cost is 0.05% (5 bp) per side. Yahoo gives no spreads.
**Sensitivity grid (assumption, to be replaced by measured quote spreads once Alpaca quotes are available):** 2, 5, 10 and 20 bp per side, plus the same again as extra slippage for ALAB-like names.

What the grid does to measured bar sizes (5 bp per side = 0.10% round trip; 20 bp per side = 0.40%):
- MSFT 5-minute: the median bar range is 0.17%. A 0.10% round trip is **59% of one bar's median range**.
- ALAB 5-minute: median range 0.59%, so 0.10% is 17%.
- ALAB 1-hour: median range 1.86%; 0.40% is 22%.
- An independent test of a session-VWAP strategy on QQQ 5-minute bars (a blog, not peer-reviewed; QQQ has among the tightest spreads) found that adding **1.5 bp** of slippage turned a strategy positive at zero cost into a large loss. It is cited only as a sensitivity example, not as proof about anything of ours.

**Why a 5% target at 1–10 minutes is hard.** Measured random-entry baselines (enter at the open of every bar, same stop and target, no skill, **before costs**; descriptive only, not a strategy, and ALAB's two years include a +410% run):

| | Hold | Target 5% hit first | Stop 2.5% hit first | Neither |
|---|---|---|---|---|
| ALAB, 1h bars | same session | 6.5% | 24.8% | 68.6% |
| ALAB, 5m bars (60 sessions) | same session | 6.4% | 23.5% | 70.1% |
| ALAB, 1h bars | 5 sessions | 36.0% | 63.8% | 0.2% |
| MSFT, 1h bars | same session | 0.2% | 2.2% | 97.6% |
| MSFT, 1h bars | 5 sessions | 10.6% | 41.1% | 48.4% |

(ALAB 1-minute, 7 sessions: 19.5% / 17.4% / 63.1%. That is too short a sample to read anything into.) For ALAB the 5% target is reached in a session only about 1 time in 15, and the stop is hit about 4 times as often. MSFT almost never moves 5% in a session. Over 5 sessions ALAB's random entries split 36% / 64%, roughly the 33% / 67% a driftless walk gives for a 2:1 payoff. So a 5% target is a **multi-session** target for ALAB and out of reach intraday for MSFT. Whatever signal Jeremy uses has to beat these baselines, net of costs.

**How the paper simulator must model fills (all rungs below daily):**
1. Decide only on a **completed** bar. The order fills at the **next bar's open** plus slippage (never at the signal bar's close or at a price inside it). No look-ahead.
2. Slippage per side from the grid above, charged on entry and exit, larger for ALAB-like names and for market-on-open, and larger for the first and last bar of the session.
3. Stops and targets are tested against bar highs and lows. If a bar touches both, **the stop wins** (conservative, same as the daily code). A gap through the stop fills at the open.
4. **Latency:** the decision time is bar close plus data delay plus processing time. Alpaca's free plan serves consolidated (SIP) bars only after 15 minutes. The real-time free feed is IEX alone, which is about 2.5% of volume, so its volumes and highs and lows differ from the full market. The sim should assume the first tradable price comes after the delay.
5. No fills on stale or missing bars; no trades in the first minute after the open or the last minute before the close unless a rule says so; halts and half-days follow the exchange calendar.

**PDT note (live accounts only; paper is unaffected).** The $25,000 minimum for "pattern day traders" (4+ day trades in 5 business days) was **replaced** by FINRA's intraday margin standard. The SEC approved it in April 2026; it took effect on 2026-06-04, and brokers may phase it in until 2027-10-20 (FINRA Regulatory Notice 26-10). Whether a given broker still applies the old limit therefore depends on its implementation date. Check the broker before any live decision. Nothing here is live.

## 4. Data needs per rung

| Rung | Works now from the droplet (checked 2026-12-02, no keys) | Needs |
|---|---|---|
| Monthly, weekly, daily | Yes: Yahoo daily bars, 10 years stored | nothing |
| 4h | Built from Yahoo 1h: ALAB 2-year query returned 3,498 hourly bars; **range limit is about 730 days** | nothing for the first pass |
| 1h | Yes (above). About 7 bars a day (the first is a half-hour bar). Yahoo is unofficial: it rate-limits (HTTP 429 with a browser User-Agent; the app's UA works) and can change | an Alpaca key as a second source |
| 15m, 5m | Yahoo 5m only 60 days; 1m 7 days | Alpaca bars: IEX feed free; history since 2016; **200 historical calls a minute** on the free plan; SIP bars older than 15 minutes are also free; the multi-symbol bars endpoint lets one call cover many symbols. **Paper keys not on the droplet yet** (`grep` of the server env showed none) |
| 1m | 7 days only | Alpaca; very large volume |

**Storage and runtime (arithmetic, 250 stocks, 252 sessions):**

| Bars | Per year | Comment |
|---|---|---|
| 1h (7 a day) | about 0.44 M | small; 2 years about 0.9 M |
| 5m (78 a day) | about 4.9 M | check the Atlas tier before storing |
| 1m (390 a day) | about 24.6 M | not viable on the current setup |

**Architecture needed (not built).** Today everything runs in one nightly job (`scheduler.service.ts`: refresh bars, scan, signals, paper step). Intraday needs a second, **market-hours loop**:
- a scheduler keyed to the exchange calendar (holidays, half-days) that wakes just after each bar closes plus the data delay;
- a separate intraday-bars collection keyed by symbol, timeframe and timestamp, with idempotent upserts and a freshness check;
- an intraday paper stepper using the fill rules in §3;
- a kill switch and a per-day trade-count cap (§5), and a health page showing the last bar seen per symbol.
It would run in the same process, but separate from the nightly job so a slow data call cannot block the close-of-day run.

## 5. Portfolio-level interaction

Today each strategy has **its own $10,000 account**, so there is no combined exposure. A ladder makes it matter. Proposed rules (record first, enforce only in the ladder accounts):
- **One combined cap per stock: 15% of equity across all rungs and strategies**, and 20% minimum cash overall (the current rails, applied across rungs).
- **No stacking:** one open position per stock per rung; a second rung may add only if the stock's combined exposure stays under the cap and its risk fits the tier budgets. A new entry in the opposite direction of an open position on the same name is not allowed (long-only for now).
- **Total open risk to stops ≤ 4% of equity.**
- **At most 10 new entries per day** across the book and at most 2 per stock per day (proposals).
- **Tiers C (15m, 5m) are flat by the close.** Tiers A and B may hold overnight; overnight gaps are not covered by intraday stops, so a gap fills at the open.
- Phase context (stock phase, market arrows) is **recorded** on every entry, not used to gate.

## 6. Forward-evaluation plan

For each rung, the same discipline as the daily strategies and the phase spec (§6f of [LQUID-PHASE-MODEL-SPEC.md](LQUID-PHASE-MODEL-SPEC.md)):
- **Own versioned account per rung and strategy,** e.g. `cipher_1h@1.0.0`, starting at $10,000. Rules are frozen before the first trade. Changes are new versions run beside the old one.
- **Snapshot** on every signal, order and trade: the rung's inputs, the stock's phase history, the market arrows and the context tags (record only).
- **Block ledger:** every completed block per timeframe (duration, magnitude, volume behaviour, how it ended) is logged. The ledger is the forward-only learning source.
- **Control group:** every rung also runs a **random-entry control** with the same stops, targets, sizes and costs on the same bars. A strategy only counts as working if it beats its control **net of costs**.
- **Minimum sample before any judgement (proposal): at least 100 closed trades and 60 sessions per rung and strategy**, and at least 30 completed blocks of the relevant phase before any dial moves (the protocol's number). Judge on average R, win rate, drawdown and the gap to the control, not on one number.
- **Cross-timeframe question:** because the 4h/1h rungs use the same rules as daily, the results answer the bottom-up vs top-down question of §6g without any new tuning.

**Which rung to build first: 1h (with 4h built from it).** Reasons:
1. It works **today without keys** (Yahoo 1h, 2 years), so it needs no action from Jeremy.
2. Volume is small (about 0.44 M bars a year), so it fits the current storage and runtime.
3. Many more instances than daily on the 250 stocks: about 7 bars a day each, which is what Jeremy wants in order to learn faster.
4. Cost sensitivity is moderate: ALAB's median hourly range is 1.86%, so a 0.2–0.4% round trip is a fifth of a typical bar rather than most of it.
5. It forces the market-hours loop and the fill model to exist, which the 15m/5m rungs also need.
Risks: Yahoo is unofficial and could change or throttle; the 1h history is limited to about 2 years; the 09:30 bar is a half-hour bar. Alpaca keys later give a second, cleaner source for 15m/5m.

## 7. Decisions for Jeremy (defaults in bold)

1. **Rungs kept:** monthly (context only), weekly, daily, **4h and 1h**. **Defer 15m and 5m; drop 1m.**
2. **First build: 1h, with 4h from it, on the 250 stocks; no keys needed.** Alpaca paper keys wanted for the later rungs: **yes, when convenient.**
3. **Rules on the new rungs: copy the existing rule sets (cipher_confluence, range_reversion) with no new numbers**, so the first forward test is "same rules, different bars". New intraday ideas (opening range, VWAP) wait for 5m data.
4. **Targets and stops in the rung's own ATR** (proposal in §1), not a flat 5%.
5. **Risk per trade by tier: 0.5% / 0.25% / 0.10%; 15% cap per stock across all rungs; total open risk ≤ 4%.**
6. **Max 10 new entries a day; 2 per stock a day; 15m/5m flat by the close.**
7. **Sizes:** volatility-scaled by the formula in §2, not a flat 1% or 5%. His 1% ALAB / 5% MSFT picture is roughly what it gives.
8. **Judge a rung only after ≥ 100 closed trades and 60 sessions, and only against its random-entry control net of costs.**
9. **Cost assumption for the intraday sim: 5 bp per side, with a 2/5/10/20 bp sensitivity report.**
10. **Account structure:** one paper account per rung and strategy (**yes**), versus one shared account (combined caps in §5 need the shared one; the default is separate accounts plus a combined-exposure report).
