import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { BenchStateSchema, BenchTradeSchema, StrategyTierSchema, TierLogSchema } from './lquid.schemas';
import { TierService } from './tiers.service';
import { BenchService } from './bench.service';
import { IntradayTriggerService } from './intraday-trigger.service';
import { computeIndicators } from './core/indicators';
import { makeContext, VALUE_RETURN_V1 } from './core/strategies';
import { fillBench } from './core/bench';
import { IBar } from './core/intraday';
import { Bar } from './core/types';

let rs: MongoMemoryReplSet;
let conn: Connection;
let Trade: any, State: any, Tier: any, Log: any;
beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  conn = await mongoose.createConnection(rs.getUri('lq_live_unit')).asPromise();
  Trade = conn.model('BenchTrade', BenchTradeSchema);
  State = conn.model('BenchState', BenchStateSchema);
  Tier = conn.model('StrategyTier', StrategyTierSchema);
  Log = conn.model('TierLog', TierLogSchema);
  for (const m of [Trade, State, Tier, Log]) await m.createCollection();
}, 120_000);
afterAll(async () => { await conn?.close(); await rs?.stop(); });
beforeEach(async () => { for (const m of [Trade, State, Tier, Log]) await m.collection.deleteMany({}); });

/** Session dates ending Friday 2026-12-11 (weekdays only), so the live day is Monday 2026-12-14. */
function sessions(n: number): string[] {
  const out: string[] = [];
  const t = new Date(Date.UTC(2026, 11, 11));
  while (out.length < n) { const wd = t.getUTCDay(); if (wd !== 0 && wd !== 6) out.unshift(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() - 1); }
  return out;
}
const et = (h: number, m: number) => Date.UTC(2026, 11, 14, h + 5, m); // Monday 2026-12-14, ET -> UTC (EST)

/** value_return setup: base 64 sessions, then a thin push (closes 99.8) over the last 3 completed sessions. */
function vrBars(): Bar[] {
  const d = sessions(67);
  const b: Bar[] = [];
  const add = (c: number, v: number, l = c - 0.5, h = c + 0.5) => b.push({ d: d[b.length], o: c, h, l, c, v });
  for (let i = 0; i < 4; i++) add(96, 1e5);
  for (let i = 4; i < 32; i++) add(101, 1e6);
  for (let i = 32; i < 64; i++) add(110, 1e6);
  for (let i = 64; i < 67; i++) add(99.8, 1e6, 97, 100.3);
  return b;
}

describe('IntradayTriggerService (live_trigger@1.0.0)', () => {
  it('runs only in regular hours on trading days, and is not scheduled with the scheduler off or in tests', () => {
    expect(IntradayTriggerService.inSession(et(10, 0))).toBe(true); // Monday 10:00 ET
    expect(IntradayTriggerService.inSession(et(9, 15))).toBe(false); // pre-market
    expect(IntradayTriggerService.inSession(et(16, 5))).toBe(false); // after the close
    expect(IntradayTriggerService.inSession(Date.UTC(2026, 11, 13, 15, 0))).toBe(false); // Sunday
    expect(IntradayTriggerService.inSession(Date.UTC(2026, 11, 25, 15, 0))).toBe(false); // Christmas
    expect(IntradayTriggerService.shouldSchedule({ NODE_ENV: 'production' })).toBe(true);
    expect(IntradayTriggerService.shouldSchedule({ NODE_ENV: 'production', LQUID_SCHEDULER: 'off' })).toBe(false);
    expect(IntradayTriggerService.shouldSchedule({ NODE_ENV: 'production', LQUID_LIVE: 'off' })).toBe(false);
    expect(IntradayTriggerService.shouldSchedule({ NODE_ENV: 'test' })).toBe(false);
  });

  it('fires only after the condition holds on two consecutive sweeps; fills at that quote plus 5 bp slippage (plus cost)', async () => {
    const bars = vrBars();
    const ctx = makeContext('X', bars, computeIndicators(bars), () => true);
    const paper: any = { buildContexts: async () => ({ ctxs: new Map([['X', ctx]]), mkt: { summary: { date: '2026-12-11' }, bars: bars.map((b) => ({ d: b.d })) } }) };
    const tiers = new TierService(Tier, Log);
    const svc = new IntradayTriggerService(paper, tiers, { cachedQuotes: () => null } as any, Trade);
    let px = 101.5;
    svc.fetchQuotes = async (syms) => syms.map((s) => ({ symbol: s, price: px, high: px, low: px, volume: 0, prevClose: 99.8, time: svc.clock() - 60e3 }));
    svc.clock = () => et(10, 0);
    const r1: any = await svc.pass(et(10, 0));
    expect(r1.symbols).toBe(1); // X is armed (its trigger is within 1 ATR of the prior close)
    expect(await Trade.countDocuments({})).toBe(0); // one sweep: no trade
    px = 101.6;
    svc.clock = () => et(10, 5);
    const r2: any = await svc.pass(et(10, 5));
    expect(r2.fills).toBe(1);
    const t = await Trade.findOne({ strategyId: 'value_return_live' }).lean() as any;
    expect(t).toMatchObject({ status: 'open', symbol: 'X', entryDate: '2026-12-14', signalDate: '2026-12-14', family: 'value_return_live' });
    expect(t.entry).toBeCloseTo(101.6 * 1.0005 * 1.0005, 9);
    expect(t.live).toMatchObject({ trigger: 'intraday', replay: false, fillPrice: 101.6, quoteDelayMs: 60e3, firstHitAt: et(10, 0) });
    expect(t.plan.atr).toBeCloseTo(computeIndicators(bars).atr14[66], 12); // the prior session's ATR
    // a third sweep does not open a second trade (busy)
    svc.clock = () => et(10, 10);
    expect(((await svc.pass(et(10, 10))) as any).fills).toBe(0);
    expect(await Trade.countDocuments({ strategyId: 'value_return_live' })).toBe(1);
  });

  it('nightly: an intraday entry settles its entry day on data after the fill only (a pre-fill low below the stop does not stop it)', async () => {
    const D = '2026-12-10';
    const t = (h: number, m = 30) => Date.UTC(2026, 11, 10, h + 5, m);
    const hours: IBar[] = [
      { t: t(9), s: 'X', d: `${D} 09:30`, o: 99, h: 100, l: 95, c: 98, v: 1e5 }, // before the fill: dips under the stop
      { t: t(10), s: 'X', d: `${D} 10:30`, o: 98, h: 101, l: 97.5, c: 100, v: 1e5 },
      { t: t(11), s: 'X', d: `${D} 11:30`, o: 100, h: 100.5, l: 99.5, c: 100, v: 1e5 },
      { t: t(12), s: 'X', d: `${D} 12:30`, o: 100, h: 101, l: 99, c: 100.5, v: 1e5 },
    ];
    const hoursModel: any = { aggregate: async () => [{ symbol: 'X', bars: hours }] };
    const daily: Bar[] = Array.from({ length: 260 }, (_, i) => { const d = new Date(Date.UTC(2026, 11, 9) + (i - 259) * 864e5).toISOString().slice(0, 10); return { d, o: 100, h: 100.5, l: 99.5, c: 100, v: 1e6 }; });
    daily.push({ d: D, o: 99, h: 101, l: 95, c: 100.5, v: 1e6 });
    const ctx = makeContext('X', daily, computeIndicators(daily), () => true);
    const paper: any = { buildContexts: async () => ({ ctxs: new Map([['X', ctx]]), mkt: { summary: { date: D }, bars: daily.map((b) => ({ d: b.d })) } }) };
    const tiers = new TierService(Tier, Log);
    const bench = new BenchService(Trade, State, tiers, paper, hoursModel);
    await State.create({ _id: 'bench', lastProcessedDate: '2026-12-09', at: new Date() });
    const plan = { stop: 97, target: 110, atr: 1, rewardRisk: 3 };
    const dec: any = fillBench({ symbol: 'X', maxEntry: null, plan }, VALUE_RETURN_V1, 100, 0);
    await Trade.create({ family: 'value_return_live', strategyId: 'value_return_live', strategyVersion: '1.0.0', symbol: 'X', status: 'open', signalDate: D, entryDate: D, entry: dec.entry, shares: dec.shares, state: dec.st, partials: [], plan, live: { trigger: 'intraday', replay: false, fillT: t(11, 45), fillPrice: 100, postHigh: 100.4, postLow: 99.6 } });
    await bench.processAll();
    const tr = await Trade.findOne({ strategyId: 'value_return_live' }).lean() as any;
    expect(tr.status).toBe('open');
    expect(tr.live.settled).toBe(true);
    expect(tr.live.settleBar.l).toBeGreaterThan(97);
    expect(tr.state.barsHeld).toBe(1); // the entry day counts as a session held, as for the close versions
  });
});
