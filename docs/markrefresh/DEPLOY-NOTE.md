# Mark-refresh: deploy note (paper only)

**What it does.** Every 5 minutes on the ET wall-clock grid (09:30, 09:35, … 16:00 ET inclusive; weekdays) the
server makes ONE batched Yahoo v7 spark call for the symbols of all open positions and writes only
`mark`, `markAt` (ET date) and `markAtTs` (quote time) on those positions. It never touches stops, entries, fills,
the ladder, cash, the ledger, drawdown/hwm/pause or job runs. Holidays write nothing (no quote from today).

**Symbol set.** Open positions in the `portfolio` account **plus** open positions in the random-control shadow
accounts (`CONTROL_IDS`, e.g. `random_4h` ADP). About 15 symbols.

**Client.** Live → In trades now also lists control shadow positions (`pf.controlOpen`, separate from `pf.open`,
outside all portfolio totals; their sleeve short "Random 4h" is the cue) and shows a muted stamp from `markAtTs`
in ET with an ET suffix (`updated 12:25 ET`). If the mark is not from today (ET), the date is included
(`updated Dec 4, 4:00 ET`) so a Friday close cannot look current on Monday morning.

**Sizing (Qucy).** Open-fill sizing now sees live marks between 09:35 and 10:29 ET, so it is no longer identical
to a nightly-only run. The morning job's `startEquity` values open positions at the latest 5-minute mark rather
than the previous session's close.

**Outlier guard.** A quote more than 25% away from the current `mark` (else `lastClose`) is rejected, so a bad
Yahoo print cannot lift the high-water mark.

**Schema.** One optional field: `PaperPosition.markAtTs: Date`. No migration needed.

**Env switch.** `LQUID_MARKREFRESH=off` disables it (default on). Also off with `NODE_ENV=test` or
`LQUID_SCHEDULER=off`, and outside paper mode.

**Deploy (operator box, both server and client; done by hand, not deploy.sh):**

```
# after a fast-forward of lquid-mvp to this tip (no force, nothing pushed to GitHub):
cd ~/projects/advanta/server && npm run build && pm2 restart advanta-api
cd ~/projects/advanta/client && npm run build && rsync -a --delete dist/ /srv/lquid/.
```

Do not change env values or TRADING_MODE. After a restart the first refresh is the next 5-minute grid
time (no tick at boot). Do NOT deploy during the 4 PM CT (17:00 ET) nightly or around the :35 hourly pass,
and never in the 16:00-17:15 ET nightly window.

**Rollback (recorded before this deploy, 11:53 AM CT 2026-12-04).**

Live baseline at record time:
- server HEAD: `35a0cff` (`lquid-mvp`, Open-fill 10)
- live client `/srv/lquid/version.json` id: `2026-12-04T17:18:32.953Z`

Exact rollback (rebuild will mint a new version.json id; the bundle matches 35a0cff):

```
cd ~/projects/advanta && git switch --detach 35a0cff
cd server && npm run build && pm2 restart advanta-api
cd ../client && npm run build && rsync -a --delete dist/ /srv/lquid/.
```

The leftover `markAtTs` fields are harmless to 35a0cff. Optional, to put control rows back on `lastClose` for
display: `db.lq_paper_positions.updateMany({account: {$in: [<CONTROL_IDS>]}, status: 'open'}, {$unset: {mark: 1, markAt: 1, markAtTs: 1}})`.

**Deployed 12:00 PM CT 2026-12-04 (paper, by hand).**

- Commit: `be9e004` (lquid-mvp fast-forwarded from `35a0cff`; nothing pushed to GitHub).
- Server build 11:54:25–11:54:56 AM CT; `pm2 restart advanta-api` at 11:55:27 AM CT; client build + `rsync -a --delete dist/ /srv/lquid/` at 11:57:00 AM CT.
- Live client `/srv/lquid/version.json` id: `2026-12-04T17:56:12.061Z` (was `2026-12-04T17:18:32.953Z`).
- First mark-refresh tick: 12:00:00 PM CT / 13:00 ET (`tick 2026-12-04T18:00:00.000Z: status ok, symbols 14, written 14, skipped {}`).
- Health: 200, mode paper. Cash still $4,808.08. Trade fields (shares, entry, stops, lastClose), cash, orders, ledger, and accounts were unchanged; only mark / markAt / markAtTs moved on the 13 portfolio opens plus ADP.

Rollback remains `git switch --detach 35a0cff` then rebuild server + client and rsync, as recorded above.
