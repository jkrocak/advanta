# Volume alignment review (HIGH PRIORITY, for the team)

**Status:** open, review only. Nothing here changes trading. Raised by the owner on Dec 11, 2026, after the market
wall got its volume-by-price column.

## The owner's observation

- Volume matters, and our entries, stops and exits should line up with it.
- Looking at some open trades against volume by price, several seem **way off**: the stop or target sits where volume
  says the opposite.
- Some trades could almost be **flipped to shorts**. Read against volume, where we placed the **stop loss** could
  instead be a **take-profit** level.

## What to review with the team

1. **Per trade (open and closed forward paper trades):** where entry, stop and target sit against the volume profile
   of the bars before entry:
   - the busiest price (point of control);
   - high-volume areas (support or resistance);
   - low-volume gaps (where price tends to move fast).
   Example questions: is the stop just inside a high-volume shelf (likely to be hit, then reverse)? Is the target
   beyond a high-volume wall price must first get through?
2. **By strategy:** whether the guessed stops and targets ([EXIT-REVIEW.md](EXIT-REVIEW.md)) agree or disagree with
   volume as a pattern, not trade by trade.
3. **Shorts:** whether losing setups line up with volume in a way that points to the short side. The lifecycle review
   already flags consistent losers as possible shorts ([strategy-lifecycle.md](strategy-lifecycle.md)); nothing short
   is built.
4. **Data:** the daily bars we store carry volume. The wall's profile helper (`client/src/lib/floor/wallPanels.ts`,
   `volumeProfile`) is display only. A review would need the same computation on the server, recorded per trade as
   measurement only (like the `counterpart` field).

## Rules that still apply

- No change to entries, stops, exits, sizing or sides without the owner's decision, a stated reason, a goal and an
  exit (CLAUDE.md hard rule 3). Any change ships as a new strategy version in its own paper sleeve. The locked version
  keeps running.
- Judge from forward paper trades only, with the minimum samples in EXIT-REVIEW.md. No backtest tuning.
- Nothing random. Accounts and history stay intact.

## Next step

Put this first on the next team review. The first deliverable is a read-only table: each forward trade's entry, stop
and target against its pre-entry volume profile. Then the owner decides what, if anything, to test.
