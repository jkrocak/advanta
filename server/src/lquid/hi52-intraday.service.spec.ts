import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { CompanySchema, IntradayShadowSchema, LedgerSchema, NewsSchema, NewsStatusSchema, PaperAccountSchema, PaperOrderSchema, PaperPositionSchema, SettingSchema } from './lquid.schemas';
import { Hi52IntradayService } from './hi52-intraday.service';
import { IntradayTriggerService } from './intraday-trigger.service';
import { NewsService } from './news.service';
import { HIGH52_V1_1 } from './core/hi52-intraday';
import { computeIndicators } from './core/indicators';
import { evaluate, HIGH52_V1, makeContext } from './core/strategies';
import { frozenBefore, liveEvaluate } from './core/live';
import { withPortfolioLock } from './core/portfolio';
import { walk } from './core/golden/bench-long-trace';
import { Bar } from './core/types';

let rs: MongoMemoryReplSet;
let conn: Connection;
const M: Record<string, any> = {};
beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  conn = await mongoose.createConnection(rs.getUri('lq_hi52_unit')).asPromise();
  const defs: [string, any][] = [['Setting', SettingSchema], ['IntradayShadow', IntradayShadowSchema], ['PaperAccount', PaperAccountSchema], ['PaperPosition', PaperPositionSchema], ['PaperOrder', PaperOrderSchema], ['Ledger', LedgerSchema], ['News', NewsSchema], ['Company', CompanySchema], ['NewsStatus', NewsStatusSchema]];
  for (const [n, s] of defs) { M[n] = conn.model(n, s); await M[n].createCollection(); }
  await M.IntradayShadow.syncIndexes();
}, 120_000);
afterAll(async () => { await conn?.close(); await rs?.stop(); });
beforeEach(async () => {
  for (const m of Object.values(M)) await m.collection.deleteMany({});
  await M.PaperAccount.create({ name: 'portfolio', cash: 6000, hwm: 10000, paused: false });
  await M.PaperPosition.create({ account: 'portfolio', symbol: 'MSFT', strategyId: 'double7_pullback', strategyVersion: '1.0.0', entry: 400, shares: 5, mark: 410, lastClose: 410, state: { stop: 368 }, status: 'open', entryDate: '2026-12-10' });
  await M.PaperOrder.create({ account: 'portfolio', symbol: 'NVDA', strategyId: 'range_reversion', strategyVersion: '1.0.0', status: 'pending', signalDate: '2026-12-11', reserved: { shares: 3, cost: 450, risk: 30 } });
  await M.Ledger.create({ account: 'portfolio', date: '2026-12-10', kind: 'buy', symbol: 'MSFT', shares: 5, price: 400, amount: -2000, cashAfter: 6000 });
});

/** Sessions ending Friday 2026-12-11; HI52 1.1.0 triggers Monday 2026-12-14 when AAPL trades above its prior highest close. */
function sessions(n: number): string[] {
  const out: string[] = [];
  const t = new Date(Date.UTC(2026, 11, 11));
  while (out.length < n) { const wd = t.getUTCDay(); if (wd !== 0 && wd !== 6) out.unshift(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() - 1); }
  return out;
}
const DAY = '2026-12-14';
const NOW = Date.UTC(2026, 11, 14, 16, 0); // 11:00 ET
function frozenAAPL() {
  const d = sessions(300);
  const bars: Bar[] = d.map((x, i) => { const c = 150 + i * 0.1; return { d: x, o: c, h: c + 0.4, l: c - 0.4, c, v: 1e6 }; });
  return makeContext('AAPL', bars, computeIndicators(bars), () => true);
}
const quote = (price: number, ago = 60e3) => ({ symbol: 'AAPL', price, high: price, low: price, volume: 0, prevClose: 179.9, time: NOW - ago });
const fakeSkeptic = () => { const calls: any[] = []; return { calls, check: async (a: any) => { calls.push(a); return { verdict: 'PASS', mult: 1, enforced: false, mode: 'shadow', reasons: ['no red flags'] }; } }; };
const svc = (sk: any = fakeSkeptic()) => new Hi52IntradayService(M.Setting, M.IntradayShadow, M.PaperAccount, M.PaperPosition, M.PaperOrder, new NewsService(M.News, M.Company, M.NewsStatus), sk as any, undefined);
const dump = async () => JSON.stringify(await Promise.all(['PaperAccount', 'PaperPosition', 'PaperOrder', 'Ledger', 'Setting'].map((n) => M[n].find({}).sort({ _id: 1 }).lean())));

describe('HI52 intraday shadow (docs/HI52-INTRADAY-SPEC.md)', () => {
  it('high52_momentum@1.1.0 = 1.0.0 rules; when its only quote is the close it decides exactly as 1.0.0', () => {
    expect(HIGH52_V1_1).toMatchObject({ id: 'high52_momentum', version: '1.1.0', trigger: 'intraday', kind: HIGH52_V1.kind });
    expect(HIGH52_V1_1.rules).toEqual(HIGH52_V1.rules);
    expect(HIGH52_V1_1.exit).toEqual(HIGH52_V1.exit);
    let fired = 0;
    for (const seed of [3, 17]) {
      const bars = walk(seed, 600, 0.0006);
      const full = makeContext('X', bars, computeIndicators(bars), () => true);
      for (let i = 300; i < bars.length; i++) {
        const a = evaluate(makeContext('X', bars.slice(0, i + 1), computeIndicators(bars.slice(0, i + 1)), () => true), i, HIGH52_V1);
        const b = liveEvaluate(HIGH52_V1_1, frozenBefore(full, bars[i].d), bars[i].d, bars[i].c)!;
        expect(b.allPass).toBe(a.allPass);
        expect(b.setup ? { ...b.setup, strategy: null } : null).toEqual(a.setup ? { ...a.setup, strategy: null } : null);
        if (a.allPass) fired++;
      }
    }
    expect(fired).toBeGreaterThan(0);
  });

  it('shadow writes NOTHING to the account (cash, ledger, positions, orders, settings) and one append-only row with the decision', async () => {
    const sk = fakeSkeptic();
    const before = await dump();
    const row: any = await svc(sk).record(HIGH52_V1_1, frozenBefore(frozenAAPL(), DAY), 'AAPL', quote(181), NOW, NOW - 5 * 60e3, DAY);
    expect(await dump()).toBe(before);
    expect(row).toMatchObject({ kind: 'shadow', intradayKey: 'portfolio|high52_momentum|AAPL|2026-12-14', strategyVersion: '1.1.0', day: DAY });
    expect(row.decision.action).toBe('would-fill');
    expect(row.decision.shares).toBeGreaterThan(0);
    expect(row.quote).toMatchObject({ price: 181, delayMs: 60e3 });
    expect(row.book).toMatchObject({ cash: 6000, open: 1, pendingReserved: 1 });
    expect(sk.calls[0]).toMatchObject({ dryRun: true, account: 'hi52_intraday_shadow', stage: 'fill', asOfMs: NOW }); // never a stored verdict, never a real key
    await expect(M.IntradayShadow.updateOne({}, { $set: { day: 'x' } })).rejects.toThrow(/append-only/);
  });

  it('no double row: a second trigger for the same stock and session records nothing; the unique key holds under a race', async () => {
    const s = svc();
    const f = frozenBefore(frozenAAPL(), DAY);
    const [a, b] = await Promise.all([s.record(HIGH52_V1_1, f, 'AAPL', quote(181), NOW, null, DAY), s.record(HIGH52_V1_1, f, 'AAPL', quote(181.2), NOW, null, DAY)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(await s.record(HIGH52_V1_1, f, 'AAPL', quote(182), NOW + 5 * 60e3, null, DAY)).toBeNull();
    expect(await M.IntradayShadow.countDocuments({ kind: 'shadow' })).toBe(1);
  });

  it('cap full and already held are recorded as would-skip with the reason', async () => {
    await M.PaperAccount.updateOne({ name: 'portfolio' }, { $set: { cash: 15 } });
    const r1: any = await svc().record(HIGH52_V1_1, frozenBefore(frozenAAPL(), DAY), 'AAPL', quote(181), NOW, null, DAY);
    expect(r1.decision.action).toBe('would-skip');
    await M.IntradayShadow.collection.deleteMany({});
    await M.PaperAccount.updateOne({ name: 'portfolio' }, { $set: { cash: 6000 } });
    await M.PaperPosition.create({ account: 'portfolio', symbol: 'AAPL', strategyId: 'high52_momentum', strategyVersion: '1.0.0', entry: 170, shares: 2, mark: 180, lastClose: 180, state: { stop: 156 }, status: 'open', entryDate: '2026-12-01' });
    const r2: any = await svc().record(HIGH52_V1_1, frozenBefore(frozenAAPL(), DAY), 'AAPL', quote(181), NOW, null, DAY);
    expect(r2.decision).toMatchObject({ action: 'would-skip', reason: 'already held in the HI52 sleeve' });
  });

  it('news as of the trigger: a headline stamped AFTER the trigger time does not count', async () => {
    await M.News.create({ symbol: 'AAPL', source: 'google', title: 'Apple (AAPL) shares edge up in early trade', url: 'u1', key: 'k1', publishedAt: new Date(NOW - 3600e3) });
    await M.News.create({ symbol: 'AAPL', source: 'google', title: 'SEC opens investigation into Apple (AAPL) accounting', url: 'u2', key: 'k2', publishedAt: new Date(NOW + 10 * 60e3) });
    const row: any = await svc().record(HIGH52_V1_1, frozenBefore(frozenAAPL(), DAY), 'AAPL', quote(181), NOW, null, DAY);
    const titles = (row.gates.news?.stories ?? []).map((x: any) => x.title);
    expect(titles).toContain('Apple (AAPL) shares edge up in early trade');
    expect(titles.join(' ')).not.toMatch(/SEC opens investigation/);
  });

  it('shadow reads never wait for the portfolio lock (they cannot block the nightly or open-fill jobs)', async () => {
    let release!: () => void;
    const held = withPortfolioLock(() => new Promise<void>((r) => { release = r; }));
    const t0 = Date.now();
    const row = await svc().record(HIGH52_V1_1, frozenBefore(frozenAAPL(), DAY), 'AAPL', quote(181), NOW, null, DAY);
    expect(row).not.toBeNull();
    expect(Date.now() - t0).toBeLessThan(2000);
    release();
    await held;
  });

  it('the switch: stored, default shadow, live refused, every change logged with who and why', async () => {
    const s = svc();
    expect((await s.mode()).mode).toBe('shadow');
    await expect(s.setMode('live', 'captian', 'flip it')).rejects.toThrow(/not available yet/);
    await expect(s.setMode('off', 'captian', '')).rejects.toThrow(/reason/);
    await s.setMode('off', 'captian', 'pause for a test');
    expect((await s.mode())).toMatchObject({ mode: 'off', by: 'captian', reason: 'pause for a test' });
    const log = await M.IntradayShadow.find({ kind: 'switch' }).lean();
    expect(log[0].switch).toMatchObject({ from: 'shadow', to: 'off', by: 'captian', reason: 'pause for a test' });
  });

  it('runs only in shadow and only while HI52 is an active family (off or tier off = nothing)', () => {
    expect(IntradayTriggerService.shadowConfigs('shadow', 'active')).toEqual([HIGH52_V1_1]);
    expect(IntradayTriggerService.shadowConfigs('off', 'active')).toEqual([]);
    expect(IntradayTriggerService.shadowConfigs('live', 'active')).toEqual([]);
    expect(IntradayTriggerService.shadowConfigs('shadow', 'bench')).toEqual([]);
    expect(IntradayTriggerService.shadowConfigs(null, 'active')).toEqual([]);
  });
});
