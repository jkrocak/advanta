/**
 * Counterpart metric (core/counterpart.ts), the same computation the hourly pass runs. Reads the portfolio's real
 * range_reversion positions and the stored 1h bars and PRINTS what it computes. Read-only unless `--apply`, which
 * stores ONLY the `counterpart` field on those real position documents (nothing else is touched). Connection string
 * from the server environment, never printed.
 * Run: npx ts-node --transpile-only scripts/counterpart-dryrun.ts [--apply]
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { derive4h, IBar } from '../src/lquid/core/intraday';
import { compareCounterparts, COUNTERPART_LIVE_FROM, computeCounterparts } from '../src/lquid/core/counterpart';
import { LADDER } from '../src/lquid/core/ladder-config';

(async () => {
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  try {
    const db = c.db();
    const docs = await db.collection('lq_intraday_bars').find({ tf: '1h' }, { projection: { symbol: 1, bars: 1 } }).toArray();
    for (const rung of ['1h', '4h'] as const) {
      const series = new Map<string, IBar[]>(docs.map((d: any) => [d.symbol, rung === '1h' ? d.bars : derive4h(d.bars)]));
      const lasts = [...series.values()].filter((b) => b.length).map((b) => b[b.length - 1].t);
      const newest = Math.max(...lasts);
      const cutoff = Math.min(...lasts.filter((t) => t >= newest - 3 * 24 * 3600e3));
      const cfg = LADDER.find((x) => x.kind === 'range_reversion' && x.rung === rung)!;
      const rows = await db.collection('lq_paper_positions').find({ account: 'portfolio', strategyId: cfg.id }).toArray();
      const res = computeCounterparts(rows as any, series, cutoff, cfg.rules.costPerSide, new Map(), (x) => x.entryT < COUNTERPART_LIVE_FROM);
      console.log(`\n== ${cfg.id}: ${rows.length} real positions (${rows.filter((r: any) => r.status === 'open').length} open), cutoff ${new Date(cutoff).toISOString()}, would create ${res.length}`);
      for (const r of res) {
        const real: any = rows.find((x: any) => String(x._id) === String(r._id));
        const k = r.counterpart;
        console.log(`${real.symbol.padEnd(5)} ${real.status.padEnd(6)} entry ${real.entryDate} real R ${real.r != null ? real.r.toFixed(2) : '(open)'}  |  cp ${k.symbol.padEnd(5)} pool ${k.poolSize} entry ${k.entry.toFixed(2)} x${k.shares} stop -${(k.stopPct * 100).toFixed(1)}% tgt ${k.targetPct != null ? '+' + (k.targetPct * 100).toFixed(1) + '%' : '-'}  ${k.status} ${k.exitReason ?? ''} R ${k.r?.toFixed(2)} pnl ${k.pnl?.toFixed(2)}${k.backfilled ? ' [backfilled]' : ''}`);
      }
      if (process.argv.includes('--apply')) {
        for (const r of res) await db.collection('lq_paper_positions').updateOne({ _id: r._id }, { $set: { counterpart: r.counterpart } });
        console.log(`applied ${res.length} counterpart record(s) to ${cfg.id}`);
      }
      const merged = rows.map((r: any) => ({ ...r, counterpart: res.find((x) => String(x._id) === String(r._id))?.counterpart ?? r.counterpart }));
      console.log('compare:', JSON.stringify(compareCounterparts(merged.filter((r: any) => r.status === 'closed' || r.counterpart))));
      if (res[0]) console.log('sample record:', JSON.stringify(res[0].counterpart, null, 1).slice(0, 1800));
    }
  } finally { await c.close(); }
})().catch((e) => { console.error(`dry run failed: ${(e as Error).message.replace(/mongodb(\+srv)?:\/\/\S+/gi, '<uri>')}`); process.exit(1); });
