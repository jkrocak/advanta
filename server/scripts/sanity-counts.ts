/**
 * Counts-only sanity replay (docs/OPPORTUNITY-AUDIT.md). How often each rule set's entry conditions are all met
 * on past daily bars of the current universe. NO trades, NO P&L, NO parameter search: the rules are run once,
 * as locked, and the counts are reported whatever they are. Run: npx ts-node --transpile-only scripts/sanity-counts.ts [fromDate]
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { computeIndicators } from '../src/lquid/core/indicators';
import { evaluate, makeContext } from '../src/lquid/core/strategies';
import { STRATEGIES, UNIVERSE, MARKET_SYMBOL } from '../src/lquid/lquid.config';

(async () => {
  const from = process.argv[2] ?? '2024-12-02';
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  const db = c.db();
  const spy = (await db.collection('lq_daily_bars').findOne({ symbol: MARKET_SYMBOL }))!.bars;
  const si = computeIndicators(spy);
  const up = new Map<string, boolean>(), close = new Map<string, number>();
  spy.forEach((b: any, i: number) => { up.set(b.d, b.c > si.sma200[i]); close.set(b.d, b.c); });
  const days = spy.filter((b: any) => b.d >= from && b.d <= '2026-12-02').map((b: any) => b.d);
  const out: Record<string, { signals: number; days: Set<string>; stocks: Set<string>; within1: number }> = {};
  for (const s of STRATEGIES) out[s.id] = { signals: 0, days: new Set(), stocks: new Set(), within1: 0 };
  let stockYears = 0, n = 0;
  for (const sym of UNIVERSE) {
    const doc = await db.collection('lq_daily_bars').findOne({ symbol: sym });
    if (!doc?.bars?.length) continue;
    const bars = doc.bars;
    const earnings = await db.collection('lq_earnings').find({ symbol: sym }, { projection: { _id: 0 } }).sort({ date: 1 }).toArray();
    const ctx = makeContext(sym, bars, computeIndicators(bars), (d) => up.get(d) === true, (d) => close.get(d) ?? NaN, earnings as any);
    let k0 = -1;
    for (let i = 0; i < bars.length; i++) {
      if (bars[i].d < from || bars[i].d > '2026-12-02') continue;
      if (k0 < 0) k0 = i;
      for (const cfg of STRATEGIES) {
        const ev = evaluate(ctx, i, cfg);
        if (ev.setup) { const o = out[cfg.id]; o.signals++; o.days.add(bars[i].d); o.stocks.add(sym); }
      }
    }
    if (k0 >= 0) stockYears += (Date.parse(bars[bars.length - 1].d) - Date.parse(bars[k0].d)) / (365.25 * 864e5);
    n++;
  }
  console.log(JSON.stringify({ from, to: '2026-12-02', sessions: days.length, stocks: n, stockYears: +stockYears.toFixed(1), byStrategy: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { signals: v.signals, perStockYear: +(v.signals / stockYears).toFixed(2), perWeek: +((v.signals / days.length) * 5).toFixed(1), daysWithSignal: v.days.size, pctDays: +((v.days.size / days.length) * 100).toFixed(0), stocks: v.stocks.size }])) }, null, 1));
  await c.close();
})();
