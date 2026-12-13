# ARM-style short ("ramp fade"): what is clear and what is missing (STOPPED, questions for Jeremy)

**Status:** not a spec yet, Dec 13, 2026. Jeremy's yes on the shorts (3:07 PM CT, "Yes, go ahead and add the shorts
to") covers this idea, bench only. But several rules were never settled, and Claude must not invent them (Captian,
round S1). This page lists what Jeremy actually said and what is missing. Nothing gets built until the missing rules
are answered. The engine side is [SHORT-SIDE-SPEC.md](SHORT-SIDE-SPEC.md).

## What was actually discussed

- **Jeremy (Dec 13, ARM charts):** "there's a huge buildup, and then I just can't hold that volume, and then it drops
  down, and you can almost see where it's dropping down to."
- **Jeremy (Dec 13):** "a trading strategy that might look for a stock that has, stable price range for 1 year, and
  then a 50% or greater ramp up over 5 time frames or something like that, and volume that isn't supporting it."
- **Claude's ARM read** (as of past dates, no outcomes computed): at the June 18 top, monthly, weekly and daily were
  all "extended over a shelf". At the Sep 23 second push the daily had built a new shelf while weekly and monthly
  still read extended (a conflict). Claude said the short read was "at the top, especially at the failed second push
  on the weekly", and that now, back at the shelf, the drop is mostly done.
- **Pattern scan "extended up" state** (pattern_states@0.1.0) is a *descriptive* state. Its numbers were set to
  describe shapes, not as trade rules:
  - above value, on a thin row;
  - the nearest shelf is at least 35% of the window's range away;
  - at least 60% of the rows in between are thin;
  - the move off the shelf happened within the last quarter of the window.

## Clear enough to use

- **Side and venue:** short, bench only, paper only (Jeremy's yes).
- **Setup idea:** a stable base, then a large, fast ramp, with little volume traded at the new prices.
- **Rough size:** "50% or greater ramp".
- **Direction of the target:** back down toward the shelf or base (Jeremy: "you can almost see where it's dropping
  down to").

## Missing: questions for Jeremy (one decision each)

1. **Timeframe:** daily, weekly or monthly bars? (ARM was read on monthly and weekly; daily fires most often.)
2. **"Stable price range for 1 year":** how stable? For example, the range's high-low width under some % or ATR
   multiple. No number was given.
3. **"50% or greater over 5 time frames":** 50% from where (the base high, or the base average) and over exactly 5
   bars? Jeremy said "or something like that".
4. **"Volume that isn't supporting it":** use the scan's thin-rows measure (the profile at the new prices) or falling
   bar volume during the ramp, or both?
5. **Trigger, the biggest gap:** short as soon as the ramp setup is true, or wait for a sign of failure (for
   example, the first lower high, or a close back under a level)? The ARM discussion pointed to the failed second
   push, but no rule was set.
   - **Jeremy's input, Dec 13, 2026 (3:31 PM CT, on all strategies):** "If we meet those conditions at any point,
     then I say we go ahead with it." His lean is to **enter as soon as the failure condition is met**, without
     waiting for the close ([INTRADAY-TRIGGER-SPEC.md](INTRADAY-TRIGGER-SPEC.md)).
   - That answers the timing part. **What the failure condition is** (a lower high, or a break back under which
     level) is still open. Not built.
6. **Stop:** above the ramp's high, and by how much? The value_return mirror uses 0.5 × ATR with an 8% cap, but a
   ramp's high can be far above the close.
7. **Target:** the base's POC (the shelf), the top of the base range, or a fraction of the ramp?
8. **Time stop:** how many bars, on the chosen timeframe?
9. **Filters:** the same earnings blackout and $5 minimum as the other shorts?

## Expected signal rate

To be recounted once the rules exist. The scan suggests aligned extension is rare: about 6% of monthly windows read
extended up, and all three timeframes lining up is under 1% of days.

## Honest limits

- Ramps that keep going are common. A short placed too early, before any failure sign, fights momentum. That is why
  question 5 matters most.
- Everything in SHORT-SIDE-SPEC applies: gaps and squeezes, the borrow estimate, borrowability and dividends.
