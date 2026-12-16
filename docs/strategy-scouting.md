# Strategy scouting

How lquid looks for new strategies, and what is queued. Scouting feeds the **bench** (`strategy-lifecycle.md`): a scouted idea is built as a locked strategy version, starts on the bench with its own paper ledger, and is promoted to a desk only on forward results. Nothing here is advice; paper only.

## Process (weekly)
1. The Friday lifecycle review (docs/strategy-reviews/) lists the bench, its stats, any scouting additions since the last report, and the **next queued idea** while the bench has room (at most 8 families on the bench; a strategy and its `_live` twin count as one family, Dec 14).
2. If the bench has room and an idea is queued, build it as a new strategy version: config in `core/strategies.ts` with sources and `rulesText`, tests, a 4-character ID in `client/src/lib/floor/strategyCode.ts` and `docs/floor/strategy-ids.md`, an entry in `CANDIDATES` (`lquid.config.ts`), and the first placement on the bench (the registry logs it as `scouted`). Rules are fixed before any lquid data is looked at.
3. New ideas come from published sources only: books and papers, widely documented trading rules, and the lquid weekly journal's own questions. Add them to the queue below with their source.
4. A candidate that never trades (12 weeks, under 3 entries) or stays poor after an adjusted version is retired by the review; one that earns it is promoted. No candidate is ever tuned on a backtest.

## Criteria for a candidate
- **Rule-based and complete:** entry and exit can be written as exact rules with no discretion, deterministic from the daily bars we already have (Yahoo daily OHLCV, SPY for the market series). Intraday bars (1h, 15m) are available too; the first three candidates use daily bars, intraday ideas wait for a second round.
- **Published or widely known, with sources noted:** an author, book, paper or well-known write-up we can cite. Where our restatement differs (next-open fills, a project stop), say so in the config.
- **Fits our data and universe:** the 250-stock lquid universe, daily bars, fills at the next open, 5 bp cost per side. No fundamentals feed, no options, no order book.
- **Shorts are allowed on the bench, paper only** (Jeremy, Dec 13, 2026, 3:07 PM CT: "Yes, go ahead and add the shorts to").
  - They run on the short side ([SHORT-SIDE-SPEC.md](SHORT-SIDE-SPEC.md)) and can never be promoted.
  - This does **not** cover the portfolio, the desks, live trading or step 6 (readings on every order).
  - The lifecycle's "possible short" flag is still a note, not a strategy.
- **Distinct enough to learn something:** a different driver or holding period from the active set (mean reversion, trend following, relative strength, event drift), not a re-skin of one already running.
- **Enough trades to judge:** it should produce a few signals a week on 250 stocks, so 30 closed trades arrive in months, not years.
- **Fixed risk rails:** the same 8% protective stop family, time stop and sizing rule as the rest (or the published stop where it can be expressed), stated in the config.

## Built now (on the bench since the 2026-12-09 close; VRTN, VRTS, TSHS and TSHL since the 2026-12-14 close)
| ID | Strategy id | Idea | Source |
|---|---|---|---|
| **IBSR** | `ibs_reversion@1.0.0` | Internal bar strength reversion. Buy at the next open after a close in the bottom fifth of the day's range (IBS = (close - low) / (high - low) below 0.2) while above the 200-day average and over $5. Sell at the next open after IBS closes above 0.8; 8% stop; 7-session time stop. | QuantifiedStrategies.com, "Internal Bar Strength (IBS) Indicator Strategies" (buy IBS < 0.2, sell IBS > 0.8); Quantpedia, "Internal Bar Strength (IBS) Mean Reversion Strategy"; "The IBS Effect: Mean Reversion in Equity ETFs", QUSMA working paper (2013); Alvarez Quant Trading, "Internal Bar Strength for Mean Reversion" (2022). The 200-day filter, stop and time stop are project rails in the Connors and Alvarez style, fixed in advance. |
| **TRTL** | `turtle_breakout@1.0.0` | Turtle System 2. Buy at the next open after a close above the highest high of the prior 55 sessions (price over $5; every signal taken). Sell at the next open after a close below the lowest low of the prior 20 sessions. Stop 2 x ATR(14) below the signal close, capped at 8%; 60-session time stop. | Curtis M. Faith, *Way of the Turtle* (2007) and "The Original Turtle Trading Rules": System 2 enters on a 55-day breakout, exits on a 20-day low, 2N stop; channel breakouts after Richard Donchian. Restated for daily bars and next-open fills (the Turtles bought on the intraday touch); the 2N uses ATR(14), the cap and time stop are project rails. |
| **RSHI** | `rs_line_high@1.0.0` | Relative-strength line at a 52-week high. Buy at the next open when the stock's close divided by SPY's close is above its highest value of the prior 251 sessions, the close is above the 200-day average and over $5. Sell at the next open after a close below the 50-day average; 8% stop; 126-session time stop. | William J. O'Neil, *How to Make Money in Stocks* (the RS line making a new high marks a leader); Investor's Business Daily, "Use The Relative Strength Line To Identify Emerging Leadership" (2015); Stan Weinstein, *Secrets for Profiting in Bull and Bear Markets* (1988; Mansfield relative strength); rule restated as in Clear Tape's "RS Line New High" (RS line against SPY above its prior 252-session high). The published signal has no exit; the 200-day filter, 50-day exit, stop and time stop are project rails. |
| **VRTN** | `value_return@1.0.0` | Back to value after a failed push low. Profile = the 64 sessions ending before a 3-session push window. A close in the window below the value-area low on a thin row (under 25% of the busiest row), then the signal close back inside value. Stop = push low − 0.5 × ATR, at most 8% below; target = POC (sell all), at least 1:1; no earnings within 5 sessions; 10-session time stop. Spec: [VALUE-RETURN-SPEC.md](VALUE-RETURN-SPEC.md). Approved by Jeremy on 2026-12-13; bench from the 2026-12-14 close. | Dalton et al., *Mind Over Markets* (failed auctions, return to value); Steidlmayer, *Markets and Market Logic*; Jeremy's AON read (2026-12-13). Rules fixed before any outcome was seen; the pattern scan counted states only. |
| **VRTS** | `value_return_short@1.0.0` | **Short, bench only.** The exact mirror of VRTN: a thin push above the value-area high of the 64 sessions before the push window that closes back inside value. Short with the target at the POC; stop = push high + 0.5 × ATR, at most 8% above; at least 1:1; no earnings within 5 sessions; 10-session time stop. Spec: [VALUE-RETURN-SHORT-SPEC.md](VALUE-RETURN-SHORT-SPEC.md). | Mirror of VRTN (Dalton; Steidlmayer); Jeremy's AON high (2026-12-13). Numbers copied from VRTN, none from outcomes. |
| **TSHS** | `two_shelf_short@1.0.0` | **Short, bench only.** Two formed shelves stacked with a thin gap, the lower formed first, price rose above the upper and came back. A close below the upper shelf into the gap; short with the target at the lower shelf; stop = highest high at the upper shelf + 0.5 × ATR, at most 8% above; at least 1:1; 10-session time stop. Spec: [TWO-SHELF-SPEC.md](TWO-SHELF-SPEC.md). | Jeremy's two-shelf read (2026-12-13); low-volume areas are crossed fast (Dalton; Steidlmayer). |
| **TSHL** | `two_shelf_long@1.0.0` | The same stacked pair after price came back to the lower shelf: a close back up out of it into the gap; buy with the target at the upper shelf; stop = lowest low at the lower shelf − 0.5 × ATR, at most 8% below; at least 1:1; 10-session time stop. Spec: [TWO-SHELF-SPEC.md](TWO-SHELF-SPEC.md). | As TSHS. The only new number ("formed" = 5 of 64 closes) is reasoned, not from outcomes. |

Unverified claims: the sources describe the rules and their authors' results. Nothing here was fitted to lquid data, and none of it is verified on our data until the forward record says so.

## Queue (not built; next first)
| Idea | Source | Driver |
|---|---|---|
| Bollinger band (20, 2) lower-band close above the 200-day average, exit above the 20-day average | John Bollinger, *Bollinger on Bollinger Bands* (2001) | mean reversion |
| NR7 narrow-range day, buy a close above its high next day | Toby Crabel, *Day Trading with Short Term Price Patterns and Opening Range Breakout* (1990) | volatility contraction |
| 50-day over 200-day average crossover (golden cross) with a market filter | widely published trend rule (Faber, "A Quantitative Approach to Tactical Asset Allocation", 2007, for the 10-month average variant) | slow trend |
| Intraday: first-hour opening range breakout on the 15-minute bars we already store | Toby Crabel (1990) | intraday momentum (second round) |

## Ideas from Jeremy (notes only: not queued, not built)
Jeremy's own setups for the short-term half of his money. They are not published-rule bench candidates (above), and no
work starts until Jeremy decides; a strategy built from one gets its own spec with a reason, goal and exit (CLAUDE.md hard rule 3).

**Volume-profile shelf ladder** (noted Dec 16, 2026; Jeremy wants to see how the ALAB channel strategy does first)
- **Setup:** after a big downtrend, price holds on a high-volume shelf and goes sideways.
- **Entries:** one buy ladder on that upper shelf. A second ladder only if price drops through the thin-volume gap to the
  next shelf down.
- **Risk:** no stop, only on stocks Jeremy is comfortable owning long term.
- **Breakout:** if price breaks out above the shelf, keep a runner toward the prior highs.
- **Testing:** run it alongside the ALAB channel ladder ([ALAB-CHANNEL.md](ALAB-CHANNEL.md)); the two might be combined
  later. It might also suit another stock Jeremy holds that is acting similarly.
- **Context:** this sleeve is Jeremy's short-term half (the other half sits with a long-term advisor), aiming for 10-20%
  swing trades.
- **Related here:** the shelves and thin gaps are the same volume-at-price reads as the two-shelf pair (TSHS / TSHL) and
  the Patterns page; those have stops and fixed targets, this would not.

## Log
| Date | Added | Note |
|---|---|---|
| 2026-12-09 | IBSR, TRTL, RSHI | first scouting round, on the bench from the 2026-12-09 close |
| 2026-12-13 | VRTN | value_return@1.0.0 from Jeremy's AON read and the pattern scan; spec reviewed by Captian (changes A to E), approved by Jeremy 2026-12-13 2:53 PM CT; on the bench from the 2026-12-14 close |
| 2026-12-13 | VRTS, TSHS, TSHL | Short side (bench only) approved by Jeremy at 3:07 PM CT; value_return_short mirrors VRTN; the two-shelf pair was delegated by Jeremy at 3:10 PM CT, specs reviewed by Captian and Claude with no changes to the numbers; on the bench from the 2026-12-14 close |
| 2026-12-13 | VRNL, VRSL, TSSL, TSLL, TRLL, HI5L | Intraday "_live" versions of value_return, value_return_short, two_shelf_short, two_shelf_long, turtle_breakout and high52_momentum (docs/INTRADAY-TRIGGER-SPEC.md; Jeremy 3:31 PM CT; Captian review, decisions a to d): rules unchanged except trigger timing and the prior session's ATR in the stop; bench only from the 2026-12-14 session; the bench now holds 13 families (the 8 limit is soft, open item for Jeremy) |
