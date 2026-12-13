# value_return@1.0.0: back to value after a failed push low (DRAFT for Jeremy's approval)

**Status:** draft, Dec 13, 2026. Not built. Nothing trades until Jeremy approves this spec. It would start on the
**bench** (its own paper ledger, outside the portfolio caps, hidden from the floor) and earn a desk only through the
lifecycle rules ([strategy-lifecycle.md](strategy-lifecycle.md)). Paper only, not advice.

Proposed ID: **VRTN**.

## Working plan (Claude + Grok, Dec 13, 2026)

Jeremy handed this to Claude and Grok: we settle the plan between us and bring him only the questions that need
him. Nothing here is approved yet.

| Step | Who | State |
|---|---|---|
| 1. Draft the spec (this file) and the first pattern scan | Claude | done |
| 2. Review the spec: rules, overlap with range reversion and the other dip buyers, scouting criteria, bench room (at most 8 families) | **Grok** | **next** |
| 3. Agree the final numbers (1.0 reward:risk, 10-session time stop, 8% cap) and note any change with its reason below | Claude + Grok | open |
| 4. Ask Jeremy **one** question: approve value_return@1.0.0 as written (reason, goal, exit above)? | whoever finishes step 3 | open |
| 5. After a yes: build it on the bench. That means the config in `core/strategies.ts`, tests, the VRTN code in `strategyCode.ts` and `docs/floor/strategy-ids.md`, `CANDIDATES`, and the scouting log | Grok or Claude | waiting on 4 |
| 6. Separate small proposal: record the monthly, weekly and daily pattern states and the alignment on every new order, record-only like `ctx_v1`, so every strategy's forward trades can be split by aligned vs conflict. It touches the order path, so it needs its own yes from Jeremy | Claude drafts | open |
| 7. Run the pattern scan at each Friday strategy review ([PATTERN-SCAN.md](PATTERN-SCAN.md)) | Claude or Grok | ongoing |

**Review notes** (add below with date and author; disagreements stay visible):

- 2026-12-13 Claude: drafted. The open choice I am least sure of is target = POC vs VAH. The POC is Jeremy's "back
  to the middle"; VAH would copy range reversion and make the two harder to tell apart.

## Reason

- **Jeremy's observation (AON, Dec 13):** price dipped below the busy middle of its volume profile, volume never
  built at those lower prices, and price went back up toward the middle.
- **Auction market theory (published):** a move outside value that fails to attract volume is a **failed auction**,
  and price tends to rotate back into value, toward the point of control. Sources:
  - James Dalton, Eric Jones, Robert Dalton, *Mind Over Markets* (1990, 2013), on failed auctions, excess and the
    return to value;
  - J. Peter Steidlmayer, *Markets and Market Logic* (1986), on value area and point of control.
- **Frequency (counts only, no outcomes looked at):** the first pattern scan
  ([pattern-scans/2026-12-11.md](pattern-scans/2026-12-11.md)) finds this state in about 1.4% of daily windows.
  That is roughly 3 to 4 a day across the 250 stocks before the filters below, so it is enough to judge in weeks.

## Goal

Learn forward whether a **volume-defined** failed push predicts a return to the busiest price. The bar is the same
as every candidate: **shrunk R of +0.10 or better after 30 or more closed bench trades** (the lifecycle promote
rule).

It runs beside the price-only dip buyers already in lquid (Double 7s, IBS, RSI(2), range reversion). Comparing them
on R shows whether the volume profile adds anything.

## Exit (how we stop or undo it)

- **Lifecycle rules:**
  - retired if too rare (fewer than 3 entries in 12 weeks);
  - stepped back or retired if poor after an adjusted version (shrunk R below +0.05 on 30+ trades);
  - promoted only on the promote rule.
- **Kill switch:** set its tier to retired with `POST /api/lquid/lifecycle/tier`
  `{ family: 'value_return', tier: 'retired', reason }`, which is logged in the tier audit log. Or revert the
  commit. Bench trades stay as a record.
- **Changes ship as new versions only** (value_return@1.1.0 and so on). No tuning on history.

## Rules (fixed before any outcome is seen)

Evaluated after the close of session *i*, on completed daily bars only. The profile is the same as the pattern scan
(`pattern_states@0.1.0`) and range reversion:

- the last **64** sessions;
- **24** price rows over the window's high-low range, each day's volume spread over its range;
- the **busiest row** (POC) and the **70% value area** (VAL to VAH);
- a row is **thin** below 25% of the busiest row's volume.

**Entry: all of these must hold.**

1. **The push:** at least one close in sessions *i*-3 to *i*-1 is **below VAL**, on a **thin** row.
2. **The failure:** the close of session *i* is **back inside the value area** (at or above VAL).
3. **Room to the target:** the POC is above the close.
4. **Stop:** the lowest low of the push sessions (the ones that closed below VAL), minus 0.5 × ATR(14). It must be no
   more than **8%** below the close (the project's protective-stop rail).
5. **Reward to risk:** (POC − close) ÷ (close − stop) is at least **1.0**.
6. **Filters:** price above $5, and no earnings report within the next 5 sessions (same as range reversion).
7. **Fill:** buy at the next open, unless it opens at or below the stop or at or above the POC.
8. **Ranking:** same-day signals are ranked by reward to risk (the bench takes every signal anyway).

**Exit: whichever comes first.**

- **Stop:** hit intraday, or at the open on a gap.
- **Target:** the POC at the signal. Sell everything there; there is no partial.
- **Time stop:** sell at the next open after **10 sessions** held. That matches the 6 to 10 bar horizon in the
  pattern work.

**Sizing (bench):** risk 0.5% of a virtual $10,000 to the stop, with at most 5% of it in one stock. Costs are 5 bp
per side. R is measured against the initial risk.

**Record only, never a decision:** the monthly and weekly pattern state and the alignment at the signal, so results
can later be split by them.

## Honest limits

- **The volume profile is estimated from daily bars** (each day's volume spread over its range), so the POC and the
  value-area low are approximations.
- **Overlap:** it overlaps the other dip buyers in driver (mean reversion). It differs in the trigger (volume) and
  the target (the POC). If it behaves like them, we learn that volume added nothing.
- **Numbers to approve:** the 1.0 reward to risk, the 10-session time stop and the 8% cap are reasoned choices, not
  tested ones.
- Many failed pushes will simply become a second, deeper push. The stop is there for that, so expect a fair number
  of small losses.
