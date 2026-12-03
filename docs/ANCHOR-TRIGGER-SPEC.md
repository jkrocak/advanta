# anchor_trigger@1.0.0 — weekly anchor, daily or 4h trigger, stacked timeframes (SPEC, not built)

Status: **proposal for Jeremy's review (t2345u–t2348u).** Nothing trades. If approved, step one is **watch-only** (no orders). Paper only. Locked strategies untouched; this is a **new separate sleeve**, **last** in portfolio ranking.
Limits: Jeremy's TGT charts are private files this agent cannot open, so the rules and the second example come from his words plus our stored daily bars (illustration only). 4h history for TGT in our store starts 2025-12-03, so the earlier 4h wave he marked cannot be dated from our data. Rules were fixed from the indicator's settings; **nothing was changed after looking at TGT**.

**Idea.** The weekly picture sets the direction (ANCHOR). A smaller, higher-low trigger wave times the entry and may print on the **daily** or, earlier, on the **4h** when the weekly anchor and daily direction already agree. 1h lining up is confirmation, not a third entry. The setup is dropped if no trigger comes in time or the next wave fails to make a higher low. Clean examples are rare; the rules stay simple and fixed.

**The lower panel is read as a whole**, never the cross alone. Four parts, each its own checklist line: **blue wave** = wt1 (dip and smoothness); **red / purple lines** = wt1 and wt2 (green dot = they converge, then split up); **yellow wave** = the indicator's WaveTrend VWAP histogram, `wt1 − wt2`, positive and widening — this is **not** money flow; **green / red area** = money flow (`mf`), its own line, turning up after the slide.

## Fixed constants (indicator settings; not fitted)
WaveTrend n1 10 / n2 21, wt2 = SMA(wt1, 4), lower band −53 (existing `core/cipher.ts`). Dip window **8 weeks** (2 × wt2). Money-flow confirm **4 weeks** (wt2). Waiting window **21 weeks** (n2 in weeks). Smoothness floor **0.5**. Stop **8%**, risk **0.5%**/trade, `portfolio_alloc@1.0.0` caps apply. One trade per anchor.

## Checklist (each line ✓/✗; "req" lines make the count and the entry, "scored" lines are always shown, never block)
Read top-down: **monthly, then weekly, then daily, then 4h, 1h.**

| TF | # | Condition | Role |
|---|---|---|---|
| Context | C1 | History ≥ 2 years (`history_gate@1.0.0`; else `<2y` flag, never a signal) | req |
| Context | C2 | Market state: SPY phase not Markdown | scored |
| Monthly | M1 | Monthly WaveTrend not bearish (wt1 above wt2, or turning up from ≤ −53); n/a under 40 months | scored (backdrop) |
| Weekly | W1 | Blue wave dipped to the lower band: weekly wt1 ≤ −53 within the last 8 weeks | req |
| Weekly | W2 | Lines converge and split up: weekly green dot (wt1 crosses above wt2) while wt1 < 0 | req |
| Weekly | W3 | Money flow turning up: weekly mf above the prior week and wt1 still above wt2, on the dot week or within 4 weeks after (confirms the anchor) | req |
| Weekly | W4 | Yellow VWAP (`wt1 − wt2`) positive and widening | scored |
| Weekly | W5 | Green → red context: weekly mf was above 0 in the last 52 weeks, then slid below 0 | scored |
| Weekly | W6 | Smoothness: Kaufman efficiency ratio of weekly wt1 (net move ÷ sum of bar moves) ≥ 0.5 on the down-leg (window start → trough) and the up-leg (trough → confirming week); a leg under 3 bars counts as smooth | req |
| Weekly | W7 | **VWAP thrust:** after the anchor dip, yellow VWAP crosses above zero (thrust 1, often the green-dot week) and, after at least one week of a lower yellow reading, a second thrust whose peak exceeds thrust 1's peak; on each thrust's peak week, both wt1 and wt2 are higher than the prior week (purple/green turning up together). Only weeks while the setup is still alive count. | scored (see below) |
| Daily | D1 | New wave began: a daily red dot after the anchor week | req for a *daily* trigger |
| Daily | D2 | Green dot today (wt1 crosses above wt2) with wt1 < 0 | req for a *daily* trigger |
| Daily | D3 | Money flow: daily mf above yesterday | req for a *daily* trigger |
| Daily | D4 | Higher low: no daily low since the anchor week under the **anchor low** (lowest weekly low of the dip window through the confirming week) | req (both trigger paths) |
| Daily | D5 | Wave smaller: since the pullback began, daily wt1 has stayed above −53 | req (both trigger paths) |
| Daily | D6 | Smoothness ≥ 0.5 on the daily wt1 legs from the D1 red dot (down-leg, then up-leg to today) | req for a *daily* trigger |
| Daily | D7 | Yellow VWAP (`wt1 − wt2`) positive and widening vs yesterday | scored |
| 4h | F1–F6 | Same shape as D1–D6, on our 1h-derived 4h bars (red dot, green dot with wt1 < 0, mf up, smoothness ≥ 0.5, 4h wt1 stayed above −53) | req for a *4h* trigger |
| 4h | F7 | Yellow VWAP positive and widening vs the prior 4h bar | scored |
| 1h | H1 | wt1 above wt2 and the gap not shrinking | scored (confirmation only) |

**W7 is scored, not required.** Jeremy described the two yellow spikes with the lines turning up as what signals a takeoff, so the pattern is on the checklist and recorded. It stays scored because the second thrust is known only at the weekly close and would lag a daily or earlier 4h trigger (see the 2025 check below). If he wants it required — accepting that lag — it can be flipped without changing the definition.

**Daily trigger:** all daily-req lines true on a daily close → buy at the next daily open.
**4h trigger (may fire earlier):** allowed only while the weekly anchor is alive **and daily direction already agrees** = D4 and D5 hold, and daily WaveTrend is not bearish (wt1 above wt2, or wt1 turning up from ≤ −53 — the same test as M1). Then F1–F6 true on a completed 4h bar → buy at the next 4h open.
Closeness chip = required lines of the *active* path that are met, over that path's required count.

## One fill, no double-count
One trade per anchor. The **first** completed bar that meets its path (4h or daily) books the entry; the other path is ignored for that anchor. If a 4h trigger and a daily trigger would both fall on the same session, only the 4h fill stands (it happened first). The waiting tile is singular: the chip says **Trigger pending**, then **Likely 4h** or **Likely daily** (provisional), then **Confirmed** with the timeframe that filled. A second position is never opened from the later timeframe.

## Alignment (stacked, visual)
Five timeframes **M · W · D · 4h · 1h**. A timeframe **agrees** when its wave is in the green state: wt1 above wt2, yellow VWAP (`wt1 − wt2`) not shrinking, wt1 not overbought (< 53). Count = **0–5**, drawn as five stacked dots ●●●○○ next to the closeness chip. The anchor needs W; a trigger needs D (daily path) or D-direction + 4h (4h path); M and 1h add to the count. **5/5 is the best confirmation**; watch-only records the count at every trigger. Missing 4h/1h bars show as n/a and are not counted.

## Setup life
- **Anchor** = W1–W3 + W6 + C1; a newer anchor replaces an older one. Anchor low as in D4.
- **Window:** 21 weeks from the confirming week.
- **Rejected** (reason chip): R1 *Lower low* (any daily low under the anchor low; zero tolerance), R2 *Expired* (no trigger in 21 weeks), R3 *Not smaller* (D5 fails: daily wt1 back to ≤ −53).
- **Exits (defaults):** 8% stop; daily close under the anchor low; Cipher red-dot exit with wt2 ≥ 53; 60-session limit.

## Waiting list (visual)
One tile per live anchor: weekly-wave sparkline with the anchor dot, 21-week progress bar, **Trigger pending** / **Likely 4h** / **Likely daily** chip, closeness chip, five alignment dots. Rejected → Yesterday with ✗ and reason chip. Outcomes go to `provisional_signals` (tf `weekly` or `4h`, strategy `anchor_trigger`).

## vs cipher_confluence (v1.0.0 / v1.1.0, CIPHER-V1.1-PROPOSAL.md)
Same raw parts, different logic. Cipher is **memoryless** (re-reads 30 sessions nightly); this is **stateful**. Cipher's weekly leg is only "not bearish"; here the weekly needs its **own dip, dot and money-flow turn**. Cipher's higher low compares two daily dips; here it is **price vs the weekly anchor low**. Cipher has no smoothness, week-window, rejection, 4h-or-daily trigger, or stacked-timeframe count. Separate sleeves under the same caps.

## Worked examples: TGT (stored daily bars, rules as above, run once; `server/scripts/anchor-trigger-example.ts`)
**1. Weekly anchors** (same three as before):

| Anchor | Result | Weekly smoothness | Weekly yellow VWAP at confirm |
|---|---|---|---|
| Dot 2023-07-07, confirmed 07-14, dip −60.5, anchor low 125.1 | **Rejected 2023-08-15**: low 125.0 under 125.1 (ten cents) | 1.00 / 1.00 | +1.6, widening |
| Dot 2023-10-20, confirmed 11-03, dip −69.1, anchor low 102.9 | **Expired** 2024-04-09 | 1.00 / 1.00 | +3.3, widening |
| Dot 2025-04-25, confirmed 05-09, dip −72.6, anchor low 87.3 | **Daily trigger 2025-06-06** (wt1 −13.8, smoothness 0.75 / 1.00, yellow VWAP +5.2 and widening from −3.0), next open 98.30, high 133.1 within 250 sessions | 1.00 / 1.00 | +3.8, widening |

Fits his 2023-rejected / 2025-confirmed story in spirit. Smoothness passed all three (weekly wt1 is an EMA, smooth by construction). Nothing was changed after seeing these numbers.

**2. Weekly VWAP thrust, spring–summer 2025 (the area Jeremy circled).** After the 2025-04 dip, yellow VWAP crossed above zero on the 2025-04-25 green-dot week and rose to a first peak of **+4.9** (week of 2025-05-16), with both lines turning up; then it pulled back (to +3.4). A mid-June rise (weeks of 06-06 and 06-13, peak **+4.8**) lined up with the daily trigger but was *not* larger than the first peak. A second, clearly larger thrust then ran 2025-06-27 to 2025-07-11 and peaked at **+12.6**, with both lines turning up. So the fixed definition **does mark** a small-then-larger yellow thrust in that spring–summer stretch — but the larger spike printed in early July, after the 2025-06-06 daily trigger (next open 98.30; by 06-27 close was 99.23, by 07-11 close was 104.24). I did not loosen "larger" to let the mid-June +4.8 count; that would be fitting. The 2023-07 rejected anchor had only the first thrust before the lower-low rejection (no second thrust while alive). The 2023-10 expired anchor *did* print a larger second thrust (Nov–Dec, peak +18.9) without ever getting a daily trigger.

**3. The 2025 daily trigger, and the 4h idea.** On 2025-06-06 the daily panel printed a green dot after the 2025-05-30 red dot (the smaller wave Jeremy marked with a pink line — not a clean textbook wave, and he said so). Yellow VWAP flipped from −3.0 to +5.2; money flow rose −0.1 → +4.5. Monthly was still below its signal line (wt1 −53.8 vs wt2 −46.9) but the monthly yellow gap had been improving since April (−13.8 → −6.8 by the trigger day): that is "starting to line up," which is why M1 stays scored, not required. Jeremy also said an earlier, smaller red wave on the **4-hour** might have been a better trigger, and that either would have been fine. Our 4h bars do not go back to May 2025, so that earlier 4h wave is not dated here. The rule above is how it would be handled: if a 4h trigger had printed while the weekly anchor was alive and daily direction already agreed, it would have been the one fill; the later daily green dot would not have opened a second trade.

## Decisions still open
1. **Weekly money flow is slow** (60-week SMA) and was still falling on every TGT dot week; W3 allows 4 weeks. Alternative: drop W3 or use a faster flow.
2. **Zero tolerance** on the lower low rejected 2023-07 over ten cents; a tolerance is a judgment call, none added.
3. Should W7 (or any other scored line: C2, M1, W4, W5, D7, F7, H1) become required, accepting the weekly-close lag?
4. R3 and the exits are defaults. Start watch-only for a few weeks, count forward only, then decide on paper orders.

**Questions on the circle:** (a) Were the two spikes the May peak (+4.9) and the July peak (+12.6) — what the rule finds — or the May peak and the mid-June rise that sits under the daily trigger (that rise was not larger)? (b) Is "larger" simply a higher yellow peak, or a bigger single-week jump? (c) Should the second thrust be required before entry, or is it confirmation that the takeoff is underway?
