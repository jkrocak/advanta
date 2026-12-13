import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { BenchStateSchema, BenchTradeSchema, StrategyTierSchema, TierLogSchema } from './lquid.schemas';
import { TierService } from './tiers.service';
import { BenchService } from './bench.service';
import { computeIndicators } from './core/indicators';
import { makeContext } from './core/strategies';
import { statsOf } from './core/lifecycle';
import { Bar } from './core/types';

let rs: MongoMemoryReplSet;
let conn: Connection;
let Trade: any, State: any, Tier: any, Log: any;
beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  conn = await mongoose.createConnection(rs.getUri('lq_bench_unit')).asPromise();
  Trade = conn.model('BenchTrade', BenchTradeSchema);
  State = conn.model('BenchState', BenchStateSchema);
  Tier = conn.model('StrategyTier', StrategyTierSchema);
  Log = conn.model('TierLog', TierLogSchema);
  for (const m of [Trade, State, Tier, Log]) await m.createCollection();
}, 120_000);
afterAll(async () => { await conn?.close(); await rs?.stop(); });
beforeEach(async () => { for (const m of [Trade, State, Tier, Log]) await m.collection.deleteMany({}); });

const iso = (n: number) => new Date(Date.UTC(2026, 11, 9) + n * 864e5).toISOString().slice(0, 10);
/** 260 rising bars ending on 2026-12-09 with a low-IBS close (an ibs_reversion signal), then the days after. */
function bars(extra: Bar[]): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < 260; i++) { const c = 50 + i * 0.2; out.push({ d: iso(i - 259), o: c, h: c + 0.5, l: c - 0.5, c, v: 1e6 }); }
  const s = out[259]; // 2026-12-09: the close is at the bottom of a wide range
  out[259] = { ...s, o: s.c, h: s.c + 3, l: s.c - 0.1, c: s.c - 0.05 };
  return [...out, ...extra];
}
const mk = (all: Bar[], upTo: string) => {
  const use = all.filter((b) => b.d <= upTo);
  const ctx = makeContext('X', use, computeIndicators(use), () => true);
  return { ctxs: new Map([['X', ctx]]), mkt: { summary: { date: upTo }, bars: use.map((b) => ({ d: b.d })) } };
};

describe('BenchService (in-memory MongoDB)', () => {
  it('queues a bench signal, fills it next open, stops it out, and never repeats a session', async () => {
    const entryPx = 50 + 259 * 0.2 + 1; // next open
    const all = bars([
      { d: '2026-12-10', o: entryPx, h: entryPx + 1, l: entryPx - 1, c: entryPx, v: 1e6 },
      { d: '2026-12-11', o: entryPx - 1, h: entryPx - 0.5, l: entryPx - 12, c: entryPx - 10, v: 1e6 }, // gaps down through the 8% stop
    ]);
    let upTo = '2026-12-09';
    const paper: any = { buildContexts: async () => mk(all, upTo) };
    const tiers = new TierService(Tier, Log);
    const bench = new BenchService(Trade, State, tiers, paper);

    const r1 = await bench.processAll();
    expect(r1.processed).toEqual(['2026-12-09']);
    let rows = await Trade.find({}).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ family: 'ibs_reversion', strategyId: 'ibs_reversion', status: 'pending', signalDate: '2026-12-09', symbol: 'X' });

    upTo = '2026-12-10';
    const r2 = await bench.processAll();
    expect(r2.processed).toEqual(['2026-12-10']);
    rows = await Trade.find({}).lean();
    expect(rows[0]).toMatchObject({ status: 'open', entryDate: '2026-12-10' });
    expect(rows[0].shares).toBeGreaterThan(0);
    expect(rows[0].shares * rows[0].entry).toBeLessThanOrEqual(10_000 * 0.05 + 1e-6); // its own $10,000 book: 5% cap

    upTo = '2026-12-11';
    await bench.processAll();
    rows = await Trade.find({}).lean();
    expect(rows[0]).toMatchObject({ status: 'closed', exitDate: '2026-12-11', exitReason: 'stop' });
    expect(rows[0].r).toBeLessThan(-0.9);

    const before = await Trade.countDocuments({});
    const again = await bench.processAll();
    expect(again.processed).toEqual([]); // the cursor is at the latest session
    expect(await Trade.countDocuments({})).toBe(before);
    expect(((await State.findById('bench').lean()) as any).lastProcessedDate).toBe('2026-12-11');

    const closed = await bench.closedTrades();
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({ family: 'ibs_reversion', source: 'bench', version: 'ibs_reversion@1.0.0' });
    expect(statsOf(closed).n).toBe(1);
    const ov = await bench.overview();
    expect(ov.bench.map((b) => b.family).sort()).toEqual(['ibs_reversion', 'rs_line_high', 'turtle_breakout', 'value_return']);
    expect(ov.bench.find((b) => b.family === 'ibs_reversion')).toMatchObject({ closed: 1, open: 0 });
  });

  it('a strategy moved off the bench stops getting new bench signals; a retired one cancels pending fills', async () => {
    const all = bars([{ d: '2026-12-10', o: 61, h: 62, l: 60, c: 61, v: 1e6 }]);
    let upTo = '2026-12-09';
    const paper: any = { buildContexts: async () => mk(all, upTo) };
    const tiers = new TierService(Tier, Log);
    const bench = new BenchService(Trade, State, tiers, paper);
    await bench.processAll();
    expect(await Trade.countDocuments({ status: 'pending' })).toBe(1);
    await tiers.set('ibs_reversion', 'retired', { reason: 'test', by: 'tester', kind: 'manual' });
    upTo = '2026-12-10';
    await bench.processAll();
    expect(await Trade.countDocuments({ status: 'pending' })).toBe(0);
    expect(await Trade.countDocuments({ status: 'cancelled', statusReason: 'strategy retired' })).toBe(1);
    expect(await Trade.countDocuments({ status: 'open' })).toBe(0);
  });

  it('the tier log is append-only', async () => {
    await Log.create({ family: 'pead', from: 'active', to: 'bench', kind: 'manual', reason: 'x', by: 'y', at: new Date() });
    await expect(Log.updateOne({ family: 'pead' }, { $set: { reason: 'z' } })).rejects.toThrow(/append-only/);
    await expect(Log.deleteMany({})).rejects.toThrow(/append-only/);
  });
});
