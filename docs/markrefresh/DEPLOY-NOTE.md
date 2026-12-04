# Mark-refresh: deploy note (paper only; NOT deployed yet)

**What it does.** Every 5 minutes on the ET wall-clock grid (09:30, 09:35, … 16:00 ET inclusive; weekdays) the
server makes ONE batched Yahoo v7 spark call for the symbols of all open positions and writes only
`mark`, `markAt` (ET date) and `markAtTs` (quote time) on those positions. It never touches stops, entries, fills,
the ladder, cash, the ledger, drawdown/hwm/pause or job runs. Holidays write nothing (no quote from today).

**Symbol set.** Open positions in the `portfolio` account **plus** open positions in the random-control shadow
accounts (`CONTROL_IDS`, e.g. `random_4h` ADP). About 15 symbols.

**Client.** Live → In trades now also lists control shadow positions (`pf.controlOpen`, separate from `pf.open`,
outside all portfolio totals; their sleeve short "Random 4h" is the cue) and shows a muted "updated HH:MM"
(viewer's local time) from `markAtTs`.

**Schema.** One optional field: `PaperPosition.markAtTs: Date`. No migration needed.

**Env switch.** `LQUID_MARKREFRESH=off` disables it (default on). Also off with `NODE_ENV=test` or
`LQUID_SCHEDULER=off`, and outside paper mode.

**Deploy (operator box, both server and client):**

```
./deploy.sh <commit> server client     # the deployed baseline is 35a0cff; <commit> = this branch's tip
```

**Rollback:**

```
git switch --detach 35a0cff
# rebuild server + client, then
pm2 restart advanta-api
# rsync the rebuilt client as usual
```

The leftover `markAtTs` fields are harmless to 35a0cff. Optional, to put control rows back on `lastClose` for
display: `db.lq_paper_positions.updateMany({account: {$in: [<CONTROL_IDS>]}, status: 'open'}, {$unset: {mark: 1, markAt: 1, markAtTs: 1}})`.

**Timing.** Do NOT deploy during the 4 PM CT (17:00 ET) nightly or around the :35 hourly pass. After a restart the
first refresh is the next 5-minute grid time (no tick at boot).
