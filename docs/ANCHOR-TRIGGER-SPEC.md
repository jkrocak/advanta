# anchor_trigger@1.0.0 — weekly anchor wave, daily trigger wave (SPEC, not built)

Status: **proposal for Jeremy's review (t2345u).** Nothing trades. First step, if approved, is **watch-only** (anchors and triggers are recorded and shown, no orders). Paper only. The locked strategies are untouched; this would be a **new, separate sleeve**, last in the portfolio ranking order.
Limits of this note: Jeremy's chart is a private file only the parent agent can read, so the rules are written from his description; the worked example below uses our own stored TGT bars, not his chart, so I cannot confirm they are the same waves he marked.

**Idea.** A big weekly WaveTrend dip with a green dot and money flow turning up sets the *direction* (ANCHOR). A smaller, higher-low wave on the *daily* chart whose fast and slow lines cross up (red and purple converge, then split) is the *entry* (TRIGGER). The setup is dropped if no trigger comes in time or if the next wave fails to make a higher low.

## Rules (all numbers fixed from the indicator's own settings, none fitted to past prices)
Indicator = the existing Cipher components (`core/cipher.ts`): WaveTrend n1 10 / n2 21, wt2 = SMA(wt1, 4), lower band −53, green dot = wt1 crosses above wt2, money flow `mf`. Weekly bars are completed weeks only (`periodBars`). Long only.

**1. Anchor** (checked at each weekly close)
- A1 *Dip:* weekly wt1 reached **≤ −53** (below the lower band) within the last **8 weeks** (two wt2 lengths).
- A2 *Dot:* a weekly green dot prints while wt1 < 0.
- A3 *Money flow turning up:* `mf` above the prior week **and** wt1 still above wt2, on the dot week or any of the next **4 weeks** (the wt2 length). The anchor is confirmed on that week.
- Anchor low = lowest weekly low from the start of the 8-week dip window through the confirming week. A newer anchor replaces an older one. One trade per anchor.
- Needs ≥ 2 years of history (the existing `history_gate@1.0.0`); younger stocks show the `<2y` flag and never become anchors.

**2. Trigger** (checked at each daily close, and provisionally intraday like the other daily strategies)
- T1 *New wave:* after the confirming week, a daily **red dot** has printed (the pullback leg began).
- T2 *Green dot today:* daily wt1 crosses above wt2 with wt1 < 0 (lines converge and split).
- T3 *Money flow:* daily `mf` above yesterday's.
- T4 *Higher low:* no daily low since the anchor week has been below the **anchor low** (see rejection).
- All true → buy at the next open (same as every daily sleeve).

**3. Waiting window:** **21 weeks (105 sessions)** from the confirming week = one full wt1 averaging length (n2 = 21) counted in weeks. Fixed by the indicator's mechanics, not by trade outcomes.

**4. Rejection (setup dropped and logged with its reason):**
- R1 *Lower low:* any daily low below the anchor low. (Zero tolerance by default; see decision 2.)
- R2 *Expired:* no trigger inside 21 weeks.
- R3 *Wave not smaller:* after the red dot of T1, daily wt1 falls to ≤ −53 again, i.e. a second full-size dip, not a smaller wave.

**5. Risk:** stop **8%** below the fill; sizing **0.5% risk per trade**, capped by `portfolio_alloc@1.0.0` (5% per trade, 20% sleeve, 15% per stock, 4% open risk, 80% deployed). Sleeve id `anchor_trigger`, **last** in `sleeveOrder`. Exit (defaults for review, reusing existing parts): a daily close below the anchor low (setup failed); the Cipher red-dot exit with wt2 ≥ 53; 60-session time limit; the 8% stop.

## How it differs from cipher_confluence (v1.0.0 / v1.1.0, see CIPHER-V1.1-PROPOSAL.md)
Same raw parts (WaveTrend, green dot, higher low, money flow, daily "second dot"); different logic.
- Cipher is **memoryless**: every night it re-reads the last 30 sessions. Anchor/trigger is **stateful**: a weekly anchor is remembered, then expires or is rejected.
- Cipher's weekly leg is only "not bearish" (a stock mid-uptrend passes). The anchor needs a **weekly dip to the lower band with its own green dot**.
- Cipher's higher low compares two daily dips 30 sessions apart. Here the higher low is the **price low vs the weekly anchor low**, a much bigger structure.
- Cipher has no waiting window in weeks and no rejection; this has both. Overlap is real (a stock can satisfy both), so they stay separate sleeves under the same caps.

## Waiting list (visual, not text)
Anchor-confirmed stocks sit in Waiting as **Anchor** tiles: stock, a small weekly-wave sparkline with the anchor dot marked, a 21-week progress bar (weeks used), a muted **Trigger pending** chip. When the provisional daily check passes all of T1–T4 the chip becomes **Likely (provisional)**, then **Confirmed** after the nightly run. Dropped anchors move to Yesterday with a ✗ icon and a short reason chip (Lower low · Expired · Not smaller). Anchor tiles stay until resolved (state, not a one-day signal); outcomes go to the `provisional_signals` log (tf `weekly`, strategy `anchor_trigger`).

## Worked example: TGT (our stored bars, rules exactly as above, run once; `server/scripts/anchor-trigger-example.ts`)
| Anchor (weekly) | Result |
|---|---|
| Dot 2023-07-07, confirmed 2023-07-14, wt1 dip −60.5, anchor low 125.1 | **Rejected 2023-08-15**: daily low 125.0 under 125.1 (by ten cents; decision 2) |
| Dot 2023-10-20, confirmed 2023-11-03, dip −69.1, anchor low 102.9 | **Expired** 2024-04-09, no trigger in 21 weeks |
| Dot 2025-04-25, confirmed 2025-05-09, dip −72.6, anchor low 87.3 | **Trigger 2025-06-06** (daily wt1 −13.8), buy at the next open 98.30; the stock then reached 133.1 within 250 sessions |
This matches the story Jeremy told (2022–23 rejected, 2025 confirmed and took off) in spirit; it is one stock, illustration only, and no rule was changed after seeing it.

## Decisions for Jeremy
1. **Weekly money flow is slow** (SMA of 60 *weeks*); on the dot week it was still falling in all three TGT cases. So A3 gives it up to 4 weeks after the dot. Alternative: drop A3 or use a faster flow measure.
2. **Zero tolerance on the lower low** rejected 2023-07 over ten cents. A tolerance (say 1 ATR) is a judgment call; I did not add one.
3. R3 (second full-size dip drops the setup) and the exits are my defaults; say if you want different ones.
4. Start watch-only for a few weeks, count anchors/triggers/rejections forward only, then decide on paper orders.
