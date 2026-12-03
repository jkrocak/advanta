# anchor_trigger@1.0.0 — weekly anchor wave, daily trigger wave, stacked timeframes (SPEC, not built)

Status: **proposal for Jeremy's review (t2345u, t2346u).** Nothing trades. If approved, step one is **watch-only** (anchors, triggers, checklist and alignment recorded and shown; no orders). Paper only. Locked strategies untouched; this is a **new separate sleeve**, **last** in portfolio ranking.
Limits: Jeremy's chart is a private file I cannot see, so rules come from his words. Open question: his "yellow wave (money flow)" — in our open-source model the yellow area is wt1 − wt2 and money flow is the green/red wave; I list **both** as separate lines below.

**Idea.** The weekly picture sets the direction (ANCHOR), a smaller higher-low daily wave times the entry (TRIGGER), and 4h and 1h lining up is the best confirmation. Dropped if no trigger in time or the next wave fails to make a higher low.

## Fixed constants (from the indicator's own settings; none fitted)
WaveTrend n1 10 / n2 21, wt2 = SMA(wt1,4), lower band −53 (existing `core/cipher.ts`). Dip window **8 weeks** (2 × wt2 length). Money-flow confirm **4 weeks** (wt2 length). Waiting window **21 weeks** (n2 counted in weeks). Smoothness floor **0.5**. Stop **8%**, risk **0.5%**/trade, `portfolio_alloc@1.0.0` caps apply.

## Checklist (shown like our other strategies: each line ✓/✗; "req" lines make the count and the entry, "scored" lines are shown, never block)
Read top-down: **monthly, then weekly, then daily, then 4h, 1h.**

| TF | # | Condition | Role |
|---|---|---|---|
| Context | C1 | History ≥ 2 years (`history_gate@1.0.0`; else `<2y` flag, never a signal) | req |
| Context | C2 | Market state: SPY phase not Markdown (our existing SPY phase) | scored |
| Monthly | M1 | Monthly wt1 not bearish (above wt2, or turning up from ≤ −53); n/a under 40 months | scored (backdrop) |
| Weekly | W1 | Blue wave dipped to the lower band: weekly wt1 ≤ −53 within the last 8 weeks | req |
| Weekly | W2 | Purple/red lines converge and split up: weekly green dot (wt1 crosses above wt2) while wt1 < 0 | req |
| Weekly | W3 | Money-flow wave turning up: weekly mf above prior week and wt1 still above wt2, on the dot week or within 4 weeks after (confirms the anchor) | req |
| Weekly | W4 | Yellow wave (wt1 − wt2) positive and widening | scored |
| Weekly | W5 | Green → red context: weekly mf was above 0 earlier in the last 52 weeks, then slid below 0 (a real prior peak, then the slide) | scored |
| Weekly | W6 | Smoothness: Kaufman efficiency ratio of weekly wt1 (net move ÷ sum of bar moves) ≥ 0.5 on the down-leg (window start → trough) and the up-leg (trough → confirming week); a leg under 3 bars counts as smooth | req |
| Daily | D1 | New wave began: a daily red dot after the anchor week | req |
| Daily | D2 | Green dot today (wt1 crosses above wt2) with wt1 < 0 | req |
| Daily | D3 | Money flow: daily mf above yesterday | req |
| Daily | D4 | Higher low: no daily low since the anchor week under the **anchor low** (lowest weekly low of the dip window through the confirming week) | req |
| Daily | D5 | Wave smaller: since D1, daily wt1 has stayed above −53 | req |
| Daily | D6 | Smoothness ≥ 0.5 on the daily wt1 legs from the D1 red dot (down-leg, then up-leg to today) | req |
| Daily | D7 | Yellow wave (wt1 − wt2) positive and widening vs yesterday | scored |
| 4h | H4 | wt1 above wt2 and the gap not shrinking (from our 1h-derived 4h bars) | scored |
| 1h | H1 | same test on 1h bars | scored |

All "req" lines true on a daily close → **Trigger**, buy at the next open. Closeness chip = req lines met / req lines (like Cipher 1.1).

## Alignment (the core; stacked, visual)
Five timeframes in order **M · W · D · 4h · 1h**. A timeframe **agrees** when its wave is in the green state: wt1 above wt2, gap not shrinking, wt1 not overbought (< 53). Count agreeing = **0–5**, drawn as five stacked dots ●●●○○ (filled = agrees), shown next to the closeness chip. The anchor needs W (required); the trigger needs D (required); M, 4h, 1h add to the count. **5/5 is the best confirmation**; in watch-only we record the count at every trigger so it can later be compared forward. If 4h/1h bars are missing for a stock, those dots show n/a and are not counted.

## Setup life
- **Anchor** = W1–W3 + W6 + C1; one trade per anchor; a newer anchor replaces an older one. Anchor low as in D4.
- **Window:** 21 weeks from the confirming week.
- **Rejected** (dropped, logged with a reason chip): R1 *Lower low* (any daily low under the anchor low; zero tolerance), R2 *Expired* (no trigger in 21 weeks), R3 *Not smaller* (D5 fails: daily wt1 back to ≤ −53 after the red dot).
- **Exits (defaults):** 8% stop; daily close under the anchor low; Cipher red-dot exit with wt2 ≥ 53; 60-session limit.

## Waiting list (visual)
Anchor tiles: stock, weekly-wave sparkline with the anchor dot, 21-week progress bar, **Trigger pending** chip, closeness chip (e.g. 6/9) and the five alignment dots. Passing all req lines intraday → **Likely (provisional)** → **Confirmed** after the nightly run. Rejected → Yesterday with ✗ and reason chip. Anchors stay until resolved; outcomes go to `provisional_signals` (tf `weekly`, strategy `anchor_trigger`).

## vs cipher_confluence (v1.0.0 / v1.1.0, CIPHER-V1.1-PROPOSAL.md)
Same raw parts, different logic. Cipher is **memoryless** (re-reads 30 sessions nightly); this is **stateful** (anchor remembered, expires or is rejected). Cipher's weekly leg is only "not bearish"; here the weekly needs its **own dip, dot and money-flow turn**. Cipher's higher low compares two daily dips; here it is **price vs the weekly anchor low**. Cipher has no smoothness, no week-window, no rejection, no stacked-timeframe count. A stock can satisfy both; separate sleeves under the same caps.

## Worked example: TGT (our stored bars, rules as above, run once; `server/scripts/anchor-trigger-example.ts`)
| Anchor | Result | Smoothness (weekly down/up) |
|---|---|---|
| Dot 2023-07-07, confirmed 07-14, dip −60.5, anchor low 125.1 | **Rejected 2023-08-15**: low 125.0 under 125.1 (ten cents) | 1.00 / 1.00 |
| Dot 2023-10-20, confirmed 11-03, dip −69.1, anchor low 102.9 | **Expired** 2024-04-09 | 1.00 / 1.00 |
| Dot 2025-04-25, confirmed 05-09, dip −72.6, anchor low 87.3 | **Trigger 2025-06-06** (daily wt1 −13.8, daily smoothness 0.75 / 1.00), next open 98.30, high 133.1 within 250 sessions | 1.00 / 1.00 |
Fits Jeremy's story (2023 rejected, 2025 confirmed) in spirit; one stock, illustration, nothing changed after seeing it. Smoothness passed all three, so here it did not separate them; it is a guard against choppy waves, and weekly wt1 (EMA 21) is smooth by construction. 4h/1h and monthly were not evaluated (no intraday history that far back).

## Decisions for Jeremy
1. **Weekly money flow is slow** (60-week SMA) and was still falling on every TGT dot week; W3 allows 4 weeks. Alternative: drop W3 or use a faster flow.
2. **Zero tolerance** on the lower low rejected 2023-07 over ten cents; a tolerance is a judgment call, none added.
3. Which of my "scored" lines (C2, M1, W4, W5, D7, 4h, 1h) should be required; which yellow you mean.
4. R3 and the exits are my defaults. 5. Start watch-only a few weeks, count forward only, then decide on paper orders.
