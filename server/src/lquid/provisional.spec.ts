import { describe, it, expect } from 'vitest';
import { ProvisionalService } from './provisional.service';
import { formingSlots, morningClearDate, nextWatchAt, outcomeOf, parseSpark, provisionalDailyBar, WATCH, WATCH_TF, watchSlot } from './core/provisional';
import { UNIVERSE } from './lquid.config';
import { Bar } from './core/types';

// ---- a tiny in-memory stand-in for the mongoose calls the service makes ----
const get = (d: any, k: string) => k.split('.').reduce((a, p) => a?.[p], d);
function matchVal(x: any, v: any): boolean {
  if (v === null) return x == null;
  if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) {
    return Object.entries(v).every(([op, w]: [string, any]) =>
      op === '$in' ? w.includes(x) : op === '$lte' ? x <= w : op === '$lt' ? x < w : op === '$gte' ? x >= w : op === '$ne' ? (w === null ? x != null : x !== w) : false);
  }
  return x === v || (x != null && v != null && String(x) === String(v));
}
const matches = (d: any, q: any = {}) => Object.entries(q).every(([k, v]) => matchVal(get(d, k), v));
function chain(arr: any[], single: boolean) {
  const c: any = {
    sort(spec: any) { const [k, dir] = Object.entries(spec)[0] as [string, number]; arr = [...arr].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * dir); return c; },
    limit(n: number) { arr = arr.slice(0, n); return c; },
    lean() { return Promise.resolve(single ? arr[0] ?? null : arr); },
    then(res: any, rej: any) { return c.lean().then(res, rej); },
  };
  return c;
}
let nid = 0;
function model(docs: any[] = [], readOnly = false) {
  const writes: string[] = [];
  const guard = (op: string) => { writes.push(op); if (readOnly) throw new Error(`write to a read-only model: ${op}`); };
  const apply = (d: any, u: any) => { Object.assign(d, u.$set ?? {}); for (const [k, v] of Object.entries(u.$inc ?? {})) d[k] = (d[k] ?? 0) + (v as number); };
  return {
    docs, writes,
    find: (q: any) => chain(docs.filter((d) => matches(d, q)), false),
    findOne: (q: any) => chain(docs.filter((d) => matches(d, q)), true),
    countDocuments: (q: any) => Promise.resolve(docs.filter((d) => matches(d, q)).length),
    create: async (d: any) => { guard('create'); const x = { _id: `id${++nid}`, ...d, save: async () => x }; docs.push(x); return x; },
    insertMany: async () => guard('insertMany'),
    deleteMany: async () => guard('deleteMany'),
    updateOne: async (q: any, u: any, o: any = {}) => {
      guard('updateOne');
      const d = docs.find((x) => matches(x, q));
      if (d) { apply(d, u); return { modifiedCount: 1 }; }
      if (o.upsert) { const x: any = { _id: `id${++nid}`, ...Object.fromEntries(Object.entries(q).filter(([, v]) => typeof v !== 'object' || v === null)), ...(u.$setOnInsert ?? {}) }; apply(x, u); docs.push(x); }
      return { modifiedCount: 0 };
    },
    updateMany: async (q: any, u: any) => { guard('updateMany'); const ds = docs.filter((x) => matches(x, q)); ds.forEach((d) => apply(d, u)); return { modifiedCount: ds.length }; },
  };
}

// ---- data: 300 rising sessions to 2026-12-02, then a sharp drop today (a textbook RSI(2) pullback above the 200-day) ----
const sessions = (n: number, end: string) => { const out: string[] = []; const t = new Date(end + 'T12:00:00Z'); while (out.length < n) { const wd = t.getUTCDay(); if (wd && wd !== 6) out.unshift(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() - 1); } return out; };
const days = sessions(300, '2026-12-02');
const rising: Bar[] = days.map((d, i) => { const c = 50 + i * 0.2; return { d, o: c, h: c * 1.01, l: c * 0.99, c, v: 1e6 }; });
const SYM = UNIVERSE[0];
const NOW = new Date('2026-12-03T16:00:00Z'); // 11:00 ET, Thursday
const q = (symbol: string, price: number) => ({ symbol, price, high: price * 1.01, low: price * 0.98, volume: 5e5, prevClose: 109.8, time: NOW.getTime() - 60e3 });

function setup(ordersDocs: any[] = []) {
  const m = { rows: model(), orders: model(ordersDocs, true), positions: model([], true), accounts: model([{ name: 'portfolio', sleeveT: {} }], true), runs: model(), hourBars: model([], true), scans: model([], true) };
  const data: any = { getBars: async (s: string) => (s === 'SPY' || s === SYM ? rising : []) };
  const earnings: any = { forSymbol: async () => [] };
  const svc = new ProvisionalService(data, earnings, m.rows as any, m.orders as any, m.positions as any, m.accounts as any, m.runs as any, m.hourBars as any, m.scans as any);
  svc.fetchBatch = async (syms) => syms.flatMap((s) => (s === 'SPY' ? [q('SPY', 110)] : s === SYM ? [q(SYM, 104)] : []));
  svc.spacingMs = 0;
  return { svc, m };
}

describe('provisional_watch@1.0.0 helpers', () => {
  it('one clear rule per timeframe; weekly configured but inactive', () => {
    expect(Object.keys(WATCH_TF).sort()).toEqual(['1h', '4h', 'daily', 'weekly']);
    expect(WATCH_TF.weekly.active).toBe(false);
    expect(WATCH_TF.daily.review).toBe('Yesterday');
    expect(WATCH_TF['1h'].review).toBe('Last bar');
  });
  it('watch slots every 15 minutes 09:45–15:59 ET on weekdays only; morning clear from 09:25 ET', () => {
    expect(watchSlot(new Date('2026-12-03T16:07:00Z'))).toBe('2026-12-03 11:00');
    expect(watchSlot(new Date('2026-12-03T14:40:00Z'))).toBeNull(); // 09:40 ET
    expect(watchSlot(new Date('2026-12-03T21:05:00Z'))).toBeNull(); // 16:05 ET
    expect(watchSlot(new Date('2026-12-05T16:00:00Z'))).toBeNull(); // Saturday
    expect(morningClearDate(new Date('2026-12-04T14:20:00Z'))).toBeNull(); // 09:20 ET
    expect(morningClearDate(new Date('2026-12-04T14:26:00Z'))).toBe('2026-12-04');
  });
  it('next check: next quarter hour in the window; after the close or a weekend, the next open slot (UTC instants)', () => {
    expect(nextWatchAt(new Date('2026-12-03T16:07:00Z')).toISOString()).toBe('2026-12-03T16:15:00.000Z');
    expect(nextWatchAt(new Date('2026-12-03T14:00:00Z')).toISOString()).toBe('2026-12-03T14:45:00.000Z'); // 09:00 ET → 09:45 ET
    expect(nextWatchAt(new Date('2026-12-03T20:59:30Z')).toISOString()).toBe('2026-12-04T14:45:00.000Z'); // 15:59 ET: next is tomorrow 09:45
    expect(nextWatchAt(new Date('2026-12-04T22:00:00Z')).toISOString()).toBe('2026-12-07T14:45:00.000Z'); // Friday evening → Monday
  });
  it('forming 1h and 4h slots', () => {
    const s = formingSlots(new Date('2026-12-03T19:10:00Z'))!; // 14:10 ET
    expect(s.h1.d).toBe('2026-12-03 13:30');
    expect(s.h4.d).toBe('2026-12-03 13:30');
    expect(new Date(s.h1.t).toISOString()).toBe('2026-12-03T18:30:00.000Z');
  });
  it('provisional daily bar uses the price now as the close', () => {
    const b = provisionalDailyBar('2026-12-03', q('X', 104) as any, [], 110);
    expect(b).toMatchObject({ d: '2026-12-03', o: 109.8, c: 104 });
    expect(b.l).toBeLessThanOrEqual(104);
  });
  it('parses the batch quote', () => {
    const j = { spark: { result: [{ symbol: 'AAPL', response: [{ meta: { regularMarketPrice: 345.2, regularMarketDayHigh: 349, regularMarketDayLow: 343, regularMarketVolume: 12e6, chartPreviousClose: 350.9, regularMarketTime: 1796314577 } }] }] } };
    expect(parseSpark(j)[0]).toMatchObject({ symbol: 'AAPL', price: 345.2, volume: 12e6, prevClose: 350.9, time: 1796314577000 });
  });
  it('outcome text', () => {
    expect(outcomeOf({ status: 'filled', fillPrice: 101.5, fillDate: '2026-12-04' }).text).toBe('filled 2026-12-04 at $101.50');
    expect(outcomeOf({ status: 'skipped', statusReason: 'sleeve full' }).skipReason).toBe('sleeve full');
    expect(outcomeOf(null).filled).toBe(false);
  });
});

describe('provisional watch never creates orders (t2339u)', () => {
  it('a watch step lists a likely row and writes nothing to orders, positions or accounts', async () => {
    const { svc, m } = setup();
    const s = await svc.watchPass('2026-12-03 11:00', NOW);
    expect(s.likely).toBeGreaterThan(0);
    const pull = m.rows.docs.find((r) => r.strategyId === 'pullback_rsi2' && r.symbol === SYM);
    expect(pull).toMatchObject({ tf: 'daily', status: 'likely', barKey: '2026-12-03', seenIntraday: true, price: 104 });
    expect(m.orders.writes).toEqual([]);
    expect(m.positions.writes).toEqual([]);
    expect(m.accounts.writes).toEqual([]);
  });
  it('closed market or stale quotes: nothing is read', async () => {
    const { svc, m } = setup();
    svc.fetchBatch = async (syms) => syms.map((x) => ({ ...q(x, 100), time: NOW.getTime() - 2 * 864e5 }));
    await svc.watchPass('2026-12-03 11:15', new Date(NOW.getTime() + 15 * 60e3));
    expect(m.rows.docs).toHaveLength(0);
  });
  it('after the nightly run: Confirmed when it created the real order, Didn\'t confirm otherwise; cleared next morning', async () => {
    const order = { _id: 'o1', account: 'portfolio', strategyId: 'pullback_rsi2', strategyVersion: '1.0.0', symbol: SYM, signalDate: '2026-12-03', status: 'pending', refPrice: 104 };
    const { svc, m } = setup([order]);
    await svc.watchPass('2026-12-03 11:00', NOW);
    const others = m.rows.docs.filter((r) => r.strategyId !== 'pullback_rsi2').length;
    m.runs.docs.push({ name: 'daily', key: '2026-12-03', status: 'ok', startedAt: new Date() });
    await svc.settleDaily();
    expect(m.rows.docs.find((r) => r.strategyId === 'pullback_rsi2')).toMatchObject({ status: 'confirmed', orderStatus: 'pending', outcome: 'waiting for the next open' });
    expect(m.rows.docs.filter((r) => r.status === 'not_confirmed')).toHaveLength(others);
    expect(await svc.clearMorning(new Date('2026-12-04T14:20:00Z'))).toBe(0); // 09:20 ET: still on the list
    expect(await svc.clearMorning(new Date('2026-12-04T14:30:00Z'))).toBe(m.rows.docs.length);
    order.status = 'filled';
    Object.assign(order, { fillPrice: 103.2, fillDate: '2026-12-04' });
    await svc.settleDaily();
    expect(m.rows.docs.find((r) => r.strategyId === 'pullback_rsi2')).toMatchObject({ filled: true, fillPrice: 103.2 });
    expect(m.orders.writes).toEqual([]);
    const b = await svc.board();
    expect(b.board).toHaveLength(0);
    expect(b.review.length).toBe(m.rows.docs.length);
  });
  it('an order the watch never saw gets one insert-only row; later passes leave its times alone (timestamps off)', async () => {
    const order = { _id: 'o2', account: 'portfolio', strategyId: 'pullback_rsi2', strategyVersion: '1.0.0', symbol: SYM, signalDate: '2026-12-03', status: 'pending', refPrice: 104 };
    const { svc, m } = setup([order]);
    const opts: any[] = [];
    const orig = m.rows.updateOne;
    m.rows.updateOne = async (q: any, u: any, o: any = {}) => { if (u.$setOnInsert) opts.push(o); return orig(q, u, o); };
    m.runs.docs.push({ name: 'daily', key: '2026-12-03', status: 'ok', startedAt: new Date() });
    await svc.settleDaily();
    const row = m.rows.docs.find((r) => r.strategyId === 'pullback_rsi2');
    expect(row).toMatchObject({ status: 'confirmed', seenIntraday: false });
    expect(row.createdAt).toBeInstanceOf(Date);
    const first = row.updatedAt;
    await svc.settleDaily();
    expect(m.rows.docs.filter((r) => r.strategyId === 'pullback_rsi2')).toHaveLength(1);
    expect(row.updatedAt).toBe(first);
    expect(opts.length).toBeGreaterThan(0);
    for (const o of opts) expect(o).toMatchObject({ upsert: true, timestamps: false });
  });
});
