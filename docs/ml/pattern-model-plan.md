# Pattern discovery plan (draft v7 for review)

> **Status, Dec 13, 2026 (read first)**
> - **Strategies first, ML parked (not dropped).** Jeremy's call: hard-rule strategies, forward paper tested. Two
>   pieces exist:
>   - the pattern scan, research only ([PATTERN-SCAN.md](../PATTERN-SCAN.md), the Patterns page);
>   - the draft **value_return@1.0.0** ([VALUE-RETURN-SPEC.md](../VALUE-RETURN-SPEC.md)), not approved.
> - **If ML resumes,** it is a later second check: an indicator or filter only, abstaining by default. It resumes
>   only on Jeremy's go, with CPCV and the Final A and B lockboxes as written below.
> - **Exposure:** all 10 years of daily history were viewed in the scan (no outcomes computed), including Jeremy's
>   AON and ARM charts with outcomes visible by eye. If ML resumes, **forward-recorded readings are the clean test
>   set.**
> - **Two window definitions:** the scan uses the floor's 40 monthly, 100 weekly and 64 daily bars. This plan uses
>   40 bars on every timeframe. **If ML resumes, this plan's 40 wins for the model** (one length keeps it
>   scale-free). The floor windows stay for the scan and display.
> - **Data:**
>   - Hourly bars: keep the 400-day prune, with no live change (Jeremy's call).
>   - Alpaca: no key in `server/.env`. A research-only file outside it is possible, only if Jeremy chooses.
>   - No long-history weekly or monthly downloads until Jeremy says go.

**Status:** design only, Dec 13, 2026. Nothing trained, built, downloaded or changed. Waiting on Jeremy and Cappy.

**v7 (Jeremy, direct):**

- The model is a generic second check that strategies ask. Setup rules live in strategies, never in the model.
- Its answers are up, sideways or down.
- The volume profile is split into buying and selling volume.
- News stays a separate check.
- Shorts are in scope for paper trading.
- Jeremy's chart examples become a check set.

## Summary (phone read)

- **What:** a timeframe-blind pattern reader. It sees a 40-bar chart window (candles, candle volume, volume at
  price) from **hourly, daily, weekly or monthly** bars, scaled to the window. It is never told which timeframe.
- **How (Phase 1):** for any window, find the **most similar past windows on any timeframe** and report what
  happened next. No preset patterns and no preset count.
- **Used as:** a second check. A strategy's fixed rules fire, then the strategy asks "what do you see here?" News
  is a third check, and fixed decision rules combine all three.
- **Output:** for the next 3, 6 and 10 bars:
  - the likelihood of **up, sideways or down** vs the market;
  - the expected size and pullback, as a % and as a fraction of the window's range.
  - It gives no price targets.
- **Patterns you can see:** a density method groups windows into as many families as the data supports. Each
  family gets a card with example charts.
- **Phase 2:** read hourly, daily, weekly and monthly together. Agreement raises conviction. Conflict flags risk.
- **Abstains by default:** it says "no clear pattern" unless there are many close analogs, they agree strongly,
  and the pattern region proved stable. Coverage is reported beside accuracy.
- **Indicator only:** it never places, enlarges or flips a trade. It serves long and short strategies alike. It is
  logged in shadow, and acts (shrink or skip) only if the owner turns it on.
- **Phase 1 go/no-go:** the forecasts must beat a "no pattern" baseline across CPCV folds on the development
  years, then in one sealed final test.

---

## How it is used: the strategy asks, the model answers

| Layer | What it is | Who defines it |
|---|---|---|
| **Strategy** | Hard, written rules, long or short. For example: "a stable range for 1 year, then a 50%+ ramp over 5 bars on volume that does not support it". It fires the same way every time and is paper traded. | The team, each as a new strategy version |
| **Pattern model** | A generic second check. It knows nothing about any strategy's rules. Asked about a stock on a date, it answers per timeframe: up, sideways or down likelihood, how far and how fast, or "no clear pattern". | Learned from price and volume only |
| **News** | A third check, kept separate. Strong good news argues against a short, and bad news argues against a long. | The existing news and skeptic layer |
| **Decision** | Combines the three with fixed rules written in advance. For example: "model disagrees → half size"; "strong good news → no short". | Jeremy, before it runs, never case by case |

**The ask:**

- `ask(symbol, date, side, strategyId)` returns the per-timeframe readouts (section 9).
- **The model never sees the side.** Agree, disagree or neutral is worked out afterwards from its readout and the
  strategy's side. So one model serves longs and shorts.
- Every ask and answer is logged, so it can be graded later.

**Nothing setup-specific goes into the model:**

- no ramp, range or shelf rules;
- no targets built for one pattern.

Patterns like Jeremy's AON and ARM charts are written as strategies, and the model is asked about them like any
other trigger.

**Shorts (owner decision, Dec 13, 2026: in scope for paper trading).** They need their own spec before any code:

- short positions in the paper engine (P&L sign, stop above entry, caps);
- a borrow-cost assumption;
- squeeze risk;
- a **reversed news check**, where good news blocks a short. Today's skeptic only looks for bad news against buys.

That spec is separate from this plan and follows hard rule 3 (reason, goal, exit).

## 1. Inputs (generic, scale-free)

One **window = 40 bars** of a stock on one timeframe. That is about 6 trading days of hourly bars, 8 weeks of
daily bars, 9 months of weekly bars or 3.3 years of monthly bars.

- **Candles:** log(price ÷ the window's last close) ÷ the window's median bar range.
- **Candle volume:** log(volume ÷ the window's median volume).
  - Hourly volume is first divided by its normal for that hour of day. The open and close hours are always busy,
    and that would tell the model "this is hourly".
- **Volume at price:** 24 bins over the window's own high-low range, **split into buying and selling volume**:
  up bars and down bars, as on the floor's VOL @ PRICE column. Each bar's volume is spread over its own range,
  the same way on every timeframe. The last close's bin is marked. That makes 3 inputs per bin.
- **Hidden tags, never fed in:** timeframe, ticker, sector, end date, volatility level and trend. They are used
  only for evaluation.
- Only completed bars are used.

## 2. Data sources

| Timeframe | Source | History | Status |
|---|---|---|---|
| Hourly | `lq_intraday_bars` (Yahoo 60m) | about 1 year (pruned at 400 days) | stored |
| Daily | `lq_daily_bars` (Yahoo, or Alpaca if keys are set) | 10 years | stored |
| Weekly | **Yahoo `interval=1wk`, `range=max`** (built from daily as a fallback) | often 20 to 40 years | **planned, not downloaded** |
| Monthly | **Yahoo `interval=1mo`, `range=max`** (built from daily as a fallback) | often 20 to 40 years | **planned, not downloaded** |

**How Phase 1 would download** (not yet):

- 500 polite calls with the same 429 backoff and bad-data guard as the nightly job;
- saved in `research/pattern/data/` only, never in lquid's database;
- the still-forming last week or month is dropped.

**Rough window counts** (estimates, measured in Phase 1):

| Timeframe | Windows |
|---|---|
| Hourly | about 400k |
| Daily | about 600k |
| Weekly | about 300k |
| Monthly | about 75k |

Overlapping windows are near-copies, so the independent counts are much lower.

**Caveats:**

- **Hourly:** one year is one market regime. Hourly results are flagged as such. Two more items, both later and
  both owner decisions (open question 3):
  - The live service deletes hourly bars after 400 days, so Phase 1 keeps its own read-only copy.
  - Yahoo serves about 2 years of 60m bars, so a one-time fetch could double the history.
- **Volume at price:** it is built from each window's own bars. On every timeframe it is a recalculation of the
  candles and volume, consistent but rough. Honest within-bar volume needs bars one level finer (monthly from
  weekly, weekly from daily, daily from hourly). That is a later version.
- **Survivorship:** today's 250 names were picked in Dec 2026, and full history shows their whole rise. Results
  are reported by decade and sector, and long-history results are flagged.

## 3. Representation

- **Encoder:** small 1D convolution over the 40 bars + small net over the profile → **16-number embedding**,
  about 50k weights, PyTorch on CPU.
- **Self-supervised (contrastive), no outcome labels.** The encoder learns that two slightly changed copies of
  a window are the same. The changes count as noise: price jitter, volume noise, 1 or 2 masked bars, a 1-bar
  shift. They are fixed in advance.
- **Balanced:** training draws equal numbers from each timeframe.
- **Simple baseline first:** about 30 hand-built scale-free features → PCA. If the encoder does not beat it, we
  use the simple one.
- **Timeframe-leak probe:** a small check tries to guess the timeframe from the embedding. If it can, we report
  it and try the fixes (hourly volume by hour of day, gaps).

## 4. Finding patterns without presetting them

Two approaches are run side by side on the same embedding.

**A. Nearest-neighbor analogs (recommended for Phase 1).**

1. For the current window, take the **100 most similar past windows on any timeframe**.
   - "Past" means their outcome had finished before the current window's end date.
   - At most 3 analogs come from one stock in one calendar quarter, so near-copies do not crowd out the rest.
2. Report what happened next (section 5), plus:
   - **how close** the analogs are. If even the nearest are far, the result is "no close analogs", which is the
     noise case;
   - **their timeframe mix**: does a daily window find monthly look-alikes?
   - **the 12 nearest as charts**, so a human can check them.
3. Settings: k = 100 is fixed in advance. 50 and 200 are reported for sensitivity, never picked by results.

**B. Density families (for seeing patterns).**

- **HDBSCAN** on a 200k sample of embeddings. The data decides the number of families. Windows that fit none
  are marked noise.
- Its one knob is the smallest family worth naming, fixed in advance at 0.5% of the sample. That is a floor on
  size, not a count.
- A stability check: re-run on bootstrap samples. Families that do not come back are dropped.
- **Family card:** average shape, 12 example charts with ticker, date and timeframe, the timeframe mix, and the
  outcome stats (descriptive).

**Why A is the indicator and B is the viewer:**

- **Simpler:** one forecast per window. No family count, no naming, no assigning windows.
- **More honest:**
  - **About 15 tests** (forecast skill per timeframe and measure) instead of hundreds (family × timeframe ×
    horizon), so much less "looked good by chance".
  - In live use, analogs are past-only by construction.
- **Easy to explain:** "these 100 past charts looked like this one, and 61% of them fell".
- **The risk with B:** on market data, density methods often return one big blob plus noise. If that happens we
  say so, and A still works.

## 5. Outputs (in the window's own terms)

- **Horizons:** **3, 6 and 10 bars** on any timeframe. **6 is primary.**
- **Units:** **R** (the window's high-low range, so 0.10 = 10% of the view) and **% from the last close**. No
  prices.

| Output | From the analogs |
|---|---|
| Direction likelihood | three answers from the **excess** end move (vs the universe's average over the same bars): **up** (above +0.10 R), **sideways** (between −0.10 and +0.10 R), **down** (below −0.10 R). Each is pulled toward that timeframe's base rate when there are few effective analogs. The ±0.10 R band is fixed in advance. |
| Amount | median and 25 to 75% range of the end move, the pullback depth and the extension |
| Timing | median bars to the deepest pullback and to the highest extension |
| Path | share touching −0.10 R before +0.10 R |
| Support | effective analog count and closeness |

**Example readout:** "Daily, next 6 bars: down 61%, sideways 27%, up 12%. Median move −0.12 R (−2.1%). Median
pullback 0.18 R (−3.2%), deepest around bar 4. 100 analogs (41 daily, 33 weekly, 18 monthly, 8 hourly), close
fit."

### Abstain by default

The indicator says **"no clear pattern"** unless every condition below holds. That should be most of the time,
and that is fine.

**Training keeps all data.** No history is removed as "noisy" based on its outcome. Only the bad-data guard
(broken prints, unadjusted splits) removes bars, and it never looks at outcomes.

**It fires only if all of these hold:**

1. **Close analogs:** at least **30** of the 100 analogs are within distance **d\***.
   - d\* is the 20th percentile of nearest-analog distances in the training data, set per CPCV split and once
     for the final model.
2. **Strong agreement:** at least **70%** of those close analogs landed in the same answer (up, sideways or
   down), **and** that answer's calibrated likelihood is at least **0.60**. A confident "sideways" is a real answer.
   It tells a strategy the move is unlikely to go anywhere.
   - Calibration (isotonic, per timeframe) is fit on training groups only.
3. **Proven region:**
   - **Regions** are the density families of the model built on all development data. They are found without
     outcomes. Windows in the noise bucket never fire.
   - A region is proven if, in CPCV, its fired calls had skill above 0 in at least 8 of 10 splits and in all 4
     paths.
   - It also needs at least 200 effective fired windows.
   - It must keep the same sign on every timeframe where it has at least 200 effective windows.
   - It must survive Benjamini-Hochberg across all regions.

**Otherwise the output is "no clear pattern"**, with the reason: `few close analogs`, `weak agreement`,
`unproven region` or `noise`. The reasons are logged, so we can see why it is quiet.

**Thresholds** (30, d\*, 70%, 0.60, 8 of 10, 200) are proposals. They are **frozen before Final A is opened**
(open question 1). Changing them afterwards is nudging, not a redesign.

**Reported as a pair, always:**

- **Coverage:** the share of windows where it fires, per timeframe, split and path.
- **Accuracy on fired windows:** hit rate in the called direction, calibration, and median excess move in the
  called direction.

The all-window numbers are shown for context. **Low coverage is expected and fine.**

## 6. Test data discipline

There are three layers of data, and each is used for one job only.

| Layer | Used for | How often |
|---|---|---|
| **Development years** | building, with CPCV (section 7) | as often as needed, and logged |
| **Final A** | the Phase 1 final grade | opened once |
| **Final B** | one redesign's test, or else Phase 2's test | opened once |

**Final A and Final B** are drawn once, before any work, with a recorded seed:

- Each is about 15% of calendar years.
- Each has at least 2 years in 2016 to 2024, so daily bars are covered.
- **All timeframes and stocks of a final year go in together.**
- Final years are drawn from **before 2025**, so all hourly data (2025 to 2026) stays in development. Hourly gets
  no final grade on history and is marked "dev only". Forward results judge it.

**Edges:**

- A window belongs to the year it ends in.
- **A development window is dropped if its 40-bar lookback or its 10-bar forward period touches any final
  year.** This applies on both sides of every final year, so no final-year price ever reaches development as
  input or outcome.
- A final window is dropped from its grade if its forward period leaves its final years. Lookback into
  development years is fine, because that is past data the model was allowed to see.
- **Cost:**
  - Long windows lose the most: a monthly window spans about 4 years, a weekly one about 1 year.
  - With scattered single final years, roughly 4 in 5 monthly development windows would be dropped.
  - **Recommendation:** draw each final set as **one contiguous block of years at a random position**, so the
    loss is only at the two edges of each block. The cost is measured and logged either way.

**Code guard:** the loader refuses final years unless it is run with `--open-final A|B`, and every opening is
logged.

**Opening order:**

1. **Final A** is opened once, with the section 8 go criteria written down first.
   - The model is trained on all development years, purged at the edges.
   - Fail = **"no edge as built"**.
2. **At most one redesign.** It must be reason-based (inputs, representation or target), and it is written in
   `docs/ml/pattern-redesign.md` **before** looking again.
   - Nudging settings (k, thresholds, seeds) does not count as a redesign.
   - Final A's years then join development, and CPCV is re-run with the same rules.
3. **Final B** gives the redesign its one clean test. After that there are **no more tries on history**.
4. **If Phase 1 passes on Final A,** Final B stays sealed for Phase 2's one test. Otherwise Phase 2 is judged on
   forward shadow data only.

**Experiment log:** `research/pattern/experiments.jsonl`, append-only. Every run gets a line:

- date and commit;
- config hash;
- data used (CPCV development, Final A or Final B);
- the headline result.

The report states how many configurations were tried.

**Forward paper trading stays the final judge.** A pass on history only earns shadow logging.

## 7. Validation: CPCV on the development years

CPCV (combinatorial purged cross-validation) **replaces** the earlier random-quarter split and walk-forward cuts.
It runs only on the development years.

**Groups (the same calendar boundaries for every timeframe):**

- **Group 1:** all development years before 2016 (weekly and monthly only).
- **Groups 2 to 5:** the 2016 to 2026 development years, split evenly in calendar time.
- Hourly falls in the last group. When it is tested, it can only use other timeframes' analogs, which is a
  scale-free check in itself.

**Splits:**

- Every combination of **3 groups to train and 2 to test**: 10 splits.
- That forms 4 full backtest paths through the data.
- The encoder, PCA and analog pool are rebuilt on the training groups of each split.

**Purge and embargo (in each timeframe's own bars):**

- **Purge:** a training window is dropped if its 10-bar forward period overlaps a test group.
- **Embargo:** a training window is also dropped if it ends within 10 bars after a test group ends.
- For monthly, that is 10 months.

**Analogs:**

- **Main result: past-only, matching live use.** For each test window, the analog pool holds only
  training-group windows whose forward period **ended before that window's end date**. This also stands in for
  walk-forward.
- Test windows with too few past analogs (mostly early in group 1) are marked `thin`, counted and left out of the
  scores.
- **Secondary diagnostic:** a two-sided pool (training groups on either side, after the purge). It is reported
  beside the main result and never used for the go/no-go.

**Unseen stocks:** each split holds one sector out of training and the analog pool, rotating so 10 of the 11
sectors are covered. Its test windows are reported separately.

**Report the spread, not the average:** for every measure, all 10 split values, the 4 paths, the median, the
worst split and the share of splits with skill above 0. Each number comes with the coverage it was measured on.

**Time grouping:** confidence intervals inside a test group resample **whole calendar months across all stocks
and timeframes**.

**Compute:** about 10 encoder trainings, roughly a day of off-hours CPU in total.
- **What is measured (per timeframe, 6 bars, Holm-corrected):**
  - **Calibration:** does "60% likely" happen about 60% of the time?
  - **Skill:** Brier score vs the timeframe base rate.
  - **Spread:** the outcome in R for the top fifth of likelihoods vs the bottom fifth.
- **Scale-free test (Jeremy's question):** forecast each timeframe's windows using **only analogs from one other
  timeframe**. This gives a 4 × 4 grid: the timeframe the analogs come from vs the timeframe being forecast.
  - If skill off the diagonal is about the same as on it, the pattern is scale-free.
  - The report shows where it breaks: which pairs, and whether direction, size or timing.
  - I expect breaks between the short and long timeframes. Research finds reversal over days to weeks and
    momentum over months, and drift and earnings weigh differently.
- **Families (B):** outcomes are tested per family with Benjamini-Hochberg at 10%. They are descriptive and do not
  gate the go/no-go.
- **Look-ahead guards:**
  - A test changes every bar after the window end and checks that nothing changes.
  - Only completed bars are used.
  - Everything is seeded, frozen and versioned (`pattern_disc_v1@1.0.0`).
- **Expect** most windows to read close to the base rate. That is fine.

**Yardstick:** the v1 shelf-pullback idea (price at least 1 ATR above the base's value-area high, touching it
within 6 bars) is run per timeframe as a simple LightGBM check.

- Its events should have analogs that lean down, or land in a downward family.
- If the yardstick finds an edge and the analogs do not, the embedding is missing something.

## 8. Phase 1 (smallest research step)

**Where:** `research/pattern/` (venv: torch CPU, scikit-learn, hdbscan, faiss-cpu, LightGBM, matplotlib).

**How it runs:**

- It reads lquid's stored bars only.
- It writes nothing to the database, the server or the app.
- It runs with 1 thread at low priority, off-hours. This box has 2 cores and serves the live API.

**Steps:**

1. Data: a read-only copy of the stored hourly and daily bars, plus the full-history weekly and monthly download.
2. Window builder for all 4 timeframes, outcomes, and look-ahead tests.
3. Baseline embedding, then the contrastive encoder, plus the leak probe.
4. **Analog forecasts:** calibration, skill and spread, and the scale-free grid.
5. HDBSCAN families and cards.
6. Shelf yardstick.
7. Report at `docs/ml/pattern-v1-results.md`, plus a saved table of per-window readings for Phase 2.

**Go** to Phase 2 if, on daily or weekly, the **fired** calls (section 5, abstain rule) are:

- calibrated, and beat the base rate (the bootstrap interval excludes 0);
- with a median excess move of at least **0.05 R** in the called direction at 6 bars (open question 1);
- in CPCV: skill above 0 in **at least 8 of 10 splits and in all 4 paths**, and holding on the held-out sectors.
  All of this uses past-only analogs;
- with coverage reported beside every number;
- **then on Final A** (opened once, section 6), with at least 100 effective fired windows. Fewer than that is
  "too rare to grade", which counts as no edge as built.

**No-go:** "no edge as built". Then either:

- the one reason-based redesign, tested on Final B (section 6); or
- we stop.

**Rough size:** 3 to 5 working sessions. Training and the analog searches take a few hours of off-hours CPU.

## 9. Phase 2: multi-timeframe alignment

On each date, read the **last completed hourly, daily, weekly and monthly windows** (each with its age) with the
same frozen model.

**Interface (one object per stock per date):**

- **`readouts[]`**, one per timeframe:
  - window end and age;
  - **fired or `no clear pattern`** (with the reason). Only fired readouts count toward alignment;
  - direction likelihood;
  - median end move, pullback and extension in R and %, over 6 bars of that timeframe;
  - timing;
  - effective analogs, closeness, and family (if any).
- **`align.score`** from −1 to +1: a confidence-weighted vote of the readouts that have skill on their
  timeframe. Weights are equal and fixed in advance.
- **`align.agree`:** for example "3 of 4", plus how many have no reading.
- **`align.conflict`**, one of:
  - `none`;
  - `direction`: skilled readouts point opposite ways;
  - `depth`: the expected pullbacks, in %, clash across timeframes. For example, the daily expects −2% but the
    monthly expects −15%. This is Jeremy's shelf, gap and lower-shelf case, in % terms;
  - `thin`: a timeframe has no usable reading.
- **`suggest`** (shadow, mapping decided by the owner later): size multiplier from 0 to 1, a hold hint, skip
  yes or no.

**How it feeds strategies:** the same pattern as the skeptic.

- It is stored on `order.pattern` and the position, and in an append-only `lq_pattern_scores`.
- **Shadow by default.** If the owner turns it on, with a reason, goal and exit:
  - shrink-only through `capShares`;
  - the smallest multiplier wins against the skeptic and weighting.
- The hold hint stays display-only, because exits are trading logic.
- **Agree or disagree is worked out against the asking strategy's side.**
  - A long strategy plus a "down" reading means disagree, so a smaller size or a skip.
  - A short strategy plus a "down" reading means agree.
  - "Sideways" argues against both.
  - The model never enlarges or flips a trade.
- **Per-strategy grading:** every trigger's answer is logged in shadow. For each strategy, we compare forward
  results when the model agreed vs disagreed. On history, a strategy's fixed rules may be replayed only to find
  where it would have fired, to measure the model, never to tune the strategy. Triggers are rare, so this takes
  time.
- **Live scoring:** the encoder is exported to ONNX and scored in the Node API, which also holds the analog index.
  A test checks that it matches Python.

**Validation:** built with CPCV on the same development groups and splits. Then one clean test on Final B if it is
still sealed, otherwise forward shadow data only (section 6). 4 primary comparisons, Holm-corrected:

1. agreement adds edge over the single-timeframe reading;
2. direction conflict shrinks or flips that edge;
3. conflict means **more risk**: a wider spread and −0.25 R before +0.25 R more often, even if the average move
   does not change;
4. a small model on one readout vs readout + alignment improves the forward log-loss.

Months are resampled across all stocks. Each bucket needs at least 200 effective samples.

**If it fails:** the single-timeframe readouts are still logged, and alignment shows `neutral`.

**Pushback:** the monthly and hourly readings are the weakest (few independent periods, or one year), so early
alignment will lean on daily + weekly.

**Size:** 2a (research on saved readings) takes 2 to 3 sessions. 2b (ONNX + shadow log + Stock-page readout)
takes 2 to 3 sessions.

## 10. Later

- More inputs: sector, Market Cipher, regime, finer profiles. Each is added as an extra input to the encoder and
  makes a new version.
- **News stays out of the model.** It remains its own check, so we can measure separately whether the model helps
  and whether news helps.
- Anything enforced is Phase 3, owner decision only.

## Check set: Jeremy's examples

These are charts Jeremy reads by eye. They are **used only to check the model, never to train it or pick its
settings.** After Phase 1 we see whether the model reads each one, as of the decision bar, the way he expects.
An example that falls in a sealed final year waits for that grade.

| # | Stock | View | What Jeremy sees | Expected |
|---|---|---|---|---|
| 1 | AON | Month, as of Dec 2026 | The high pushed above the busy middle and volume never built, so it fell back. The low dipped below, stayed thin, and was bought back up. | Both edges return to the busiest price |
| 2 | ARM | Month, Week and Day, as of Dec 2026 | A two-year base, then a near-vertical ramp that could not hold its volume. A lower high, then steps back down to the shelf. On the daily alone, it now looks like support. | Down toward the shelf, read as of the top bar. Now at value: holds or breaks |

Each example is judged **as of the bar where a decision would have been made**, not from today's chart. Today's
shelf is partly built by the return itself.

## Open questions for Jeremy

1. **Effect bar and fire thresholds:** at least 0.05 R of median excess move on fired calls at 6 bars; at least
   30 close analogs within d\* (the 20th percentile); at least 70% agreement and a calibrated likelihood of at
   least 0.60; a region proven in at least 8 of 10 splits with 200 or more effective fired windows; and ±0.03 R
   as "the same" in the scale-free grid?
2. **Longer intraday history:** a one-time 2-year Yahoo hourly fetch, and/or Alpaca keys (owner step) for
   longer intraday history?
3. **Keep hourly bars longer: resolved (recommendation).** Keep the 400-day prune, with no live change. Research
   would fetch hourly bars on demand. Jeremy's call.
