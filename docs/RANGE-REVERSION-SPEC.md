# range_reversion@1.0.0 — rule spec (approved defaults; paper-trading since 2026-12-02)

> **2026-12-03 (t2327u):** this strategy now runs as a sleeve of the one shared $10,000 paper portfolio ([PORTFOLIO-ALLOC.md](PORTFOLIO-ALLOC.md)), not in its own $10,000 account. Its rules are unchanged; only sizing goes through the portfolio (5% per trade, 20% per strategy).

> **Approved 2026-12-02 (Jeremy, t2317u):** all open decisions in this document are resolved by using the defaults in bold (paper trading only). Implementation progress is tracked in [LQUID-DAILY-LOG.md](LQUID-DAILY-LOG.md).

See also: [LQUID-PHASE-MODEL-SPEC.md](LQUID-PHASE-MODEL-SPEC.md) (phases and shelf edges), [CIPHER-V1.1-PROPOSAL.md](CIPHER-V1.1-PROPOSAL.md), [LQUID-TIMEFRAME-LADDER.md](LQUID-TIMEFRAME-LADDER.md) (the same rules on other timeframes).

Status: **enabled as `range_reversion@1.0.0`, its own $10,000 paper account (forward only, opened with the 2026-12-02 close).** The numbers below are frozen; any change is a new version.

Implementation:
- `RANGE_REVERSION_V1` in `core/strategies.ts` (entry = `readRange` + the earnings blackout).
- Managed positions in `core/position.ts` (`openManaged` / `stepManaged`): per-trade stop and target, a 50% partial, breakeven, the 3× ATR trail, and the 15 / 40-session time stops.
- Paper engine: one closed-trade record per position, with all fills and R against the initial risk; each partial also writes its own ledger row.
- The four v1.0.0 strategies still use the original `openPosition` / `stepPosition`. A golden trace recorded before this change (`core/golden/`) proves their signals, stops and exits are identical.
- The earnings calendar is now also fetched for the next 14 days so the blackout can see scheduled reports. A date's rows that the calendar no longer lists (rescheduled reports) are removed when that date is re-fetched.

Origin: Jeremy's idea (t2306u): after a dip, price consolidates ("accumulation") at a volume-profile floor; buy the lower part of the range, sell the upper part; take partial profit at the target, trail the rest, time-stop if nothing happens, exit everything if the floor breaks.

Concepts used (all standard, none invented): volume profile / Market Profile (point of control, 70% value area; Steidlmayer, Dalton *Mind Over Markets*), support at a high-volume node, ATR-scaled stops (Wilder), chandelier / ATR trailing stop (LeBeau), partial profit-taking, time stops.

## 1. Honest limits (read first)
- **Volume profile from daily bars is an approximation.** A real profile uses intraday trades. We spread each day's volume evenly across that day's high–low range. So POC, value area and the floor are estimates; they can sit in the wrong place when a day's volume really traded near one end of its range.
- **Ranges fail.** Most "consolidations after a dip" are pauses inside a continuing decline. The floor-break stop exists because this will happen often; expect many small losses and a win rate that depends on how often ranges hold. There is no evidence in this project yet that the rules have an edge; the forward paper account is the only test.
- **Daily bars → a swing trade of days to weeks, not intraday.** Entries and exits are decided on closes and filled next open (stops and targets can fill intraday on the daily bar's range; if both are hit in one bar we assume the stop first).
- **Volatile names barely fit.** For stocks whose ATR is ~10%+ of price (ALAB is one) a floor-based stop is far from the entry, so the stop-size and reward:risk gates will reject most setups. That is by design (shared risk limits), not a bug.
- Fills are simulated; costs 0.05% per side as on the other accounts.

## 2. Definitions (evaluated after the close of session *i*, completed bars only, no look-ahead)
- ATR = Wilder ATR(14) at *i* (same as the rest of the app).
- **Window** = the last **20** sessions ending at *i* (fixed; ≥ 10 sessions as Jeremy asked; 20 ≈ one month).
- **Range** = lowest low (RL) to highest high (RH) in the window. Width W = RH − RL. Thirds: lower zone = RL … RL + W/3; upper zone = RL + 2W/3 … RH.
- **Volume profile**: 24 equal price bins from RL to RH. Each day's volume is spread over the bins its high–low overlaps, in proportion to the overlap (a zero-range day goes in one bin). **POC** = the bin with the most volume (first on ties). **Value area** = grown from the POC by repeatedly adding the neighbouring pair of bins (two above vs. two below) with more volume until it holds ≥ **70%** of window volume; VAL / VAH are its low / high edges.
- **Floor** = the highest-volume bin inside the lower third (the support node where buyers repeatedly absorbed selling). Floor low / high = that bin's edges. It must hold at least the average bin volume, otherwise there is no floor.

## 3. Entry rules (all must pass on the signal close; buy at the next open)
1. **Prior decline**: the range midpoint is at least **15%** below the highest close in the 60 sessions before the window.
2. **Consolidation width**: W is between **3 and 8 × ATR(14)** (narrower leaves no room to trade; wider is not a range).
3. **Oscillation**: ≥ **2** separate runs of closes in the lower third **and** ≥ **2** separate runs of closes in the upper third within the window (price has actually bounced between the edges, not just drifted).
4. **Floor node** exists (rule above) and is **intact**: no close in the last 5 sessions below the floor low.
5. **Entry zone**: the signal close is in the **lower third** and not below the floor low.
6. **Stop distance**: stop = floor low − **0.5 × ATR**; entry-to-stop no more than **12%** of the entry price.
7. **Reward:risk**: (VAH − close) ÷ (close − stop) ≥ **1.5** (the target is the upper value area, so the gate means the lower-third entry must leave room to it).
8. **News veto** — identical to the other strategies: a bad-category news story in the last 3 sessions that the price did not absorb blocks the buy.
9. **Earnings blackout** (new, flagged for review): no entry if the Nasdaq earnings calendar lists a report within the next 5 sessions (a gap through the floor is not a range failure we want to buy into).
10. At the next open: skip if the open is above (lower-third top + 0.25 × ATR) or below the stop. Universe: all 250 stocks (names added in universe_v1 signal from their eligible date as for the other strategies). One position per stock. Same-day signals ranked by reward:risk.
11. Sizing and caps are the shared rails, unchanged: risk 0.5% of equity to the stop, ≤ 15% of equity in one stock, ≥ 20% cash, −10% drawdown pause.

## 4. Exit rules (one position, in priority order each session)
- **Floor break / stop**: hard stop at floor low − 0.5 × ATR (ATR frozen at the signal). Hit intraday → fill at the stop, or at the open if it gaps below. Exits everything.
- **Target (partial)**: when the daily high reaches the target (= VAH at signal), sell **half** the shares at the target (at the open if it gaps above). If only one share, sell it all. The stop on the remainder moves to at least breakeven (the entry).
- **Trailing stop on the remainder** (from the session after the partial): trail = highest high since entry − **3 × ATR** (ATR at signal), only ever raised; evaluated on closes for the next session's stop level, filled intraday like any stop.
- **Time stop**: if the target has not been hit after **15 sessions** held, sell everything at the next open. After the partial, the remainder is capped at **40 sessions** total.
- Gap and same-bar rules as in §1.

## 5. What had to be built (done 2026-12-02; see Status)
- `StrategyConfig` kind `range_reversion` (frozen, versioned, rules text, sources) and entry evaluation using `readRange` (done as a detector; wiring pending).
- Position engine extensions the other strategies do not need: per-trade stop price (not a fixed 8%), a target price, a **partial sell** (two ledger rows, one closed-trade record with combined P&L and R vs. the initial risk), a trailing stop and breakeven move, and the 15/40-session time stops. Plus unit tests on each (gap through target, stop-and-target in one bar, partial on one share, etc.).
- New account `range_reversion` ($10,000, forward-only, starts the next daily run after enabling; no backtest numbers shown).
- Overview/Paper/Strategies pages pick the 5th strategy up automatically; Strategies page gets this explanation; the stock detail chart gets an overlay: range band (RL–RH with thirds), floor node band, POC and VAH lines (all from the stored daily bars; feasible with the existing chart's price lines), plus a checklist like the other strategies.

## 5b. Shelf edges (added after Jeremy's t2314u correction)
"Floor" in §2 is a **local** node: the busiest bin of a 24-bin profile of the last 20 sessions, lower third. Jeremy's shelf is different: the **heavy zone over the lookback window (shorter of full history and 3 years; full history for ALAB), with a top edge** (ALAB: zone $36–216, top edge $215.7, thin above; defined in [LQUID-PHASE-MODEL-SPEC.md](LQUID-PHASE-MODEL-SPEC.md), "Volume shelf and its edges"). The two answer different questions: the local floor is where this range's buyers absorbed selling; the shelf edge is where the big historical supply or demand sits. When a range forms *at the top edge of the shelf, coming from above*, the edge is resistance, and a target at or above it (like VAH $224.86 for ALAB, vs. the edge $215.7) runs into it. Nothing in the rules changed; the shelf-edge read is only recorded and displayed. Possible later use (decision 1b): cap the target at the shelf top edge, or require the range to sit inside the zone. Neither is enabled. Stocks with under 2 years of history carry a low-confidence flag on the shelf.

## 6. Decisions I need from Jeremy (my defaults in bold)
1. "Floor" = the **highest-volume node** in the lower third (support, where buyers absorbed). If you meant a **low-volume** node (a thin area price slices through), say so; the profile code supports either but the exit logic changes.
1b. Shelf edge: **record and display only** (no rule change). Alternatives: cap the target at the shelf top edge; require the range to be inside the full-history zone.
2. Window **20 sessions** (alternatives: 15 or 30).
3. Target = **VAH** (upper value area). Alternative: POC (nearer, higher win rate, smaller wins).
4. Stop distance cap **12%** and reward:risk **≥ 1.5**; these decide how many volatile names qualify.
5. Market filter: **none** (the pullback strategy has none either; the breakout strategy requires SPY above its 200-day). Ranges after dips are more dangerous in a falling market; want SPY > 200-day required?
6. Earnings blackout of 5 sessions: **yes** (new, not in the other strategies).
7. Partial size **50%**, trail **3 × ATR**, time stops **15 / 40** sessions.

## 7. What the rules say about ALAB right now (2026-12-02 close, $207.54)
**No signal, and not a valid range at all today.** Window 2026-11-04 … 12-02, range $167.14 – $240.05 (W = 2.9 × ATR; ATR(14) = $24.83, about 12% of price).
- ✓ Prior decline: midpoint is 48% below the prior-60-session high close (~$390 on 2026-10-06).
- ✗ Width: 2.9× ATR, just under the 3× minimum (ALAB's daily swings are so large that a $73 range is less than three average days' range).
- ✓ Oscillation: closes in the lower third 3 times, in the upper third 5 times — it has been bouncing.
- ✓ Floor node: highest-volume lower bin $188.41–$191.44 (1.0× an average bin — barely above average); floor intact (lowest close in the last 5 sessions $190.34).
- ✗ Entry zone: the close is 55% of the way up the range, not in the lower third (≤ ~$191.4).
- ✗ Stop: floor − 0.5 ATR = $175.99, 15.2% below the close (cap 12%).
- ✗ Reward:risk: POC $211.19, value area $191.44–$224.86; to the VAH is +$17 vs. $31.5 of risk = 0.55:1 (needs 1.5).
Across the last 25 sessions the rules never produced a signal on ALAB; the only partial read was 2026-11-30 (valid range, close in the upper zone). In plain words: ALAB has been choppy and volume-heavy between ~$180 and ~$230 for a month, with a volume floor near $190, but with its volatility a lower-third entry would have a 12–15% stop and little room to the upper value area. If Jeremy wants ALAB-like names to qualify, that is a choice about the stop cap / ATR width, to be made now, not tuned later.
