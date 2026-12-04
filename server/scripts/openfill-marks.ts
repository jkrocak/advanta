import { config as loadEnv } from 'dotenv';
const envPath = process.env.DOTENV_CONFIG_PATH;
if (!envPath) { console.error('DOTENV_CONFIG_PATH required'); process.exit(2); }
loadEnv({ path: envPath });
import { MongoClient } from 'mongodb';
(async () => {
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  try {
    const db = c.db();
    const runs = await db.collection('lq_job_runs').find({ name: 'intraday', key: /2026-12-04/ }, { projection: { key: 1, status: 1, startedAt: 1, finishedAt: 1, 'summary.refresh.ok': 1, 'summary.ladder.cutoff': 1, 'summary.ladder.accounts.portfolio': 1 } }).sort({ startedAt: 1 }).toArray();
    console.log('intraday_runs_today:', JSON.stringify(runs.map((r: any) => ({ key: r.key, status: r.status, startedAt: r.startedAt, finishedAt: r.finishedAt, refreshOk: r.summary?.refresh?.ok, cutoff: r.summary?.ladder?.cutoff, portfolio: r.summary?.ladder?.accounts?.portfolio })), null, 1));
    const pos = await db.collection('lq_paper_positions').find({ status: 'open' }, { projection: { account: 1, symbol: 1, strategyId: 1, entry: 1, mark: 1, lastClose: 1, markAt: 1, entryDate: 1, updatedAt: 1 } }).sort({ account: 1, symbol: 1 }).toArray();
    const bars = new Map<string, any>();
    for (const d of await db.collection('lq_intraday_bars').find({ tf: '1h', symbol: { $in: pos.map((p: any) => p.symbol) } }, { projection: { symbol: 1, lastD: 1, lastT: 1, updatedAt: 1, bars: { $slice: -1 } } }).toArray()) bars.set(d.symbol, d);
    for (const p of pos as any[]) {
      const px = p.mark ?? p.lastClose; const b = bars.get(p.symbol); const last = b?.bars?.[0];
      console.log(JSON.stringify({ acct: p.account, sym: p.symbol, strat: p.strategyId, entry: +p.entry.toFixed(4), mark: p.mark, markAt: p.markAt, pct: +((px / p.entry - 1) * 100).toFixed(3), entryDate: p.entryDate, lastBar1h: last ? { d: last.d, t: new Date(last.t).toISOString(), c: last.c } : null }));
    }
  } finally { await c.close(); }
})().catch((e) => { console.error(String((e as Error).message).replace(/mongodb(\+srv)?:\/\/\S+/gi, '<uri>')); process.exit(1); });
