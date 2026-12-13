# Intraday triggers (live_trigger@1.0.0; built, bench)

**Status:** built, bench only, Dec 13, 2026, forward from the **Dec 14, 2026** session. Reviewed by Captian on Dec 13
(changes 1 to 8, decisions a to d). Paper only.

**Jeremy (Dec 13, 3:31 PM CT, verbatim):** "if there's an opportunity that comes up and it looks good, we don't have
to wait for a certain time period. We're just looking for the right conditions. If we meet those conditions at any
point, then I say we go ahead with it."

## What was built (decisions a to d)

**(a) Six "_live" bench families**, each 1.0.0 of its own family, with a `parent` field pointing to its close-based
parent so reports can pair them:

| Live family | Parent | ID |
|---|---|---|
| value_return_live | value_return | VRNL |
| value_return_short_live | value_return_short | VRSL |
| two_shelf_short_live | two_shelf_short | TSSL |
| two_shelf_long_live | two_shelf_long | TSLL |
| turtle_breakout_live | turtle_breakout | TRLL |
| high52_live | high52_momentum | HI5L |

- The close-based parents keep running unchanged.
- The bench goes from 7 to 13 families. **Open item for Jeremy:** the "at most 8 on the bench" limit is soft (report
  text only), and Captian accepted going past it.

**(b) The one stated rule change:** a live version's stop uses the **prior session's ATR(14)**, because today's ATR
needs today's full range. Everything else is the parent's rules. A test proves that when the only quote of the day
is the close, each live version makes exactly the parent's decision with the prior session's ATR.

**(c) Range reversion stays on the close.** Its 20-session window includes today: today's high, low and volume set
the range, the profile and the floor. Today's close counts in the oscillation and floor-intact checks, and its ATR
includes today. Running it intraday would change the rules, not only the timing.

**(d) Next round:** switch HI52 in the portfolio to intraday (order, open-fill, skeptic, news veto, weights,
reservations, job queue), with reason, goal and exit quoting Jeremy's 3:31 PM words. Today only HI52_live runs, on
the bench.

**How it works:**

- **Live job:** `IntradayTriggerService` (`intraday-trigger.service.ts`).
  - It runs every 5 minutes, **9:30 to 16:00 ET on trading days** (holidays and early closes from market-time). It
    is off with `LQUID_SCHEDULER=off` or `LQUID_LIVE=off`.
  - **Context:** frozen from completed daily bars at the first sweep of the day.
  - **Armed list:** pairs whose trigger is within 1 × ATR of the prior close. Every 15 minutes it is re-armed from
    the provisional watch's universe quote sweep (read-only).
  - **Sweep:** batch quotes for armed symbols (20 per call, 1 s apart). The condition is read on the live price and
    must hold on two consecutive sweeps.
  - **Fill:** that quote plus 5 bp slippage plus the 5 bp cost, with the same cancel rules at the stop or target.
    The quote's own timestamp gives the **measured delay**, stored on the trade.
  - It writes only `lq_bench_trades`.
- **Entry-day leak fix (change 1):** the nightly bench run settles an intraday entry's first day on data **after the
  fill only**: quotes seen after it, plus 1h bars that start after it. The hour that holds the fill counts only if it
  reaches the stop (stop wins), never for the target. From the next session on, daily high and low apply as for every
  bench trade. Tests: a pre-fill low below the stop does not stop the trade.
- **Replay backstop (change 5), flagged `live.replay`:** at night, triggers the sweeps missed are replayed on that
  session's stored 1h bars. The condition must hold at two consecutive hourly closes, and the fill is the next hour's
  open plus slippage. **Limit:** a stock can move more than 1 ATR between 15-minute re-arms and be missed live. The
  replay catches it later and less precisely.
- **Deviation from stage 1:** there is no separate "fill at the open" rule. Spark gives no clean opening print, so a
  condition already true at the open is filled by the guard at the first two sweeps (9:35 and 9:40 ET), like any
  other.
- **No weekly trigger moves (change 7):** no strategy has a weekly trigger. Cipher uses weekly and monthly as context
  and stays on the close.
- **Portfolio unchanged:** a golden of every portfolio strategy's checks, setups and fill decisions, recorded before
  this build, is byte-identical after it (`core/golden/portfolio-decisions-golden.spec.ts`). The kept-close bench
  strategies and the long engine are byte-identical too (`bench-long-golden`, `locked-golden`).

Tests:

- `core/live.spec.ts`: equivalence, the stated ATR change, no look-ahead, arming, the guard, entry-day leak;
- `intraday-trigger.service.spec.ts`: hours gating, the two-sweep fill, the nightly entry-day settle.

The stage 1 design follows, kept for reference.

## 1. Inventory: how every strategy works today

Daily strategies are decided by the nightly job after 5 PM ET on the completed daily bar. Pending orders fill at the
next session's open: the open-fill job uses 1-minute charts at the open, with the nightly job as backup. Stops and
targets are tested on each later daily bar's high and low, with the stop winning when a bar touches both and a gap
filling at the open. They are **not watched live**; the 5-minute mark refresh only updates prices.

Trade counts are from the Dec 11 lifecycle report, so open positions are not shown. Jeremy's floor shows open
DBL7 longs, for example AON, GILD, ADSK and ARM.

| Strategy (ID) | Tier | Trigger today (completed bar) | Fill | Forward trades |
|---|---|---|---|---|
| pullback_rsi2 (PRSI) | active | RSI(2) of daily closes low, above the 200-day | next open | 3 entries |
| base_breakout (BRKO) | active | close breaks the base pivot on 1.5× average **volume** | next open, buy-zone cap | 0 |
| pead (PEAD) | active | earnings reaction day: close and **volume** vs normal | next open | 2 entries, 1 closed |
| cipher_confluence v1.0.0 and v1.1.0 (CIPH) | active, both versions | daily WaveTrend green dot (from closes), weekly and monthly as context; the current week is a partial bar as of the close | next open; v1.1 uses a shelf stop | 1 entry, 1 closed |
| range_reversion (RNGR) | active | close in the lower third of a 20-session range, above the volume floor | next open, buy-zone cap | 3 entries, 2 closed |
| double7_pullback (DBL7) | active | **7-day closing low** above the 200-day | next open | 8 entries, 2 closed (most active) |
| high52_momentum (HI52) | active | close at a 52-week high, with momentum | next open | 5 entries, 2 closed |
| wolfe_wave (WLFW) | active | point 5 **confirmed 3 sessions later** as a swing low | next open, R:R cap | 0 |
| ibs_reversion (IBSR) | bench | **IBS** = where the close sits in the day's range | next open | 69 entries |
| turtle_breakout (TRTL) | bench | close above the 55-day high (the original Turtles bought the intraday touch) | next open | 5 entries |
| rs_line_high (RSHI) | bench | RS line (close ÷ SPY close) at a 252-day high | next open | 14 entries |
| value_return and value_return_short (VRTN, VRTS) | bench | close back inside value after a thin push | next open | none yet (start Dec 14) |
| two_shelf_short and two_shelf_long (TSHS, TSHL) | bench | close through a shelf into the gap | next open | none yet (start Dec 14) |
| range_reversion_1h and _4h | active (intraday sleeves) | range rules on **completed 1h or 4h bars** | next bar's open | live |
| session_model (SESM) | active | ES/NQ 15-minute session rules, checked every 5 minutes from 8:30 to 3:10 CT | within 10 minutes of the signal | live |
| LAB first-pullback | record only | 1-minute simulation, 6:00 to 9:45 CT | simulated | lab only |

**Intraday data and jobs that exist today** (all on the shared Yahoo access, which is unofficial and rate-limits
with HTTP 429; every job backs off):

| Job | What it fetches | Cadence | Calls |
|---|---|---|---|
| `intraday.service` | 60-minute bars | each completed 1h bar plus a **2-minute delay** (5-minute tick), with 400 days kept | 250 per hour, 0.4 s apart |
| Open-fill | 1-minute charts at the open | every minute | pending daily orders only |
| Provisional watch | **batch quotes** (spark, 20 symbols per call, 1 s apart) for the universe, recomputing entry conditions with the live price as a provisional close | every 15 minutes, 9:45 to 15:59 ET | about 13 per sweep |
| Mark refresh | the same batch quotes, open positions only | every 5 minutes | a few |
| Session model | ES/NQ 15-minute bars | 5-minute pass | small |
| LAB | 1-minute charts | 10-minute pass, mornings only | up to 40 |
| News top-ups | Yahoo news | 10-minute scheduler tick | not price data |

## 2. Design

**The intent:** a strategy enters when its condition is met during the session. Everything slow stays exactly as it
is today.

- **Slow context, frozen at the open.** These come from completed bars only, as of the prior close, and are frozen
  for the session, so nothing repaints:
  - profiles, shelves, VAL, VAH and POC;
  - ATR, the 200-day and other trend filters;
  - the earnings blackout, the $5 filter and the push or trigger-window sessions;
  - weekly and monthly context from **completed** weeks and months (Cipher today uses the partial week as of the
    close; the intraday version would use the week as of the prior close).
- **The live trigger.** The condition is re-read on the live price. For example, "close back inside value" becomes
  "trades back inside value", and "close below the upper shelf" becomes "trades below it".
- **Cadence and source:** Yahoo batch quotes, the same as the provisional watch, every **5 minutes**, for an **armed
  list** only: symbols whose frozen trigger level is within 1 × ATR of the last price.
  - The 15-minute universe sweep that already exists refreshes the armed list.
  - Spark quotes give a last price, not bars or bid/ask.
- **False-trigger guard, one rule for all:** the condition must hold on **two consecutive 5-minute sweeps**, at least
  5 minutes apart. This is reasoned (a single print can be a spike, and 5 minutes of persistence is the smallest our
  data can show), not tuned.
- **Fill:** the first quote after the guard confirms, plus **5 bp slippage** on top of the existing 5 bp cost per
  side. This is reasoned as an allowance for the delayed quote and the half-spread, fixed and not tuned.
  - **Assumed data delay:** quotes up to 2 minutes old, as the 1h job already assumes. Spark returns
    `regularMarketTime`, so the delay can be **measured** and logged per fill instead of assumed.
- **Gaps:**
  - If the session opens already past the trigger (condition true at the open), fill at the open, as today.
  - If it opens through the stop or target, cancel, as today.
- **Stops and targets:** keep testing them on bar high and low, as today. That gives the same simulated price, and the
  "stop wins" rule already resolves ambiguity. Live monitoring would change when we *show* an exit, not the simulated
  P&L. Showing them live (an alert or mark) is display work, not a rule change.
- **Look-ahead in tests:** the evaluator gets (a) the context frozen from completed bars and (b) the quote stream up to
  time *t*. Tests assert that changing any quote after *t*, or the day's final bar, never changes a decision at *t*.
  A nightly backstop for missed sweeps would replay the stored **1h bars** conservatively: it triggers only if a
  completed hour's close met the condition, and fills at the next hour's open. It is flagged as a replay.
- **Capacity:**
  - Today's load is about 250 (hourly bars) + 52 (provisional) + about 12 (marks) = **about 315 calls an hour**.
  - Armed-list sweeps add about 1 to 3 calls every 5 minutes (12 to 36 an hour).
  - A full-universe 5-minute sweep would add about 156 an hour (about 470 total). That is probably too heavy on the
    shared IP, so armed list only.

**Which strategies move and which keep the close:**

| Move to intraday triggers | Why it fits |
|---|---|
| VRTN, VRTS | "back inside value" is a price level from frozen context |
| TSHS, TSHL | "through the shelf" is a price level |
| TRTL | a 55-day-high breakout is a level; intraday is closer to the original Turtle rule |
| HI52 | a 52-week-high breakout is a level |
| RNGR (daily) | "in the lower third, above the floor" is a zone from a frozen range |

| Keep the close | Reason |
|---|---|
| IBSR | IBS **is** where the close sits in the day's range |
| DBL7 | defined on a 7-day **closing** low (Connors), with a close-based exit too |
| PRSI | RSI(2) of closes; the source was tested on closes |
| BRKO | needs the day's full **volume** (1.5× average); a partial day can't be compared |
| PEAD | needs the reaction day's close and volume |
| CIPH (both versions) | WaveTrend and its dots are computed from closes |
| WLFW | point 5 is only confirmed 3 sessions later |
| RSHI | the RS line is close ÷ SPY close; it could be read live, but it is a published close rule, so later if at all |
| range_reversion 1h/4h and SESM | already intraday; their bar is the unit |
| LAB | record only, unchanged |

**Versioning (my recommendation):**

- Each moved strategy ships as **a new version with rules unchanged except trigger timing**, for example
  value_return@1.1.0 and turtle_breakout@1.1.0.
- **The new versions start on the bench, and the current versions keep running exactly as they are.** The bench is a
  separate ledger, so the comparison costs no portfolio cash, caps or desks. A second portfolio account per strategy
  (the Cipher precedent) would split the 20% sleeve budgets and the floor. Promotion goes through the lifecycle.
- **VRTN, VRTS, TSHS and TSHL:** I **disagree with changing them in place.** Their close-based 1.0.0 versions start at
  tomorrow's close as built, before any intraday code can exist. Running 1.0.0 (close) next to 1.1.0 (intraday) on
  identical rules is the cleanest test of Jeremy's point. Changing them in place would discard that and still miss
  tomorrow.

## 3. Limits and disagreements

- **Many strategies cannot honestly move.** About half are defined on closes or full-day volume. Moving them changes
  the strategy, not the timing, which is why they keep the close above.
- **Data:** spark quotes are a last price only, with no intraday bid/ask, no per-symbol intraday volume at that
  cadence and an unverified delay. Simulated intraday fills are therefore **optimistic** compared with real execution.
  The slippage allowance only partly covers that.
- **More whipsaw:** an intraday trigger can fire and fail within the same day. The daily close is itself a guard, and
  removing it is exactly what the version comparison measures.
- **Live trading readiness:** none. This is a paper simulation of intraday entries.
