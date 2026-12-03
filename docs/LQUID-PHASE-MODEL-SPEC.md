# LQUID phase model: draft spec (first pass)

> **Approved 2026-12-02 (Jeremy, t2317u):** all open decisions in this document are resolved by using the defaults in bold (paper trading only). Implementation progress is tracked in [LQUID-DAILY-LOG.md](LQUID-DAILY-LOG.md).

See also: [RANGE-REVERSION-SPEC.md](RANGE-REVERSION-SPEC.md), [CIPHER-V1.1-PROPOSAL.md](CIPHER-V1.1-PROPOSAL.md), [LQUID-TIMEFRAME-LADDER.md](LQUID-TIMEFRAME-LADDER.md) (strategies per timeframe, sizing, costs), [LQUID-MVP-PLAN.md](LQUID-MVP-PLAN.md).

Status: **draft for Jeremy's review**. It is display and record only. No strategy reads it, and no rule, size or exit changes because of it. Paper trading only, tested forward. The rules below are fixed in advance. Nothing here was tuned on past P&L.

Honest note: I checked the first draft against ALAB's chart history and made two logic fixes from that. BASING now has to come after a real decline, and EARLY_RECOVERY has to come after a recent BASING. These were fixes to the logic. I did not optimise any profit or loss figure. Code: `server/src/lquid/core/phase-model.ts` with tests in `phase-model.spec.ts`.

Jeremy's picture, which this spec tries to make mechanical: a big uptrend, then a top, then a downtrend, then price hits the volume shelf, then it goes sideways, then you wait for confirmation of the next uptrend. MarketCipher states line up with these phases. Market, sentiment and economy are "arrows": all pointing one way is a steady breeze, and mixed arrows are swirling wind. Each stock's ebb and flow is a sequence of roughly 6–12 blocks, like Lego bricks. Each block has its own playbook and a few dials. Higher timeframes set the direction and shape the smaller ones.

## 1. Stock phase classifier

Inputs are daily bars, plus weekly bars built from those daily bars. All indicators are already in the code: 50/200-day averages, ATR(14), the WaveTrend "cipher" and the daily-bar volume profile. Everything is computed on bar *i* using only bars up to *i*, and a test checks there is no look-ahead.

### Building blocks

| Check | Rule (default) |
|---|---|
| stack | close > 50-day > 200-day |
| belowS50 / belowS200 | close below the 50-day / below the 200-day |
| slope50 | change in the 50-day over the last 20 sessions (> 0 means rising) |
| swing pivots | a bar's high (low) is the highest (lowest) of the 5 bars on each side. Only confirmed pivots count, so a pivot is 5 bars late. Lookback is 120 sessions. |
| structureUp / structureDown | last two swing highs and lows: higher high or higher low / lower high **and** lower low |
| nearPeak | close within 20% of the 250-session high |
| declined | close ≥ 20% below the 250-session high |
| priorAdvance | the 250-session high was ≥ 30% above the low that came before it (a real run-up happened) |
| afterDecline | 50-day not rising, or close < 200-day |
| sideways | the last 20 sessions span ≤ 8 × ATR, with ≥ 2 closes in the bottom third and ≥ 2 in the top third |
| shelf | the close is **inside the heavy volume zone, or within 0.5 ATR of its top edge**, in the **lookback** profile (= the shorter of all history and 3 years; heavy bin = ≥ 1.25× the mean bin; see "Volume shelf and its edges" below) |
| weeklyCipher / dailyCipher | WaveTrend wt1 > wt2 (not bearish) on the weekly / daily |
| basedRecently | BASING_ON_SHELF was true at some point in the last 30 sessions |
| breakout | close above the last swing high made after the peak |

### Phases, tested in this order (first match wins)

1. **EARLY_RECOVERY**: declined, priorAdvance, basedRecently, breakout, weekly cipher not bearish, and daily wt1 > wt2.
2. **BASING_ON_SHELF**: declined, afterDecline, sideways and shelf.
3. **UPTREND**: stack, slope50 > 0, and no downward structure.
4. **TOPPING**: nearPeak, 50-day > 200-day, and any one of: close below the 50-day, downward structure, or weekly cipher bearish.
5. **DOWNTREND**: close below the 50-day, 50-day not rising, and any one of: downward structure, close below the 200-day, or declined.
6. Otherwise **UNCLEAR**. This is shown honestly and is not forced into a phase.

### Volume shelf and its edges (corrected after Jeremy's t2314u read of his TradingView profile)

**What I got wrong first.** I measured the *busiest* price (POC) in profiles that started at the 250-session high and at 60 sessions ago. Jeremy's profile starts at ALAB's first bar. On that anchor the busiest price is far lower (about 90), and what matters is not the busiest bin but the **top edge of the heavy zone**: above it the profile is thin, below it the bars stay heavy. The first two anchors cannot see the early-history volume at all. My own earlier table already listed the "since the listing" row (value area $48–210, "inside, top edge") and I did not read it as the shelf. **Jeremy's reading is right.**

**Fixed rules** (`ZONE_PARAMS` in `core/shelf.ts`; set before looking at results, not tuned on trades):
1. Profile: each daily bar's volume is spread over its high–low range, into **80 price bins** over the anchored range.
2. **Heavy bin** = volume ≥ **1.25 ×** the mean bin volume. A **heavy zone** = contiguous heavy bins; a gap of up to **2** bins is merged if the gap bins still hold ≥ 0.75 × the mean. Zones narrower than 2 bins are dropped.
3. **Top edge** = the upper edge of the zone's highest bin; **bottom edge** = the lower edge of its lowest bin. If the zone reaches the lowest price ever traded, the bottom edge is flagged "runs to the lowest price traded" (it is then not a real support edge).
4. **Thin region above** = from the top edge up to the next heavy zone (or the profile high); its mean bin volume and share of total volume are reported. "Thin" = mean ≤ 0.75 × average.
5. **Position of the close** vs the nearest zone: `above` (more than 0.5 ATR over the top edge), `at_top_edge` (within ±0.5 ATR), `inside`, `at_bottom_edge`, `below`.
6. **Resistance on the way down** = at the top edge **and** a close more than 1 ATR above that edge within the last 120 sessions (price came from above). If price reaches the edge without that history it is a plain "test from below".
7. Edge precision is **±1 bin** (bin width = profile range ÷ 80; about $5.8 for ALAB).

**Anchors and lookback (Jeremy, t2315u).** The default profile covers `min(full history, N years)` ending today, with **N = 3** (`ZONE_PARAMS.lookbackYears`).
- **Young stocks (history ≤ 3 years, such as ALAB at about 2.7 years):** the lookback is the full history, from the IPO bar.
- **Established stocks (e.g. MSFT, AAPL, with more than 3 years):** only the last 3 years. They do not need their beginning. Jeremy's reasoning, recorded as a hypothesis and not as evidence: people anchor on recent history, and economy and election cycles run about 2–4 years.
- **Confidence flag:** a stock with **under 2 years** of daily history (`minYearsConfident = 2`) is flagged **low confidence**, because there is too little volume history for a reliable shelf. The stock page shows the lookback used, the history length and the flag. Low-confidence shelves are still computed and displayed. They do not block anything (nothing is gated anyway).
- **N is one of the few forward-adjustable dials** (§6e/§6f). It moves only through the forward protocol, never by fitting past charts.
- **Alternates (always computed and shown):** the highest high of the last 250 sessions ("since the peak") and the last 60 sessions. They answer "where did recent holders buy", not "where is the big shelf".
- Data limit: we store at most 10 years of daily bars, so the lookback cannot exceed that whatever N is.
- Dates use 365.25-day years. The cut is made on a bar date, so the window starts on the first bar on or after (today − N years).

### ALAB today (2026-12-02 close, $207.54): **BASING_ON_SHELF**

| Check | Result | Detail |
|---|---|---|
| stack | ✗ | 207.54 vs 50-day 272.89 vs 200-day 260.83 |
| belowS50 / belowS200 | ✓ / ✓ | |
| slope50 | ✗ | 50-day down 10.9% over 20 sessions |
| structureUp | ✓ | swing highs 237.76 → 240.05 (higher high); lows 251.63 → 177.61 |
| structureDown | ✗ | lower low, but no lower high yet |
| nearPeak | ✗ | 58.4% below the 250-session high of 499.48 (2026-06-30) |
| declined | ✓ | |
| priorAdvance | ✓ | +410% run-up into the peak |
| afterDecline | ✓ | |
| sideways | ✓ | 20-session range 167.14–240.05 = 2.9 × ATR; 3 closes in the low third, 5 in the high third |
| shelf | ✓ | close is at the top edge of the lookback heavy zone 36–216 (full history, 2.7 years, confident), coming from above (resistance on the way down). Alternates: close bin 1.75× average (since peak), 2.22× (last 60) |
| weeklyCipher | ✗ | wt1 −33.6 below wt2 −29.0: weekly still bearish |
| dailyCipher | ✓ | wt1 −27.3 above wt2 −35.2 |
| basedRecently | ✓ | first BASING read 2026-12-01 |
| breakout | ✗ | 207.54 vs swing high 240.05 (2026-11-19) |

**Confirmation for EARLY_RECOVERY:** a close above **240.05** and the weekly WaveTrend turning up (wt1 > wt2).

**Shelf numbers (lookback anchor = full history for ALAB, 2024-03-20 → 2026-12-02, 679 sessions):**

| Measure | Value |
|---|---|
| Heavy zone | **$36.2 – $215.7** (one zone; the bottom runs to the lowest price traded). Lookback used: full history, 2.7 years, **confident** (≥ 2 years) |
| **Top edge** | **$215.7** (± one $5.8 bin) |
| Bottom edge | $36.2 = the profile low, so no real bottom edge |
| POC | about $91 (80 bins; $88 on the 40-bin card) |
| Share of all volume in the zone | **77.5%** (mean bin 2.0× average) |
| Thin region above | $215.7 – $499.5: 0.37× average bins, 22.5% of volume |
| Close $207.54 | 3.8% below the top edge (0.3 ATR): **at the top edge, from above, resistance on the way down** |

**Versus Jeremy's weekly screenshot:** he sees the shelf starting at about $210 with a thin profile above about $215 and heavy bars from there down to well below $100. We get a top edge of $215.7 with the same shape (0.37× average above, 2.0× below). The edge difference is under one bin. Our POC (about $90) is in the same "well below $100" region he describes. So yes, same picture.

Alternates for context only: last 60 sessions zone $187.7–$231.7 (POC $209.7); since the peak, a zone $192–$225 (POC $211) and a bigger one $254–$366 (POC $294, where July–October buyers are, now underwater). These show the recent base, not the shelf edge.

**Differences from TradingView (stated, not fixed):**
- Mine spreads each day's volume evenly across its high–low range. TradingView uses intraday trades, so real volume can sit nearer one end of a day's range.
- The number of price rows and the heavy threshold differ (his is a visual read; mine is "≥ 1.25× mean bin").
- His weekly anchor may start on a slightly different bar. All of these can move the edge by about a bin; none changes the shape.
- I could not view his screenshots (private files), so the comparison is to his description of them.

**Honest unknowns:**
- I could not view his screenshots (private files); I compared to his words.
- The profile is estimated from daily bars; his uses intraday data.
- Zone and phase results changed when the anchor changed (see the history below). That was a correction to the definition after Jeremy's read, not a profit tuning, but it shows how sensitive the labels are to the volume anchor.

**ALAB's daily phase history** (sampled every 5 sessions, stateless classifier):

| Period | Phase |
|---|---|
| Apr 16–23 | EARLY_RECOVERY |
| Apr 30–May 21 | UNCLEAR |
| May 29–Jul 14 | UPTREND |
| Jul 21–Aug 18 | UNCLEAR |
| Aug 25–Sep 16 | DOWNTREND |
| Sep 23–Oct 28 | UNCLEAR |
| Nov 4–25 | DOWNTREND |
| Dec 2 | BASING |

Two weak spots:
- **No TOPPING was detected.** The July drop went through −20% before the topping checks fired. Topping is the weakest rule.
- With the earlier 250/60-session anchors the September bounce read as BASING then EARLY_RECOVERY and failed. With the lookback (full-history for ALAB) anchor it correctly stays UNCLEAR, because price at $270–380 was above the heavy zone. Confirmation reduces false starts but does not remove them, and the April 2026 EARLY_RECOVERY read (price $171–198, inside the zone) is kept as is.

## 2. Swing-pivot trend channel (display only)

- The upper line runs through the last two confirmed swing highs, and the lower line through the last two swing lows. A pivot needs 3 bars on each side, within the last 40 sessions. Both lines are extended to today.
- **Slope label:** rising, falling, flat (|slope| < 0.1 ATR per day), converging or diverging. If the lines cross, no channel is shown.
- **ALAB today:**
  - Upper line: 237.76 (11-11) → 240.05 (11-19), about 243 at today.
  - Lower line: 177.61 (11-05) → 167.14 (11-25), about 164 at today.
  - Label: flat (each line moves less than 0.1 ATR per day; the range is slightly widening).
- The channel is drawn as dotted lines on the stock page chart. No rule uses it.

## 3. Market "arrows" (free data we actually have)

Built now from stored end-of-day data only. It is cached for 5 minutes and served in `/api/lquid/status` as `marketContext`.

| Arrow | Source (verified from the droplet) | Up / down rule |
|---|---|---|
| SPY trend | Yahoo daily chart (already used) | up if close > 50-day > 200-day; down if close < 200-day and 50-day < 200-day |
| QQQ trend | Yahoo daily chart (new context symbol) | same |
| Breadth: share above the 200-day | latest scan of the 250-stock universe | up if ≥ 60%; down if ≤ 40% |
| Breadth: phase mix | latest scan (`stage` per row) | up if uptrend + recovery beats downtrend + topping by ≥ 10 points; down if the reverse |
| VIX (sentiment proxy) | Yahoo `^VIX` daily (CBOE VIX history CSV works as a fallback) | up (calm) if VIX < 20 and not above its 50-day; down (fear) if VIX > 30 or > 1.2× its 50-day |

**Alignment:**
- **Steady breeze:** ≥ 4 arrows point the same way and none point the opposite way.
- **Leaning:** ≥ 3 arrows point one way and they outnumber the other side.
- **Swirling:** anything else.

**Later sources (not built):**

| Source | Status |
|---|---|
| FRED (rates, the yield curve 10y–2y, unemployment claims, credit spreads) | needs a free **FRED API key**; the keyless CSV endpoint timed out from the droplet |
| AAII sentiment survey | the page is reachable, but needs parsing and a check of the terms |
| CNN Fear & Greed | blocks bots (HTTP 418); not usable without a licensed feed |
| Alpaca data | needs Alpaca keys (planned for live data anyway) |
| Economic calendar (CPI, FOMC dates) | a static yearly list is enough to start; a paid API is optional |

## 4. Phases × strategies (record first; gating is a later switch)

| Phase | pullback_rsi2 | pead | base_breakout | cipher_confluence | range_reversion (not enabled) |
|---|---|---|---|---|---|
| UPTREND | **fits** (dip buying in a trend) | fits | fits (continuation bases) | weak fit | no |
| TOPPING | stand aside | only with a strong surprise | no | no | no |
| DOWNTREND | no (its 200-day rule already blocks it) | no | no (SPY / 200-day rule) | no: it waits for the shelf | no |
| BASING_ON_SHELF | no | neutral | watch the range top | **fits** (the shelf plus a cipher turn) | **fits** (trade inside the range) |
| EARLY_RECOVERY | not yet (below the 200-day) | fits | **fits** (breakout from the base) | fits (second dot / weekly turn) | stop new entries: the range is broken |
| UNCLEAR | as now | as now | as now | as now | no |

**Record-only first.** Every signal, order and trade stores a `phaseSnapshot`, just like the news snapshot:
- stock phase and its checks, per timeframe;
- channel values;
- the last N phases (§6b);
- market arrows and the alignment verdict;
- context tags (§6d).

After about 1 quarter of forward paper trades we compare results by phase. Then Jeremy decides whether to switch gating on, strategy by strategy. Gating is off by default.

## 5. Breakout handling per phase (playbook)

| Phase | Playbook | Breakout up | Breakout down |
|---|---|---|---|
| UPTREND | ride the trend; buy pullbacks | follow | wait (the 50-day test decides) |
| TOPPING | protect gains; no new buys | wait for a retest | stand aside |
| DOWNTREND | no longs; wait for the shelf | stand aside (likely a bear rally) | stand aside |
| BASING_ON_SHELF | find the range; trade inside it (range_reversion) until it breaks | **wait for a retest** of the range top (default) | stand aside; the shelf failed, so the next shelf down becomes the target |
| EARLY_RECOVERY | breakout and confirmation entries | follow (base_breakout / cipher) | stand aside; back to the phase machine |

## 6. Addendum (Jeremy, t2312u): blocks, timeframes and dials

### 6a. Phase state machine per timeframe

The classifier in §1 is stateless. It reads one bar at a time, so it can flip between readings. The state machine sits on top of it, separately for the **monthly, weekly and daily** timeframes.

**Allowed transitions** (anything else goes through UNCLEAR):

| From | To | Rule for the transition |
|---|---|---|
| UPTREND | TOPPING | topping checks hold for the dwell period |
| UPTREND | DOWNTREND | fast crash: declined and below the 200-day (this is what ALAB did in July) |
| TOPPING | UPTREND | a new 250-session high on a close |
| TOPPING | DOWNTREND | downtrend checks hold |
| DOWNTREND | BASING_ON_SHELF | basing checks hold (decline, sideways, shelf) |
| BASING_ON_SHELF | EARLY_RECOVERY | close above the range high / last swing high, and the weekly cipher not bearish |
| BASING_ON_SHELF | DOWNTREND | close below the range low − 0.5 ATR (the shelf failed) |
| EARLY_RECOVERY | UPTREND | stack holds (close > 50-day > 200-day), with the 50-day rising |
| EARLY_RECOVERY | BASING_ON_SHELF | close back inside the range (failed breakout) |
| any | UNCLEAR | no phase's checks hold for the dwell period |

**Minimum dwell (default):** daily 5 sessions; weekly 3 weeks; monthly 2 months. A new phase is accepted only after its rule has held for that long.

**Hysteresis:**
- A phase is left only when its own checks fail **and** the next phase's checks pass.
- Price levels use a buffer: 0.5 ATR on the daily, 0.25 ATR on the weekly.
- Crossings of a moving average count only after 2 closes in a row.

**Higher timeframe constrains the lower:**
- **Monthly DOWNTREND:** a daily UPTREND is shown as "counter-trend rally".
- **Weekly BASING:** a daily breakout is labelled "inside a weekly base".
- **The weekly phase sets the direction label; the daily sets the timing.**

This is a label only for now, because there is no gating.

**History needed:**
- **Daily:** 250 sessions for the 200-day and the peak lookback.
- **Weekly:** about 60 weeks.
- **Monthly:** at least **36 monthly bars**. That covers a 10/20-month trend, a 12-month peak lookback and confirmed pivots. Anything shorter is reported as **n/a**, and the weekly timeframe takes over as the top timeframe.

**ALAB:** listed in March 2024. We have 679 daily bars, about 33–34 months. **Monthly: n/a. Top timeframe: weekly.**

### 6b. Per-stock phase history log

For each timeframe, store the last N = 12 accepted phases (12 covers Jeremy's 6–12 blocks). Each entry has:
- phase, start date, end date;
- duration in sessions;
- entry price and the price range during the phase;
- the reason for the transition.

The log is computed nightly from the state machine. A snapshot of it is attached to every signal, order and trade.

### 6c. Playbooks

The tables in §4 and §5 are the per-phase playbooks. The default breakout handling is:
- in BASING_ON_SHELF: **wait for a retest**;
- in EARLY_RECOVERY: **follow**;
- in DOWNTREND or TOPPING: **stand aside**.

### 6d. Context tags (recorded only, never used to adjust anything)

- **Stock age / history:** months of history; "young" if under 36 months (so the monthly phase is n/a).
- **Market state:** the arrow alignment verdict, plus the SPY and QQQ phases.
- **Calendar:**
  - month and quarter;
  - year-end window (Nov 15 – Jan 15);
  - earnings season;
  - US election-cycle year (2026 = midterm year, 2027 = pre-election year, 2028 = election year).
- **Prior block:** the previous phase and how long it lasted.

### 6e. Dials (few, defaults fixed; none tuned on the past)

| Dial | Default | Overfitting note |
|---|---|---|
| Drawdown that counts as "declined" | 20% | a round number; changing it per stock would fit history |
| Sideways width | ≤ 8 × ATR over 20 sessions | ALAB is 2.9×; very volatile names make this easy to pass |
| Shelf strength | heavy bin ≥ 1.25× the average bin; merge gaps ≤ 2 bins; at-edge = ±0.5 ATR | daily-bar estimate; review only with intraday data |
| **Shelf lookback N** (forward-adjustable) | **3 years**: lookback = min(full history, N). Minimum **2 years** of history for a "confident" shelf. Alternates: 250-session high, last 60 sessions | N is a free choice that can be overfit to charts; it moves only by the forward protocol (±0.25 year steps, bounded to 2–4 years) using blocks after the lock date. A per-stock anchor date is not allowed |
| Pivot size | 5 bars (phase) / 3 bars (channel) | smaller means more noise and more flips |
| Minimum dwell | 5 days / 3 weeks / 2 months | trades lag against flip-flops |
| Breakout default | wait for a retest | follow vs. retest is the biggest behavioural choice |

Rules for the dials:
- Each dial is set once, before forward results exist.
- After that, a dial changes only through the forward protocol in §6f.
- Every change is a new version.
- Per-stock dials are not allowed in the first pass.


## 6f. Addendum 2 (Jeremy, t2313u): forward learning, never backwards

The dials may be adjusted, but **only forward**: from blocks that finish after the lock date. This works like a model that keeps training on new data and is never re-trained on the old. We do not fit trends to the past.

**Block ledger.** Every block that completes is written to an append-only log, per stock and per timeframe. Each entry records:
- phase, start, end, duration;
- magnitude: % move and range width in ATR;
- volume behaviour: relative volume, and whether it stayed on the shelf;
- how the block ended: which transition, and whether a breakout held after 10 sessions;
- the config version that was live at the time;
- for any paper trades taken inside the block: their outcome.

**Adjustment protocol:**
1. **Lock date.** Each config version has a lock date. Any adjustment may use only ledger blocks that *started* after the lock date of the version being changed. Older history is never used.
2. **Minimum sample.** No dial moves until **≥ 30 completed blocks** of the relevant phase and timeframe are in the ledger (default) **and** at least one review cycle has passed.
3. **One dial at a time.** Each proposal changes exactly one dial.
4. **Bounded step.** At most **±10%** of the current value, or one unit for counts and lengths (e.g. 20% → 18% or 22%, 20 → 18 or 22 sessions). No dial may move more than 25% from its @1.0.0 value without Jeremy's explicit OK.
5. **Reason recorded.** Each proposal records: the ledger evidence (block count, statistic before and after), what was expected, the date, and who approved it.
6. **Versioned configs.** Example: `phase-model@1.0.0` → `@1.1.0` (a dial change); `@2.0.0` = a rule change. Old versions are never edited.
7. **Side by side.** The new version runs in its **own paper account** next to the old one, on the same signals. The old one is retired only after a full review cycle shows no harm.
8. **Review cadence.** Monthly ledger review. Dial proposals are quarterly at most; nothing changes in between.
9. **Rollback.** If the new version does worse than the old over a review cycle, revert. The revert is also a new version.

**The shelf lookback N is one of the adjustable dials.** Example proposal: raise N from 3.0 to 3.25 years. Evidence would be forward-only: for edges recorded after the lock date, the share that acted as resistance (coming from above) or support (coming from below), measured as a reversal of at least 1 ATR within 10 sessions, compared across N = 2.75 / 3.0 / 3.25 computed side by side. It needs the ≥ 30 completed-block sample first. This is not machine learning and not a backfit.

Overfitting guard: with one dial, a small step and a fresh sample each time, the model can drift only slowly, and every step stays explainable.

## 6g. Cross-timeframe hypothesis (to test forward; not assumed)

**Hypothesis:** the same block patterns appear at every timeframe (self-similarity). **This is a hypothesis, not an established fact.** Intraday blocks can be dominated by noise, the market open and close, and news. Monthly blocks are few. The two ways of testing it:

| | Bottom-up | Top-down |
|---|---|---|
| Idea | find and refine block patterns on **4-hour** bars, where there are many more instances, then check whether the same rules and dial values hold on daily and weekly | the monthly/weekly phase sets the direction; the daily/4h blocks are read only inside that context |
| Forward test | run the classifier on 4h, daily and weekly in parallel from the lock date. Compare per-phase statistics (duration in bars, magnitude in ATR, breakout hold rate) across timeframes, using the same dial values scaled by bar count | split daily/4h blocks by the higher-timeframe phase. Check whether their outcomes differ (e.g. a daily breakout inside a weekly BASING vs a weekly DOWNTREND) |
| What it would show | if the statistics match after scaling, the 4h data can calibrate the slower timeframes faster. If not, each timeframe needs its own dials | if outcomes differ by higher-timeframe phase, the HTF constraint is worth turning into gating later |
| Risk | intraday microstructure does not carry over; there is a temptation to over-fit the many 4h samples | small samples at the top; a young stock has no monthly phase |

Both tests use only ledger blocks after the lock date. Nothing is tuned on the past.

**Data needed for 4h:**
- **Alpaca market data (IEX feed, free with paper keys):** 1-minute and 1-hour bars, several years of history. Needs `ALPACA_KEY_ID` / `ALPACA_SECRET`, which are **not on the droplet yet** (Jeremy to add paper keys). IEX is one exchange, about 2–3% of volume, so intraday volume profiles would be partial. The full SIP feed is a paid plan.
- **Yahoo chart (checked from the droplet today):**
  - `interval=60m` works for about the last **730 days**: ALAB `range=2y` returned 3,498 hourly bars from 2024-12-03.
  - `1m` works for 7 days.
  - Ranges past 730 days are refused.
  - Unofficial and rate-limited: fine for research, not as the sole source.
- 4h bars would be built from 1h bars (regular session: 09:30–13:30 and 13:30–16:00 ET, two bars a day, or a fixed 4h grid; **default: two session halves**).
- **Not built:** intraday ingestion, storage (about 250 symbols × 7 bars/day) and a 4h classifier. They wait for Jeremy's go-ahead and the Alpaca keys.

## 6h. Structural review: daily checks on weekly / monthly bars (2026-12-03)

**Why this review:** in the seeded ledger (phase_sm@1.0.0), weekly and monthly never reach Basing on shelf or Early recovery (0 of 10,650 weekly and 0 of 3,105 monthly blocks).

**How it was done:** this review reasons only about what a bar means. It looks at no outcomes or returns, and no number was picked by checking results.

**What v1.0.0 does:** it divides every bar-count setting by the bars per period (5 for weekly, 21 for monthly, minimum 2). The exceptions are:
- the trend averages (10/40 weeks, 10/20 months);
- ATR(14), which stays 14 bars;
- the visit count, which stays 2.

**Two kinds of settings got the same treatment, and they shouldn't have:**
- **Horizon settings say how far back to look in calendar time:**
  - how far back the peak is searched;
  - the window for the prior advance;
  - "based recently";
  - the averages' slope window.
  Dividing them by bars per period keeps the calendar span, which is right.
- **Shape settings say how many observations a pattern needs before it can be seen at all:**
  - the sideways window;
  - the number of visits to each outer third;
  - the swing-pivot side;
  - the ATR length.
  Dividing these by bars per period does not keep the meaning; it removes the observations.

**What goes wrong:**
1. **The sideways test cannot work on short windows.** It needs at least 2 separate runs of closes in the lower third *and* 2 in the upper third. That is 4 alternating runs, so at least 4 bars, and in practice about 8 or more.
   - Weekly: the 20-session window became 4 weekly bars. Only an exact low-high-low-high (or high-low-high-low) sequence passes, which is close to impossible.
   - Monthly: the window became 2 bars, so the test can never pass.
   - Because Early recovery needs a recent Basing read, it cannot occur either.
   - A weekly bar already contains the week's back-and-forth, so it cannot "visit" both thirds by itself.
2. **The width test and the visit test now disagree.** The width limit (≤ 8× ATR) uses ATR(14), which is still 14 bars. So on weekly bars it compares a 4-bar range with a 14-week average range, and almost always passes. The real filter has silently become the visit count.
3. **Early recovery counts the same signal twice.** It requires "weekly WaveTrend not bearish" and "daily wt1 above wt2". On weekly bars both become the weekly WaveTrend. On monthly bars the "weekly" one is resampled from monthly bars, so it is the monthly WaveTrend. The confirmation is not independent.
4. **Settings that are fine as they are:**
   - The shelf check uses a date-based lookback (3 years on any timeframe) and an edge tolerance in that timeframe's ATR. That is consistent.
   - Pivots on weekly bars use a side of 2 (the minimum), which is reasonable.
   - The 20%-below-the-high and 30%-prior-advance tests are percentages, so they do not depend on the timeframe.

**Proposed fix:** shape-detector version `phase_tf_scaling@1.1` (state machine `phase_sm@1.1.0`). Forward only, run side by side with 1.0.0 (both write to the ledger under their own version); 1.0.0 is not edited.
- The sideways window has a floor: `rangeBars = max(converted, 10)`, which gives 10 weekly bars (about 2.5 months) and 10 monthly bars. The visit count stays at 2. Ten is the smallest window where two separate visits to each outer third means something. It comes from the structure of the test, not from any result.
- ATR stays 14 bars. With the larger window the width test (≤ 8× ATR) compares like with like again.
- The Early-recovery momentum check on timeframe T uses T's WaveTrend plus the next higher timeframe's: weekly + monthly on weekly bars, and monthly only on monthly bars, where the check is labelled "monthly". This removes the double count.
- Horizon settings keep the v1.0.0 conversion.
- **Before it ships:**
  - The test file gets a weekly and a monthly synthetic base that should read as Basing.
  - Seeded blocks under 1.1.0 are flagged `beforeLock`, the same as for 1.0.0.
  - Only blocks after the switch-on date count when the two versions are compared.

## 7. One decision list for Jeremy (my defaults in bold)

**Phase model**
1. Phase names and order as in §1: **accept as the draft**. TOPPING is the weakest rule; ALAB's crash skipped it.
2. Shelf anchor: **lookback = min(full history, N = 3 years)**; at least 2 years of history for a confident shelf (Jeremy, t2314u + t2315u). The 250-session high and the last 60 sessions are shown as alternates. N is a forward-adjustable dial.
3. Breakout handling in BASING: **wait for a retest** (alternatives: follow, or stand aside).
4. Gating: **off**. Record snapshots for about 1 quarter, then decide strategy by strategy.
5. Minimum dwell: **5 days / 3 weeks / 2 months**. Monthly n/a under **36 months** of history.
6. The FRED key: **get a free key later** (needed only for the economy arrows).
   - 6a. Forward-learning protocol (§6f): **≥ 30 blocks, one dial, ±10% step, quarterly, side-by-side paper accounts**.
   - 6b. Cross-timeframe test (§6g): **record both** (bottom-up 4h and top-down HTF split) once intraday data exists. Add Alpaca paper keys: **yes, when convenient**.

**range_reversion** (from [RANGE-REVERSION-SPEC.md](RANGE-REVERSION-SPEC.md); still **not enabled**)
7. The floor: the **highest-volume node** in the lower third (vs a low-volume node).
   - 7b. Shelf edge in range_reversion: **record and display only** (alternatives: cap the target at the shelf top edge; require the range inside the full-history zone).
8. Window: **20 sessions**.
9. Target: **the upper edge of the value area** (vs the POC).
10. Stop cap **12%**, reward:risk **≥ 1.5**.
11. Market filter: **none** (or require SPY > its 200-day). This could later become "phase = BASING_ON_SHELF".
12. Earnings blackout of 5 sessions: **yes**.
13. Partial exit **50%**, trailing stop **3 × ATR**, time stops **15 / 40** sessions.

**cipher_confluence v1.1** (from [CIPHER-V1.1-PROPOSAL.md](CIPHER-V1.1-PROPOSAL.md); **not enabled**)
14. (A) Shelf **scored** (vs required) for the first quarter.
15. (B) Weekly leg: **require only "not bearish"** (as v1.0) vs a weekly green dot / improving gap. Recorded via the phase snapshot either way.
16. (C) The second dot may count within 2 sessions: **no** (exact dot day) unless Jeremy prefers yes.
17. (D) Anchor: same as decision 2 (**min(full history, 3 years)**; alternates 250 / 60 sessions).
18. (E) The yellow line on his chart: wt1 − wt2 or the 200-day average? **I assume wt1 − wt2**; it is display only either way.

## 8. What is built (display / record only)

- Server:
  - `phaseModel` + channel added to the stock analysis;
  - `stage` per scan row (scan version 3);
  - shelf-edge detection (`zoneRead`) on three anchors, default = min(full history, 3 years), with the lookback used and a confidence flag;
  - QQQ and ^VIX added to the nightly data refresh as **context-only** symbols (never traded), plus `POST jobs/context-bars` to seed them;
  - `marketContext` in the status endpoint.
- Client:
  - Overview: market arrows panel.
  - Stock page: stage badge, a "Phase model (draft)" checklist card, dotted channel lines, a "Shelf edges" panel in the volume-shelf card (top / bottom edge, POC, share of volume, thin region above, position), and chart lines at the shelf top and bottom.
  - Stocks: a "Stage (draft)" column and filter.
- Built after the t2317u approval (record only):
  - **ctx_v1 snapshot** (`core/context-snapshot.ts`) on every order (at signal), fill and exit: stock phase and checks, channel, shelf position / edges, market arrows, breadth, phase mix and alignment, plus the phase-machine state per timeframe.
  - **State machine** `phase_sm@1.0.0` (`core/phase-machine.ts`, `phase.service.ts`):
    - Timeframes and settings:

      | Timeframe | Bars | Averages | Dwell | Minimum completed bars |
      |---|---|---|---|---|
      | Daily | daily | 50/200 | 5 | 250 |
      | Weekly | completed weeks | 10/40 | 3 | 60 |
      | Monthly | completed months | 10/20 | 2 | 36 (young stocks are n/a) |

    - The allowed transitions follow §6a. A disallowed jump passes through UNCLEAR.
    - Hysteresis is implemented as the dwell rule only (no extra price buffers inside the classifier).
    - A new block starts on the first bar of the run that confirmed it.
  - **Block ledger:** `lq_phase_blocks`, one row per completed block. Each row holds: start, end, bars, change, high, low, range in ATR, relative volume, share of reads on a shelf, the next phase, and `beforeLock` (ended on or before 2026-12-02 = seeded history, not forward data). Rows are inserted once and never edited.
  - **History log:** the last 12 blocks per timeframe, served with the stock (`phaseHistory`) and shown on the stock page with the higher-timeframe label (§6g). Ledger counts are at `GET /api/lquid/phases/ledger`.
  - **Scheduling:** seeded from the last 500 daily bars and all completed weeks and months; advanced incrementally every night before the paper step (`POST /api/lquid/jobs/phases` reruns it). The update is idempotent.
- Not built yet:
  - intraday / 4h data (§6g), which is item 5 of the build plan;
  - context tags beyond ctx_v1 (§6d);
  - any gating (off by design).
