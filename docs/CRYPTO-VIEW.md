# Crypto view (watch + manual holdings only)

> **Requested 2026-12-06 (Jeremy, via Cappy).** Goal: see his own crypto next to LQUID without LQUID ever trading it. Exit: set `LQUID_CRYPTO_SEED=off` for the seed, revert the merge (see DEPLOY-NOTES) to remove the view; the collection can stay.

**Not a strategy.** There are no crypto strategies, paper accounts, orders or signals, and none can be added through this code. LQUID trades stocks only. `server/src/lquid/crypto/crypto.isolation.spec.ts` fails the build if crypto code imports the paper engine, strategies, scheduler or order models, or if trading code mentions crypto.

## What it is
- **Switch:** Stocks / Crypto in the header (also on the dashboard). Stocks is the default. The choice is kept in this browser (`localStorage` key `lquid.view`). It is not synced to the user profile on purpose: a shared profile setting would flip the TV floor when someone switches on a phone. Opening a stock page sets Stocks; opening `/crypto` sets Crypto; the Journal keeps the current view.
- **Crypto page** (`/crypto`): BTC and ETH prices, crypto Fear & Greed, **My holdings** (add, edit, delete, live value and P/L in $ and %), and the Bitcoin halving tracker. The tracker and Fear & Greed also stay on the Journal.
- **Holdings:** collection `lq_crypto_holdings` (`userId`, `asset`, `qty`, `buyPrice` USD each, `buyDate`, `exchange`, `notes`, `source='manual'`). Every endpoint is behind the login and scoped to the signed-in user: `GET /api/lquid/crypto`, `POST /api/lquid/crypto/holdings`, `PATCH` and `DELETE /api/lquid/crypto/holdings/:id`. Assets are a fixed list (BTC, ETH, SOL, XRP, DOGE, LTC, ADA, AVAX, LINK, DOT), so a stock symbol cannot be entered.
- **Prices:** Yahoo (same source as the market journal), then CoinGecko, then the last cached price (shown as "last known"), then the journal's latest BTC/ETH close. Cached 60 s per asset on the server.
- **Math:** cost = qty x buy price; value = qty x price; P/L = value - cost; % = P/L / cost. No price means no value, never a guess.

## Kept out of the stock portfolio
Crypto P/L never enters the paper portfolio's equity, cash, stats, sleeves or any stock total. The crypto code has no access to those models (tested), and `PaperService.portfolioEquity` is tested to ignore it. The one-off seed logs the stock portfolio's equity and document counts before and after it writes.

## Seed
The first holding (0.1 BTC at $49,250, Gemini, 2026-12-04, note "date approximate (Fri or Sat)") is created once on Jeremy's user at boot. A marker in `lq_crypto_meta` stops it coming back if he deletes it.

## Additional lots (2026-12-06)
Seven more manual lots are seeded once on Jeremy's user (idempotent `lotKey` + a marker of applied keys in `lq_crypto_meta`, so a rerun does not duplicate and a later lot can still be added). The original Dec 4 0.1 BTC lot is not changed. The Crypto page shows a per-asset total (qty, cost, average cost, value, P/L) and a per-exchange subtotal. BTC quantities display up to 8 decimals.

## Headline and dashboard tile (2026-12-06)
The Crypto page opens with a large phone-first headline: **"You own {qty} BTC"** — the live sum of that user's BTC lots, always eight decimals, never a hardcoded number. Under it: current value and P/L in $ and %. With no lots, it says "You don't own any Bitcoin yet." The rest of the page (prices, holdings, halving) stays below.

The main dashboard (`/`) always shows a compact **"BTC owned {qty}"** tile under the header (Stocks or Crypto view — the tile is not gated on the toggle), with the same live value and P/L. Tapping it opens `/crypto`. Crypto figures are fetched separately and are never added to paper equity or stock stats.
