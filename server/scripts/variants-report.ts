/**
 * Variants report (docs/STRATEGY-VARIANTS.md). READ-ONLY: opens the database through a wrapper that can only read, builds the same
 * roll-up the Variants tab shows, and prints it as JSON (--json) or a short summary. It writes nothing.
 * Run: npx ts-node --transpile-only scripts/variants-report.ts [--json]
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { SkepticService } from '../src/lquid/skeptic.service';
import { VariantsService } from '../src/lquid/variants.service';

(async () => {
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  const db = c.db();
  const ro = (name: string) => ({
    find: (q: any, proj?: any) => { let cur = db.collection(name).find(q, proj ? { projection: proj } : undefined); const ch: any = { sort: (s: any) => { cur = cur.sort(s); return ch; }, limit: (n: number) => { cur = cur.limit(n); return ch; }, lean: () => cur.toArray() }; return ch; },
    findOne: (q: any, proj?: any) => { let sort: any; const ch: any = { sort: (s: any) => { sort = s; return ch; }, lean: () => db.collection(name).findOne(q, { projection: proj, sort }) }; return ch; },
    countDocuments: (q: any) => db.collection(name).countDocuments(q),
  });
  const never: any = new Proxy({}, { get: () => () => { throw new Error('read-only report'); } });
  const data = { getBars: async (s: string) => ((await db.collection('lq_daily_bars').findOne({ symbol: s }))?.bars ?? []) };
  const sk = new SkepticService(ro('lq_news') as any, ro('lq_companies') as any, ro('lq_earnings') as any, never, never, never, data as any);
  const svc = new VariantsService(ro('lq_paper_orders') as any, ro('lq_skeptic_verdicts') as any, sk, data as any);
  const v = await svc.overview(true);
  if (process.argv.includes('--json')) console.log(JSON.stringify(v));
  else {
    console.log(`all: ${v.all.total} buys, ${v.all.flagged} flagged, ${v.all.passed} passed (${v.ms} ms)`);
    for (const s of v.strategies) console.log(`${s.id}: ${s.total} buys, ${s.flagged} flagged; ` + s.rows.map((r: any) => `${r.arm} n=${r.perH[5].n} avg5=${r.perH[5].mean == null ? '-' : (r.perH[5].mean * 100).toFixed(1) + '%'}`).join(' | '));
    console.log(`watchlist: ${v.watchlist.map((w: any) => `${w.symbol} ${w.verdict}`).join(', ') || 'none'}`);
  }
  await c.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
