/** Print one strategy's checklist for the last N sessions of a few symbols (read-only; for the audit write-up). */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { computeIndicators } from '../src/lquid/core/indicators';
import { evaluate, makeContext } from '../src/lquid/core/strategies';
import { dailyOf } from '../src/lquid/core/cipher';
import { STRATEGIES, MARKET_SYMBOL } from '../src/lquid/lquid.config';
(async () => {
  const [id, n, ...syms] = process.argv.slice(2);
  const cfg = STRATEGIES.find((s) => s.id === id)!;
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  const db = c.db();
  const spy = (await db.collection('lq_daily_bars').findOne({ symbol: MARKET_SYMBOL }))!.bars;
  const si = computeIndicators(spy);
  const up = new Map<string, boolean>(spy.map((b: any, i: number) => [b.d, b.c > si.sma200[i]]));
  for (const sym of syms) {
    const bars = (await db.collection('lq_daily_bars').findOne({ symbol: sym }))!.bars;
    const ctx = makeContext(sym, bars, computeIndicators(bars), (d) => up.get(d) === true);
    const w = dailyOf(bars).w;
    for (let i = bars.length - +n; i < bars.length; i++) {
      const ev = evaluate(ctx, i, cfg);
      const miss = ev.items.filter((x) => !x.pass && !x.scored).map((x) => x.rule.slice(0, 40));
      console.log(sym, bars[i].d, `wt1 ${w.wt1[i].toFixed(1)} wt2 ${w.wt2[i].toFixed(1)}`, ev.setup ? 'SIGNAL' : `missing: ${miss.join(' | ')}`);
    }
  }
  await c.close();
})();
