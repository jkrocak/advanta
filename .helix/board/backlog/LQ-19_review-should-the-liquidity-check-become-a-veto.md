---
id: LQ-19
title: Review: should the liquidity check become a veto?
type: feature
units: 1
approved: 2026-12-28
approved_by: Helix (Claude's estimate)
submitted:
accepted:
accepted_by:
final_units:
batch: no
needs: LQ-18
blocks:
relates:
later: 2026-12-28
rank: 8
asked: Once LQ-18's shadow liquidity verdicts have enough closed forward trades behind them, compare the buys it would have vetoed with the ones that passed and decide whether liquidity should start blocking trades.
---
LQ-18 records a liquidity verdict on every buy without acting on it; this is the review that decides whether that verdict has earned the right to block trades. It runs once enough forward trades have closed, like the two-week review of the pre-trade safety check (LQ-8).

## Acceptance criteria
- [ ] Compares the trades the liquidity check would have vetoed with the trades that passed, by strategy, on closed forward paper trades only
- [ ] States how many closed trades it rests on and waits for a minimum written down in LQ-18
- [ ] Recommends veto, keep in shadow, or drop, with the reason
- [ ] Changes nothing in trading; switching the veto on stays Jeremy's decision

## History
- 2026-12-28 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-28 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-28 moved to the backlog: Waits for LQ-18's shadow verdicts to build up closed forward trades (Claude (Helix chat))
