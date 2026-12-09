/**
 * Strategy lifecycle report, READ-ONLY (docs/strategy-lifecycle.md). Opens the database through a wrapper that can only read,
 * runs the same review the Friday job runs (core/lifecycle.ts) for today, and prints the markdown (default) or JSON (--json).
 * It moves no tier and writes no file and no row. The applying review is the Friday 8 PM ET job (or POST /api/lquid/lifecycle/review).
 * Run: cd server && npx ts-node --transpile-only scripts/lifecycle-report.ts [--json]
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { BenchService } from '../src/lquid/bench.service';
import { LifecycleService } from '../src/lquid/lifecycle.service';
import { TierService } from '../src/lquid/tiers.service';

(async () => {
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  const db = c.db();
  const ro = (name: string) => ({
    find: (q: any, proj?: any) => { let cur = db.collection(name).find(q, proj ? { projection: proj } : undefined); const ch: any = { sort: (s: any) => { cur = cur.sort(s); return ch; }, limit: (n: number) => { cur = cur.limit(n); return ch; }, lean: () => cur.toArray() }; return ch; },
    findOne: (q: any, proj?: any) => { let sort: any; const ch: any = { sort: (s: any) => { sort = s; return ch; }, lean: () => db.collection(name).findOne(q, { projection: proj, sort }) }; return ch; },
    countDocuments: (q: any) => db.collection(name).countDocuments(q),
    aggregate: (p: any[]) => db.collection(name).aggregate(p).toArray(),
  });
  const never: any = new Proxy({}, { get: () => () => { throw new Error('read-only report'); } });
  const tiers = new TierService(ro('lq_strategy_tiers') as any, ro('lq_strategy_tier_log') as any, true);
  const bench = new BenchService(ro('lq_bench_trades') as any, ro('lq_bench_state') as any, tiers, never);
  const svc = new LifecycleService(ro('lq_lifecycle_reports') as any, ro('lq_paper_positions') as any, ro('lq_settings') as any, tiers, bench);
  const out = await svc.preview();
  if (process.argv.includes('--json')) console.log(JSON.stringify({ ...out.review, rows: out.review.rows.map(({ trades, ...r }: any) => r) }));
  else console.log(out.markdown);
  await c.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
