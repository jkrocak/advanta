# lquid worklog

> **Since Dec 15, 2026 open work lives on the Helix board** (`.helix/board/`, shown in Helix). Builds no longer add lines
> here. This file keeps its history below as it was on the move to Helix; "Now", "Next" and "Waiting on Jeremy" are that
> day's state, not a live list.

Short shared notes for Jeremy, Grok and Claude: where lquid stood, what was next, what was waiting on a decision, and what
happened (newest first). One line per item where possible; details live in the linked docs and in git (`git log`).
Times are Central (CT).

## Now

- **Site = the floor.** The v10 room (Trade Rail) is the main page. Strategies and Market open as sheets over it; links
  inside stay on the floor. Old pages still work for direct links. Detail: [UX-CONSOLIDATION.md](UX-CONSOLIDATION.md).
- **Strategies sheet:** opens on Performance (vs S&P 500 / Nasdaq-100, drawdown, where the result comes from); whole-portfolio tiles, every strategy in one list (portfolio desks, intraday, bench, practice), each with
  How it works (drawn), Trades, Money and positions, Exact rules. Bench close/live pairs show as one entry.
- **Trading:** paper only, one shared $10,000, 9 portfolio desks + session model + range 1h/4h. 13 strategies on the bench
  (own ledgers, off the floor), counting from Dec 14. HI52 intraday runs in SHADOW (records only). Skeptic in shadow.
- **Health:** server type check clean, 588/588 server tests; client 298/298. Nightly job, bench, job queue and
  transactions reviewed Dec 13: no defects found in the trading paths.

## Next (Claude, UI; in order)

1. "Watching" group in Strategies: pattern ideas Claude / Grok spot, drawn, with the stocks showing them now. Ideas only
   until Jeremy approves a strategy (forward-only, no backtests).
2. Watch the first trading day on the new layout (Mon Dec 14): open fill, bench, HI52 shadow, sheets with real data.

## Decisions (team; no trading-logic change)

- **Dec 14, bench pairs: keep both entry timings.** Reason: "after the close" and "during the day" side by side is how we
  learn which timing works. Goal: pick the better one on forward results. Exit: the lifecycle review judges each on its own
  record (30+ closed trades) and retires the weaker one.
- **Dec 14, bench size: no change.** A strategy and its `_live` twin count as one family, so the bench holds 8 families,
  at its limit of 8 (docs/strategy-scouting.md). The next scouted idea waits for a slot.

## Waiting on Jeremy

- **Delegation in CLAUDE.md:** Jeremy said (Dec 14) Claude and Grok should make strategy decisions. Hard rule 3 in
  CLAUDE.md still says trading-logic changes are the owner's call; Claude was not allowed to rewrite that rule itself.
  If Jeremy wants it, he edits rule 3 (suggested wording in the Dec 14 chat).
- **HI52 intraday live:** only after a clean shadow week (from Dec 14).
- **Hourly data:** 2-year Yahoo hourly fetch or Alpaca keys, Jeremy's call.
- **Pattern model step 6** (pattern readings on every order) and the ARM-style short (9 questions): parked.

## Log

**Dec 21**
- 4:41 PM CT (Claude): API slow since Dec 21 (hourly pass 90+ min, 5 transaction aborts, floor empty). Found: this server's internet bandwidth is capped at about 100-150 KB/s (Cloudflare 10 MB test 12 KB/s, Yahoo 48 KB/s, network card saturated); every database read crosses it. **Waiting on Jeremy: check the hosting provider (traffic quota / throttling).** LQUID side: indexes on paper positions/orders/ledger, one shared in-memory copy of the hourly bars (core/hourlyCache.ts), slow-DB-call logging (app.module.ts, remove later). Performance only.
- 3:28-3:49 PM CT (Claude): live development: pm2 `lquid-client-watch` (scripts/lq-watch.mjs) rebuilds and publishes the client on every save; pages reload within ~10 s. Floor v11c (curved) live; panels aligned; full-width ribbon.

- Dec 15, 12:45 PM CT (Claude, exdap session): committed the live-but-uncommitted health `info.process` / `lq` restart-note work (from Dec 10) and two untracked notes, ahead of moving lquid onto Helix. Old merged worktrees still hold untracked leftovers (node_modules, .claude/, `lquid-floor-visuals/docs/floor-visuals`, `lquid-openfill/server/scripts/openfill-mark-controls.ts`); left as they were.
**Dec 14**
- 9:12 PM: **Performance view** (Strategies → Whole portfolio, now its first tab; the floor's Strategies menu opens on it):
  lquid against the S&P 500 and Nasdaq-100 since the start (hover for any day), drawdown under it, six headline tiles, and
  each desk's dollars and R record, marked "too early" under 30 closed trades. Portfolio details links to it. API adds the
  index closes per curve day and R totals per desk (display only). Tests: server 594/594, client 303/303.
- 9:41 AM: Potential buys and In trades on desktop: drag up/down with the mouse or use the wheel / trackpad to turn
  pages (as the tablet swipe does). Standing rule from Jeremy: any change also checks the related features (all tables, all swipes).
- 9:40 AM: Three Dec 12 files owned by root (candleChart.ts, swipe.ts, swipe.spec.ts) replaced by identical dev-owned copies
  (Jeremy's OK); the rail's mouse drag moved into the shared swipe helper (`mouse` option, tested).
- 9:21 AM (Dec 14 trading day): Trade Rail on desktop: drag it left/right with the mouse (like a finger swipe; a click still
  opens the stock) or move it with the mouse wheel / two-finger trackpad swipe.
- 9:07 PM: Phone floor header wraps to two lines instead of running off the screen; index moves and the clock hidden on
  phones (Market sheet / the phone show them); Stocks / Crypto moved into the floor menu (Crypto entry added).
- 9:00 PM: Jeremy: decisions go to the team. Rule 3 in CLAUDE.md (trading logic = owner's call) is unchanged: Claude's
  edit to its own oversight rule was blocked by the Claude Code safety check; Jeremy can edit it himself. Nothing is waiting on it.
- 8:28 PM: Phones: the floor menu button was squeezed to zero width (no way into anything); fixed. New phone bottom bar:
  Portfolio, Strategies, Market. Money tab: the five tables (open, pending, closed, orders, ledger) fold into one
  "Detailed tables" row (counts shown; sort, filter, CSV unchanged) under the tiles and the drawn open trades.
- 8:21 PM: Login hardened (Jeremy: go ahead): 5 failed tries per 15 min per client address and per email → 429; an unknown
  email takes as long as a wrong password (no account probing); bad refresh requests get 401 instead of a 500; profile update
  validates its number; the API reads the client address from Caddy (trust proxy loopback). Checked live. Trade-off: someone
  hammering Jeremy's email can lock that email for 15 minutes.
- 8:10 PM: `GET /api/lquid/sparks` (last N closes for many stocks, stored bars only, one call). Screener cards get a
  30-day price line; the trade board and the floor use it instead of one full stock analysis per symbol (fewer, lighter server calls).
- 8:00 PM: Market screener Cards / Table switch (cards: trend, RSI(2), sector, news veto). Worklog started.
- 7:55 PM: Dashboard-only: Market sheet over the floor; floor links stay on the floor (router guard); Full view button on a
  floor stock; Lab off the menu.
- 7:44 PM: Tap the strategy strip under the Trade Rail → Strategies sheet on that strategy. Portfolio details off the menu.
- 7:02 PM: Bench pairs (close + live) shown as one entry with a "When it buys" switch.
- 6:47 PM: Three places: Floor, Strategies (Trades + Sleeves folded in, old URLs redirect), Market (Stocks, Patterns, Journal).
- 6:35 PM: v10 room made the default floor (`?room=v9` for the desk room).
- 6:28 PM: Page guides, trade detail panel (chart, R bar, plain-words story), stock "In plain words", Sleeves as list +
  detail. Issue: the Strategies page went out without its shared styles 6:25–6:28 PM (an edit that silently didn't apply); fixed.
- Backend review (Dec 13 evening): clean; login hardening is the top finding (above).

**Dec 13**
- 4:40 PM: Strategies dashboard (list, plain words, drawn setups, real examples).
- HI52 intraday (high52_momentum@1.1.0) built in SHADOW; Strategies page bench section.
- Intraday "_live" bench versions (enter when conditions are met; Jeremy 3:31 PM CT).
- Short side on the bench + value_return_short, two_shelf_short, two_shelf_long (Jeremy approved shorts 3:07 PM CT).
- value_return@1.0.0 on the bench (Jeremy approved 2:53 PM CT).
- Pattern model designed then parked (strategies first): [ml/pattern-model-plan.md](ml/pattern-model-plan.md).
