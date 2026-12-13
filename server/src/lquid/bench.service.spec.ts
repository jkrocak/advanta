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
    expect(ov.bench.map((b) => b.family).sort()).toEqual(['high52_live', 'ibs_reversion', 'rs_line_high', 'turtle_breakout', 'turtle_breakout_live', 'two_shelf_long', 'two_shelf_long_live', 'two_shelf_short', 'two_shelf_short_live', 'value_return', 'value_return_live', 'value_return_short', 'value_return_short_live']);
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
  it('shorts: lifecycle reads the stored side-aware R (never recomputed with long math), and the runner covers an open short with the mirrored step', async () => {
    // a closed short that made money: stored R is positive even though the exit price is BELOW the entry
    await Trade.create({ family: 'value_return_short', strategyId: 'value_return_short', strategyVersion: '1.0.0', symbol: 'Y', side: 'short', status: 'closed', signalDate: '2026-12-01', entryDate: '2026-12-02', entry: 100, exit: 95, exitDate: '2026-12-05', exitReason: 'target', shares: 10, pnl: 49.9, r: 1.25, borrowFee: 0.08 });
    const tiers = new TierService(Tier, Log);
    const all = bars([{ d: '2026-12-10', o: 101, h: 106, l: 100.5, c: 105, v: 1e6 }]);
    const paper: any = { buildContexts: async () => mk(all, '2026-12-10') };
    const bench = new BenchService(Trade, State, tiers, paper);
    const closed = await bench.closedTrades();
    const mine = closed.filter((c) => c.family === 'value_return_short');
    expect(mine.map((c) => c.r)).toEqual([1.25]);
    expect(statsOf(mine).meanR).toBeGreaterThan(0);
    // an open short on X, entered 2026-12-09 at 100 with the stop at 104: the 2026-12-10 bar (high 106) stops it out
    await State.create({ _id: 'bench', lastProcessedDate: '2026-12-09', at: new Date() });
    await Trade.create({ family: 'value_return_short', strategyId: 'value_return_short', strategyVersion: '1.0.0', symbol: 'X', side: 'short', status: 'open', signalDate: '2026-12-08', entryDate: '2026-12-09', entry: 100, shares: 10, state: { side: 'short', entry: 100, stop: 104, initialStop: 104, target: 92, barsHeld: 1, pendingExit: null, timeStopBars: 10 }, partials: [] });
    await bench.processAll();
    const t = await Trade.findOne({ symbol: 'X', strategyId: 'value_return_short' }).lean() as any;
    expect(t).toMatchObject({ status: 'closed', side: 'short', exitReason: 'stop', exitDate: '2026-12-10' });
    expect(t.exit).toBeCloseTo(104 * 1.0005, 6); // covered at the stop (the open 101 was below it), plus cost
    expect(t.r).toBeLessThan(-1); // a loss on a short: R negative, a little worse than -1 after costs and borrow
    expect(t.borrowFee).toBeCloseTo((100 * 10 * 0.01 * 1) / 365, 9);
  });

  it('shorts can never be made active (portfolio); the registry places them on the bench from 2026-12-14', async () => {
    const tiers = new TierService(Tier, Log);
    await tiers.ready(true);
    for (const f of ['value_return_short', 'two_shelf_short']) {
      expect(tiers.tierOf(f)).toBe('bench');
      expect(tiers.row(f).since).toBe('2026-12-14');
      await expect(tiers.set(f, 'active', { reason: 'test', by: 'tester', kind: 'promote' })).rejects.toThrow(/bench-only short/);
    }
    expect(tiers.tierOf('two_shelf_long')).toBe('bench');
  });
});
