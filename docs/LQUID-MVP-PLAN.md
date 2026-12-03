# LQUID MVP plan (one page)

Goal: see [BUSINESS-GOAL.md](BUSINESS-GOAL.md) — make profit on trades by finding an edge and magnifying it.
Mode: **paper only** (`TRADING_MODE=paper`, live trading not built). Single user.

## How we judge the strategy
- **No backtest-driven design.** Rules come from published, well-known practice and are locked.
  No parameter tuning on historical data.
- **Forward paper trading from the go-live date is the only scorecard**: win rate, average R,
  total R, drawdown (equity % and R), tracked per strategy version.
- History was used once, only as a sanity replay to confirm the rules are not broken. Counts only,
  no P&L: over 2017–2026 on 88 stocks the rules fired 1,212 times (~1.5 signals per stock per year,
  0.6% of stock-days; every year had signals; 2022 only 10, as expected when the market filter is off).
- Rule changes ship as a **new version** (`base_breakout@1.0.1`, …). Every order/position records
  its version, so an A/B split can be added later by running two versions side by side (not built now).

## Strategy: `base_breakout@1.0.0` — flat-base breakout on volume
Source: William J. O'Neil, *How to Make Money in Stocks* (CAN SLIM: flat base ≥5 weeks, ≤~15% deep,
buy on pivot breakout with volume ≥40–50% above average, buy ≤5% past pivot, 7–8% loss cut,
take gains at 20–25%, only buy in a market uptrend); trend filter as in Mark Minervini's
Trend Template (*Trade Like a Stock Market Wizard*).

| | Rule (locked) |
|---|---|
| Market filter | SPY close > its 200-day SMA |
| Stock trend | close > SMA50 and SMA50 > SMA200 |
| Base | prior 25 trading days (~5 weeks); (high − low) / high ≤ 15%; base high = pivot |
| Trigger | today's close > pivot, yesterday's close ≤ pivot, volume ≥ 1.4× 50-day average |
| Entry | next session's open, only if open ≤ pivot × 1.05 (else skip) |
| Stop | 8% below the fill (gap through stop fills at the open) |
| Target | 20% above the fill (if stop and target touch the same day, count the stop) |
| Sizing | risk 0.5% of equity per trade → ~6.25% of equity per position |
| Caps | ≤15% of equity per stock, ≥20% cash, 1 position per stock |
| Drawdown | pause new entries at −10% from high-water mark until Jeremy reviews |
| Costs | 0.05% slippage per side |

Why this one: Jeremy's case (ALAB) is a base/accumulation question; a breakout from a tight base on
volume is the classic, documented way to act on accumulation with a defined stop and fixed % risk.
The phase read (accumulation / markup / distribution / markdown) is shown for context only; it does
not change the rules.

## Data
- Daily bars, split-adjusted, 10 years, from Yahoo's public chart endpoint (no key) until Alpaca
  paper keys exist; then Alpaca market data (`ALPACA_PAPER_KEY`, `ALPACA_PAPER_SECRET`,
  `ALPACA_DATA_FEED`) with Yahoo as fallback. Cached in Mongo (`lq_daily_bars`).
- Only completed sessions are used (today counts after 16:30 ET). No fill without that day's bar.
- Data guard: a >3× day-over-day jump rejects the series (ticker change / unadjusted split).
- Universe: ALAB + 84 liquid US stocks across sectors, including weak names (INTC, PYPL, PTON …).

## Modules
- **Kept**: NestJS auth/users, Mongo (Atlas), Vue shell, lquid login/register.
- **Removed** (tag `legacy-thesis-mvp` keeps them): thesis, chat/Claude, Binance market data and
  crypto paper trading, overlays, real trades, scratchpad, DCA, alerts, dashboard, global memory, Redis.
- **New** `server/src/lquid`: `core/` (indicators, phase, locked strategy config, fixed stop/target
  stepping, scorecard — pure functions with tests), data service, analysis/screener, paper engine
  (append-only ledger, equity snapshots), daily scheduler (Mongo-recorded, runs after 17:00 ET weekdays).
- **UI**: Overview (paper scorecard, next-open signals, ALAB read), Stocks (screener), stock detail
  (chart, phase evidence, rule checklist, breakout plan), Strategy (locked rules + sources), Paper
  trading (positions, orders, closed trades, ledger).

## MVP definition of done
1. Deployed at lquid.ai behind the gate; register/login works; Jeremy's account untouched.
2. Daily job runs on its own after the close, refreshes bars, advances the paper account, re-screens.
3. Every number on screen traces to stored bars or ledger rows.
4. ALAB read visible with the exact rule checklist.
5. Unit tests pass; client type-checks and builds.
6. Only ask of Jeremy: Alpaca paper keys in `server/.env` (optional for MVP — Yahoo works without).

## Later (not now)
Alpaca paper order routing behind the same broker seam; A/B of two strategy versions; intraday
stop checks; live trading only with Jeremy's explicit approval.
