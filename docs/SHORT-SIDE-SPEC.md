# Short side on the bench (short_side@1.0.0; built, bench)

**Status:** built, bench only, Dec 13, 2026. Reviewed by Captian on Dec 13, with no changes to the numbers (round S2
edits a to c folded in). Paper only, **bench only**, not advice.

Code:

- `core/short.ts` (fill, step and result; separate from the long code);
- `bench.service.ts` (routes `side: 'short'` there);
- `side` and `borrowFee` on `lq_bench_trades`;
- the promotion block in `core/lifecycle.ts` (`noPromote`) and `tiers.service.ts` (`SHORT_FAMILIES`; setting a short
  family active is refused).

Tests:

- `core/short.spec.ts`;
- `bench.service.spec.ts` (stored side-aware R, the runner covering a short, no promotion);
- `core/golden/bench-long-golden.spec.ts`: every long daily strategy run through the bench mechanics, recorded
  before this change and byte-identical after it;
- the existing `locked-golden.spec.ts`.

**Jeremy's decisions (verbatim):**

- Dec 13, 2026: "we're just paper trading, so we can add longs and shorts to the process."
- Dec 13, 2026, 3:07 PM CT: "Yes, go ahead and add the shorts to". Relayed by Captian. This covers this engine
  spec, the mirror short of value_return ([VALUE-RETURN-SHORT-SPEC.md](VALUE-RETURN-SHORT-SPEC.md)) and the
  ARM-style short ([RAMP-FADE-SHORT-SPEC.md](RAMP-FADE-SHORT-SPEC.md)), all bench only.
- **Not covered:** the portfolio, the desks and floor, live trading, and step 6 (readings on every order).

## Reason, goal, exit (CLAUDE.md hard rule 3)

- **Reason:** Jeremy wants to learn both sides of the patterns he reads. A thin push above value that fails, and a
  ramp with no volume under it that falls back (ARM), are short setups. lquid's paper engine is long-only today.
- **Goal:** bench strategies can sell short on paper with the right sign, costs and risk. **Nothing on the long side
  changes:** long strategies, their results, the portfolio, its caps and the floor stay exactly as they are. Tests
  prove it.
- **Exit:**
  - Each short family can be retired on its own through `POST /api/lquid/lifecycle/tier`, which is logged.
  - The whole short side can be removed by reverting its commit. Bench short trades stay as a record.

## Isolation (what does not change)

- **Bench only.** A short strategy is a bench candidate with `side: 'short'` in its config. It lives in its own
  bench ledger (`lq_bench_trades`, with `side: 'short'` on each trade), on its own virtual $10,000 per trade. It
  shares no cash with anything.
- **It can never reach the portfolio.** The lifecycle review may report that a short family *would* qualify for
  promotion, but it must **not** move a short family to active. Promotion stays blocked until a separate portfolio
  short spec exists and Jeremy approves it. Retire and step-back rules apply as usual.
- **The long code paths are untouched:**
  - `decideDailyFill`, `stepPosition`, `stepManaged`, `sizeEntry`, the portfolio caps, the floor and the walls.
  - Shorts use separate, mirrored functions on the bench only.
  - A golden test shows the long bench and portfolio results are identical before and after.
- **Hidden from the floor,** like every bench strategy. Each short gets a 4-character ID for the Trades page bench
  line only.

## Mechanics (daily bars, completed bars only)

- **Signal:** on the close of session *i*, the strategy gives a plan with **stop above** and **target below** the
  close.
- **Entry fill:** sell short at the next open. Cancel if the open is **at or above the stop** or **at or below the
  target**. Fill price = open × (1 − 0.0005): the cost lowers what the short receives.
- **Sizing:**
  - risk 0.5% of $10,000 to the stop: shares = floor(50 ÷ (stop − entry));
  - at most 5% of $10,000 in one stock: shares ≤ floor(500 ÷ entry);
  - fewer than 1 share means skip.
- **Each later session, in this order (conservative, as on the long side):**
  1. An exit queued at the last close covers at this open.
  2. **Stop:** if the high reaches the stop, cover at **max(stop, open)**. A **gap up through the stop fills at the
     open**, which is worse than the stop.
  3. **Target:** if the low reaches the target, cover at **min(target, open)**. A gap down past it fills at the
     open.
  4. **The stop wins** when one bar touches both.
  5. **Time stop:** after the configured number of sessions held, cover at the next open.

  Cover price = price × (1 + 0.0005).
- **8% rail, mirrored:** the stop is at most 8% **above** the signal close.

## Results

| Number | Formula |
|---|---|
| P&L | shares × (entry − cover) − borrow fee |
| Initial risk | shares × (stop − entry) |
| **R** | P&L ÷ initial risk. A gap through the stop can make R worse than −1, and the lifecycle measure clips R to [−2, +3] as it does for longs |

**R is stored, never recomputed:**

- The side-aware R and P&L are written on each short trade when it closes.
- Lifecycle, tier, bench overview and report code must **read the stored `r`**, never recompute R from prices with
  long-side math. Today `BenchService.closedTrades` already reads the stored `r`; the build keeps it that way.
- **Tests:**
  - a closed short trade's stored R flows unchanged into the lifecycle stats (a profitable short shows positive R);
  - a **golden test** shows long bench results and portfolio results are byte-identical before and after the
    short-side change.

**Borrow fee (an estimate, not a quote):**

- **1.0% a year** of the position's entry value, charged per calendar day held: value × 0.01 × days ÷ 365.
- Universe names are large, liquid S&P 500 and Nasdaq-100 stocks, where general-collateral borrow is usually well
  under that. 1% is a deliberately cautious placeholder.
- It is the same for every name, because we have no borrow-rate feed. It is stored on each trade, so it can be
  re-read later.

## Risks and how they are treated

- **Squeezes and gaps:** a short can lose more than its stop on a gap up, for example on news or earnings. Fills at
  the open record that honestly. **A gap up through the stop is the worst case.**
- **Earnings mid-hold:** the earnings blackout covers 5 sessions, but a hold can run 10. So a report can land during
  the trade, and for a short that is when a gap up through the stop is most likely. This is kept on purpose (an exact
  mirror of the long) and is a known limit.
- **Halts:** daily bars show a halt only as a gap. A gap is filled at the next available open with no special rule,
  and it is a known limit.
- **Hard-to-borrow names:** lquid has no borrow-availability or short-interest feed. **All 250 universe names are
  treated as borrowable** at the estimated fee. This is a stated limit, not a check. A real short program would
  need a locate.
- **Dividends:** a short owes any dividend paid while it is open. lquid's bars are split-adjusted, and dividends are
  not stored, so **dividends are not charged**. That flatters shorts slightly. Over a hold of 10 sessions or so it
  is small, but it is a known bias.
- **Drift:** stocks drift up over time, which is a general headwind for any short. Nothing here assumes otherwise.

## News check

The bench runs **no news veto and no skeptic check**, for longs or shorts ([strategy-lifecycle.md](strategy-lifecycle.md)).
So bench shorts get no reversed news check either. Each short strategy keeps its own earnings blackout. The
reversed check (good news blocks a short) belongs to a future portfolio short spec, together with promotion.

## Expected signal rate

Per strategy, **to be recounted** with counts only on data already stored, with no new code before the build.

## Honest limits

- Fills are simulated from daily bars. Intraday order (stop vs target in one bar) is unknown, so the stop is
  assumed first.
- The borrow fee is a single estimate, and borrowability and dividends are not modelled, as above.
- Short results on the bench are compared on R, the same as longs. R does not capture borrow recalls or locates.
