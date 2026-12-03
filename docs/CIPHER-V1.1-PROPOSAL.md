# cipher_confluence v1.1.0 — enabled 2026-12-03 as its own paper account (v1.0.0 keeps running unchanged)

> **2026-12-03 (t2327u):** this strategy now runs as a sleeve of the one shared $10,000 paper portfolio ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md)), not in its own $10,000 account. Its rules are unchanged; only sizing goes through the portfolio (5% per trade, 20% per strategy).

> **Approved 2026-12-02 (Jeremy, t2317u):** all open decisions in this document are resolved by using the defaults in bold (paper trading only). Implementation progress is tracked in [LQUID-DAILY-LOG.md](LQUID-DAILY-LOG.md).

**What shipped as `cipher_confluence@1.1.0`** (`CIPHER_V1_1` in `core/strategies.ts`; account id `cipher_confluence_v1_1`, $10,000, forward only). These are the approved defaults:
- **Shelf:** scored, not required. A close on the lookback shelf ranks first among same-day signals.
- **Weekly leg:** "not bearish" only, as in v1.0.0.
- **First dip:** the first leg's WaveTrend low must be ≤ −60.
- **Exit:** only after wt1 closed at or above +60 since entry and then closes back under it. There is no red-dot or divergence exit.
- **Stop:** at the setup support, which is the lowest low since the first dot, or the shelf top edge when the close sits on it and the edge is higher. The stop is support − 0.5× ATR, never more than 8% below the fill.
- **Time limit:** 60 sessions.
- **Not included:** S2 (peak context) and S4 (2-session dot window). They are left for a later version.

See also: [LQUID-PHASE-MODEL-SPEC.md](LQUID-PHASE-MODEL-SPEC.md) (phases and shelf edges), [RANGE-REVERSION-SPEC.md](RANGE-REVERSION-SPEC.md), [LQUID-TIMEFRAME-LADDER.md](LQUID-TIMEFRAME-LADDER.md) (the same rules on other timeframes).

Origin: Jeremy's read of ALAB on TradingView (t2309u): a green dot after a red/blue wave slide that itself followed a green-wave peak (July); purple and green lines converge and turn up; on **both weekly and daily**; aligned with the anchored volume profile (price on the big volume shelf ~190–210, "where the holders are"). Yellow line = VWAP / money momentum. He sold ALAB at 410 from 185 and is doing it again; he is not certain ("all signs point to peak or bottom").

**Limits of this note:** the two screenshots are private files only the parent agent can read, so I worked from Jeremy's written description, not the images. Anything below that depends on what exactly is plotted in his chart is marked *unknown*. All numbers are computed from the stored daily bars (data through 2026-12-02).

## 1. The yellow line, in plain words
- In the open-source VuManChu "Cipher B" (what our code is modelled on) the **yellow filled area is called "VWAP" but is not a price-volume average**: it is `wt1 − wt2`, the gap between the two WaveTrend lines (momentum spread). It is above zero when the fast line is above the slow line and crosses zero exactly where the green dot prints. We compute it (`vwap` in the daily extra) but no rule uses it separately; the green dot is its zero cross.
- The **money-flow** wave is the separate green/red area (RSI+MFI "wave"): green above zero, red below. We use it.
- On Jeremy's **daily** chart the header reads "MarketCipher A 2.1.2 1 200". Market Cipher A is the price-pane overlay, and a "200" length there is most plausibly a 200-period moving average drawn in yellow on the price. *Unknown* (I cannot see the chart or MC A's source); if so, it is the same idea as our gold 200-day average line. ALAB's 200-day average is $260.8 and the 50-day $272.9 vs. a $207.54 close, so price is below both.

## 2. What cipher_confluence@1.0.0 encodes vs. Jeremy's description
| Piece of his read | In v1.0.0? | How |
|---|---|---|
| Green dot (wt1 crosses above wt2) | **Yes** | Daily: required today as the *second* dot, after an earlier dot under a red wave |
| Wave direction: slide into red / money flow below zero | **Yes** (daily) | The earlier dot must print with money flow < 0 and wt1 < 0 |
| Lines converge and turn up (purple/green ≈ wt1/wt2 — *identity unconfirmed*) | **Yes** | Dot = wt1 crossing up through wt2; plus WaveTrend higher low and money flow turning up (daily) |
| Weekly + daily alignment | **Partly** | Weekly must be "not bearish" (wt1 above wt2, or turning up from ≤ −53) and weekly money flow positive or rising; weekly does not need its own green dot |
| Prior green-wave peak (the July top) before the slide | **No** | Nothing looks at what came before the slide |
| Volume-shelf alignment | **No** | No volume input at all |
| Yellow line (wt1 − wt2) as a separate filter | **No** (only through the dot) | |
| Monthly | Yes, but n/a for ALAB (34 months, needs 40) | |

## 3. What ALAB's checklist says today (2026-12-02 close, $207.54)
cipher_confluence@1.0.0: **no signal, 6 of 8 rules pass** (monthly counted as pass because it is n/a).
- Monthly: n/a (only 34 months of history).
- **Weekly WaveTrend not bearish — ✗**: wt1 −33.6 vs wt2 −29.0, and wt1 is still falling (−32.2 last week). The gap has narrowed (wt1−wt2: −7.7 → −4.6) only because wt2 is catching down; the lines have **not** crossed or turned up on the weekly. Last weekly green dot was 2026-09-25, before the slide ended; the last weekly red dot 2026-10-16. (Today is mid-week; the current weekly bar is partial and can change by Friday.)
- Weekly money flow positive or rising — ✓: −3.3 → −1.6 (still red, rising).
- Daily earlier green dot under a red wave — ✓: 2026-11-23 (wt1 −41.6, mf −4.4); other dots 11-10, 11-18, 11-30.
- Daily price dipped further after it — ✓ (low 167.14 vs 176.78). Daily WaveTrend higher low — ✓ (−49.9 vs −58.3). Daily money flow turning up — ✓ (−6.1 → −4.3).
- **Daily second green dot today — ✗**: the latest dot was 11-30 (two sessions ago). Today wt1 −27.3 is above wt2 −35.2 (gap +7.9 and widening), so on the daily the lines **have** crossed and are rising together — Jeremy's description fits the daily — but the rule wants the dot to print today.

Piece by piece against his description:
1. *Green-wave peak in July*: ✓ present. Weekly money flow peaked +17.4 (week of 06-12) and stayed green into October; weekly wt1 peaked 56.8 (07-02) and printed a red dot 07-17 from overbought (wt2 54.7 ≥ 53), which is also what our exit rule looks for.
2. *Slide into red/blue*: ✓ weekly money flow went below zero 10-30 (−0.6 → −4.7 on 11-06) and is −1.6 now; daily money flow was already red on 09-30 (-9.1) and has stayed red.
3. *Green dot after the slide*: daily ✓ (four dots since 11-10, the first under mf −2.1); weekly ✗ (none yet).
4. *Lines converge and turn up*: daily ✓; weekly ✗ not yet.
5. *Both weekly and daily*: daily yes, weekly not yet — so by his own standard the weekly leg is still pending.
6. *Volume shelf*: see §4.
7. *Yellow*: if it is wt1−wt2: daily +7.9 (positive), weekly −4.6 (negative). If it is a 200-period average: price is below it ($260.8).
Unknowns: where he anchored his profile; which lines he sees as "purple" and "green"; whether his weekly bar was complete when he read it.

## 4. Is price on the volume shelf? (daily-bar approximation, 40 price bins, 70% value area)
| Anchor | POC (busiest) | Value area | Close $207.54 | Volume at the close |
|---|---|---|---|---|
| Last 20 sessions | $210 | $189–224 | inside | 78% of POC, rank 4/40 |
| Last 60 sessions | $211 | $179–302 | inside | 76% of POC, rank 2/40 |
| Since the 06-30 peak ($499 high) | $296 | $225–392 | **below** | 63% of POC, rank 5/40; busiest nodes $296, $288, $213 (78%), $321 |
| Last 250 sessions | $123 | $108–309 | inside | 59% of POC, rank 6/40 |
| Since the listing (2024) | $88 | $48–210 | inside (top edge) | 39% of POC, rank 14/40 |
> **Correction (Jeremy, t2314u).** The reading below uses the wrong lens. The shelf is the heavy zone measured from ALAB's first bar: **top edge $215.7, thin above it, heavy all the way down** (zone $36–216 holds 77.5% of all volume; POC about $90). The close of $207.54 is at that top edge, coming from above, which is why $210–215 acted as resistance. The rows above that start at the 250-session peak or 60 sessions ago cannot see it. (Per t2315u the default window is min(full history, 3 years); for ALAB, at 2.7 years, that is the full history.) Details and rules: [LQUID-PHASE-MODEL-SPEC.md](LQUID-PHASE-MODEL-SPEC.md), "Volume shelf and its edges". The paragraph below is kept as originally written.

Reading (original, superseded): **yes, price sits on a real node**, a shelf around **$205–217** (POC of the last 20/60 sessions, third-busiest node since the peak). It is *not* the dominant node since the peak: the big overhead volume is $288–296 (where July–October holders bought), 40% above. Only ~10% of all volume since the peak traded in $190–210 (a 6% slice of the price range), about 1.7× an even spread. So "where the holders are" is true for the recent base but the bulk of holders are underwater above. Whether this counts as "the" shelf depends on his anchor (unknown).

By the proposed S1 test (close-bin volume ≥ 1.25× average) ALAB is on a shelf in both the since-peak profile (1.75× average) and the last-60 profile (2.22×), although outside the since-peak value area.

The stock page now shows this (Volume shelf card with shelf top/bottom edges for three anchors; chart lines at the lookback shelf top and the last-60-session zone edges).

## 5. Proposed v1.1.0 (for review; nothing is enabled)
v1.0.0 stays frozen and keeps its account. v1.1.0 would be a **separate version with its own new $10,000 forward-only paper account**, starting the day it is enabled, no history replay, no tuning. Added conditions (all numbers fixed by concept, not fitted to ALAB):
- **S1 — volume shelf (REQUIRED)**: on the signal close the close is **inside the heavy volume zone of the lookback profile, or within 0.5 ATR of its top edge** (lookback = the shorter of all history and **3 years**; heavy bin ≥ 1.25× the mean bin, 80 bins; `ZONE_PARAMS`). A stock with under **2 years** of history is flagged low confidence, and it may be reasonable to skip the shelf test (or score it zero) for those. The 250-session-high and last-60-session profiles are alternates and are shown beside it. (Earlier draft: close-bin volume ≥ 1.25× the average in the 250-session or 60-session profile.) An edge-aware variant is also possible: count a close at the **top edge from above** as *resistance*, not support, and a close at the bottom edge or inside as the shelf. Rationale: the buy is made where lots of volume already changed hands. *Decision A*: required (fewer, cleaner signals) vs. **scored** (v1.0.0 rules stay required; shelf adds a ranking score and is shown, so it never blocks a trade). My recommendation: start scored for the first quarter, then decide from forward results — avoids deleting the only live signals before we know whether the shelf helps.
- **S2 — peak context (REQUIRED)**: weekly money flow was above zero for at least 8 of the 52 weeks before it turned negative (a real green-wave peak happened before the slide). Drops stocks that are simply in a long downtrend.
- **S3 — weekly leg (DECISION B)**: v1.0.0 only needs the weekly "not bearish". Jeremy's read wants a weekly turn too. Option: require a weekly green dot, or weekly wt1 higher than last week and gap (wt1−wt2) improving two weeks running. ALAB fails both today.
- **S4 — dot timing (DECISION C)**: allow the second green dot to have printed within the last 2 sessions (the setup stays valid if the dot is still above its low and not yet stale), otherwise signals only fire on the exact dot day. ALAB's dot was 11-30. (Flagged because it would change today's ALAB answer — decide on principle, not on ALAB.)
- Yellow (wt1 − wt2) and the 200-day average stay display-only unless Jeremy says otherwise.
Everything else (stop 8%, 60-session cap, red-dot / bearish-divergence exit, shared rails, news veto) unchanged.

## 6. Honest unknowns / limits
- The volume profile is estimated from daily bars; a real anchored profile (his) uses intraday data and a different anchor, so "on the shelf" can differ.
- Two screenshots were not visible to me; the indicator colour mapping (purple/green/yellow) is inferred from open-source Cipher B, not from his closed-source chart.
- ALAB is one example. Nothing here says the shelf improves outcomes; forward paper trading is the only test.

## 7. Decisions needed from Jeremy
A. Shelf required or scored? B. Weekly leg: need a weekly green dot / improving weekly gap? C. Allow the dot within the last 2 sessions? D. Anchor: **min(full history, 3 years), at least 2 years for confidence (new default, per Jeremy's profile and t2315u)** vs. the highest high of the last 250 sessions vs. the last 60 sessions vs. a date he names? E. Is the yellow line wt1−wt2 or the 200 average on his daily chart?
