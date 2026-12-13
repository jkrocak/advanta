# Desk strategy IDs (v9 floor)

Each desk tag on the lquid floor shows a **strategy family ID**: one stable 4-character code per strategy, whatever its
version. Versions are ignored (`wolfe_wave@1.0.0` and `wolfe_wave@1.1` are both `WLFW`; `cipher_confluence` and
`cipher_confluence_v1_1` are both `CIPH`). Versions of one family share **one desk** on the floor: their trades and
potential buys are merged on that desk, and its counts are summed.

The tag reads: `[potential buys]  ID  [in trades]`.

| ID   | Family (strategy id)                          | Short name    |
|------|-----------------------------------------------|---------------|
| BRKO | base_breakout                                 | Breakout      |
| PRSI | pullback_rsi2                                 | Pullback      |
| PEAD | pead                                          | Earnings drift|
| CIPH | cipher_confluence, cipher_confluence_v1_1     | Cipher        |
| RNGR | range_reversion                               | Range         |
| DBL7 | double7_pullback                              | Double 7s     |
| HI52 | high52_momentum                               | 52-wk high    |
| WLFW | wolfe_wave (any version)                      | Wolfe Wave    |
| IBSR | ibs_reversion (bench candidate)               | IBS reversion |
| TRTL | turtle_breakout (bench candidate)             | Turtle        |
| RSHI | rs_line_high (bench candidate)                | RS high       |
| VRTN | value_return (bench candidate)                | Value return  |
| VRTS | value_return_short (bench, short)             | Value return short |
| TSHS | two_shelf_short (bench, short)                | Two-shelf short |
| TSHL | two_shelf_long (bench candidate)              | Two-shelf long |
| VRNL | value_return_live (bench, intraday)           | Value return (live) |
| VRSL | value_return_short_live (bench, intraday, short) | Value return short (live) |
| TSSL | two_shelf_short_live (bench, intraday, short) | Two-shelf short (live) |
| TSLL | two_shelf_long_live (bench, intraday)         | Two-shelf long (live) |
| TRLL | turtle_breakout_live (bench, intraday)        | Turtle (live) |
| HI5L | high52_live (bench, intraday)                 | 52-wk high (live) |
| SESM | session_model (no desk)                       | Session model |
| PALC | portfolio_alloc (not a desk)                  | Portfolio     |

Rules (code: `client/src/lib/floor/strategyCode.ts`, tests in `strategyCode.spec.ts`):

- Family = the strategy id in lower case without an `@version` and without a trailing `_v1`, `_v1_1`, `-v2.0`, ...
- A family in the table always gets its ID. IDs are never reused or changed once shipped; a new strategy gets a new
  row here (and in `STRATEGY_CODES`).
- A family not yet in the table gets a stable derived code (first letter + consonants, 4 chars, never one of the
  mapped codes) until it is added.
- Display only: nothing here touches signals, orders or trades.

Bench candidates (IBSR, TRTL, RSHI, VRTN, VRTS, TSHS, TSHL; `docs/strategy-scouting.md`; the shorts VRTS and TSHS can never be promoted) run in the background and have **no desk** until the weekly lifecycle review promotes them (`docs/strategy-lifecycle.md`); then they take a free desk with the ID above.
