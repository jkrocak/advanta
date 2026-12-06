/**
 * Skeptic report (docs/SKEPTIC.md). READ-ONLY: it opens the database through a wrapper that can only read, runs the
 * skeptic rules as of a given instant, and prints the result. It writes nothing and changes no order or position.
 * Run: npx ts-node --transpile-only scripts/skeptic-report.ts SYMBOL [asOfISO]   (one symbol, now or as of a past time)
 *      npx ts-node --transpile-only scripts/skeptic-report.ts --pending           (every pending order now)
 *      npx ts-node --transpile-only scripts/skeptic-report.ts --position SYMBOL    (the position's buy: as of the buy and as of now)
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { SkepticService } from '../src/lquid/skeptic.service';

(async () => {
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  const db = c.db();
  // a read-only stand-in for the mongoose calls the service makes on news, company, earnings and bars
  const ro = (name: string) => ({
    find: (q: any) => { let cur = db.collection(name).find(q); const ch: any = { sort: (s: any) => { cur = cur.sort(s); return ch; }, lean: () => cur.toArray() }; return ch; },
    findOne: (q: any, proj?: any) => { let sort: any; const ch: any = { sort: (s: any) => { sort = s; return ch; }, lean: () => db.collection(name).findOne(q, { projection: proj, sort }) }; return ch; },
    countDocuments: (q: any) => db.collection(name).countDocuments(q),
  });
  const never: any = new Proxy({}, { get: () => () => { throw new Error('read-only report'); } });
  const data = { getBars: async (s: string) => ((await db.collection('lq_daily_bars').findOne({ symbol: s }))?.bars ?? []) };
  const svc = new SkepticService(ro('lq_news') as any, ro('lq_companies') as any, ro('lq_earnings') as any, never, never, never, data as any);
  const show = (label: string, r: any) => {
    const e = r.evidence;
    console.log(`\n== ${label}\n   ${r.verdict}${r.verdict === 'REDUCE' ? ` (size x${r.mult})` : ''}  as of ${r.asOf}`);
    for (const x of r.reasons) console.log(`   - ${x}`);
    console.log(`   news: ${e.news.count48h} in 48h, ${e.news.count72h} in 72h, evidence ${e.news.status}${e.news.why ? ` (${e.news.why})` : ''}; hits: ${e.news.hits.map((h: any) => `${h.cls}[${h.sev}] "${h.title.slice(0, 80)}" ${h.publisher} ${h.publishedAt.slice(0, 16)}`).join(' | ') || 'none'}`);
    console.log(`   earnings: ${e.earnings.note}`);
    console.log(`   move: ${e.move.status === 'ok' ? `last bar ${e.move.lastBar}, 1d ${e.move.ret1Pct.toFixed(2)}% (${e.move.z1.toFixed(1)}σ), 3d ${e.move.ret3Pct.toFixed(2)}% (${e.move.z3.toFixed(1)}σ), gap ${e.move.gapZ.toFixed(1)}σ, daily σ ${e.move.sigmaPct.toFixed(2)}%, vol ratio ${e.move.volRatio.toFixed(2)}` : e.move.status}`);
    console.log(`   liquidity: ${e.liquidity.status === 'ok' ? `avg $${(e.liquidity.advUsd / 1e6).toFixed(0)}M/day` : e.liquidity.status}`);
  };
  const a = process.argv.slice(2);
  if (a[0] === '--pending') {
    const rows = await db.collection('lq_paper_orders').find({ status: 'pending' }, { projection: { symbol: 1, strategyId: 1, signalDate: 1, reserved: 1 } }).toArray();
    for (const o of rows) show(`${o.symbol} (${o.strategyId}, signal ${o.signalDate}, reserved ${o.reserved?.shares ?? 0} sh) as of now`, await svc.evaluate(o.symbol, Date.now(), 'fill'));
  } else if (a[0] === '--position') {
    const sym = a[1];
    const o: any = await db.collection('lq_paper_orders').findOne({ symbol: sym, status: 'filled' }, { sort: { createdAt: -1 } });
    if (!o) throw new Error(`no filled order for ${sym}`);
    console.log(`order: ${o.strategyId}@${o.strategyVersion} signal ${o.signalDate}${o.signalT ? ` (signalT ${new Date(o.signalT).toISOString()})` : ''}, filled ${o.fillDate} at ${o.fillPrice} x ${o.shares}; notes: ${(o.notes ?? []).join(' / ')}`);
    const barMs = String(o.strategyId).endsWith('4h') ? 4 * 3600e3 : 3600e3;
    const asBuy = o.signalT ? o.signalT + barMs : Date.parse(o.signalDate + 'T21:00:00Z');
    show(`${sym} as of the buy decision (signal price ${o.refPrice})`, await svc.evaluate(sym, asBuy, 'queue', o.refPrice));
    show(`${sym} as of now`, await svc.evaluate(sym, Date.now(), 'review'));
  } else {
    show(`${a[0]} as of ${a[1] ?? 'now'}`, await svc.evaluate(a[0], a[1] ? Date.parse(a[1]) : Date.now(), 'review'));
  }
  await c.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
