# Pattern scan (research only)

**What it is:** a read-only look at where every universe stock sits against its own volume profile, on monthly,
weekly and daily bars. It uses fixed rules (`pattern_states@0.1.0` in `research/patterns/scan.py`). Results show
on the **Patterns** page (`/patterns`) as composite shapes, real examples, the timeframe alignment and a full
table.

**What it is not:** it is not a strategy, a test or a signal.

- It never computes what happened after a window, so it cannot tune anything.
- Nothing reads it to trade.
- Shapes found here become strategies only through the normal route: a written spec with reason, goal and exit
  (CLAUDE.md hard rule 3), then forward paper trading (bench tier first).

**Owner:** Jeremy asked for it on Dec 13, 2026. It is run by hand (Claude or Grok) as part of the strategy
review. It is not scheduled.

## Steps (about 10 minutes)

1. **Download** daily bars for the universe. This is about 250 polite Yahoo calls, roughly 5 minutes. Run it
   outside market hours and not near the nightly job (after 5 PM ET), because the live API uses the same Yahoo
   access.
   ```bash
   cd ~/projects/advanta && nice -n 19 python3 -I research/patterns/fetch.py
   ```
   It saves to `~/lquid-patterns/data/`, outside the repo. Use `--only AON,ARM` for a few stocks.
2. **Scan.** About 1 to 2 minutes, CPU only.
   ```bash
   nice -n 19 python3 -I research/patterns/scan.py
   ```
   It writes `~/lquid-patterns/runs/<date>.json` and `latest.json`. The Patterns page picks it up at once, with no
   deploy needed. It prints the share of each state per timeframe and the alignment counts.
3. **Review** the Patterns page:
   - which shapes are common;
   - which stocks are aligned or in conflict;
   - whether the composites look like what Jeremy sees by eye.
   Check the real examples against the floor cards.
4. **Write the notes** at `docs/pattern-scans/<date>.md` (the date of the run). Keep them short:
   - what was reviewed;
   - what stood out;
   - any shape worth a strategy spec;
   - anything that looks wrong in the rules.

   The page shows these notes. Commit them.
5. **Rule changes:**
   - The thresholds at the top of `scan.py` change only with a written reason. Never change them because a setting
     "found more" or looked better after the fact.
   - Bump `STATES_VERSION` and say so in the notes.
   - Old runs keep their version.

## Rules in one breath

- Each bar's volume is spread over its high-low range, in 24 rows over the window's own range.
- Windows match the floor cards: 40 monthly, 100 weekly and 64 daily bars. Only completed weeks and months are
  used.
- The value area holds 70% of the volume. A shelf is a peak row with at least 50% of the busiest row. A thin row
  has under 25% of it. Accepted means the close's row has at least 50% of it.
- The states are:

  | State | Meaning |
  |---|---|
  | **Extended** | ramped 35%+ of the window's range away from the nearest shelf, within the last quarter of the window, with 60%+ thin rows in between |
  | **Thin push** | outside value for 3 bars or fewer on a thin row |
  | **Failed push** | a thin push that has already closed back inside value |
  | **Shelf break** | closed through a shelf within 3 bars, with half or more thin rows to the next shelf |
  | **Accepted** | outside value with volume building |
  | **Outside value, mixed** | outside value and none of the above |
  | **In value** | inside the value area |

- Each state has a **lean**, the direction a strategy built on it would test forward. It is a hypothesis, never a
  result. Alignment compares the leans of monthly, weekly and daily: aligned, leaning, conflict or quiet.

## Known limits

- The volume at price is estimated from each window's own bars, not from intraday trades
  ([docs/ml/pattern-model-plan.md](ml/pattern-model-plan.md) explains why and what would fix it).
- The universe was picked in Dec 2026 by liquidity, and the last 10 years mostly went up. So "leans down" states
  (extended up, thin pushes up) are common in history. History counts describe how often shapes occur, not how
  they turned out.
- Yahoo data is split-adjusted. A bad print can create a false shape. Check odd examples against the floor card.
