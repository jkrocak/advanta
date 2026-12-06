import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { PaperService } from './paper.service';
import { OpenFillRateLimited, OpenFillService } from './openfill.service';
import { computeIndicators } from './core/indicators';
import { makeContext } from './core/strategies';
import { etInstant } from './core/open-fill';
import { withPortfolioLock } from './core/portfolio';
import { COST_PER_SIDE, TRADING_MODE } from './lquid.config';
import { Bar } from './core/types';
import { SkepticService } from './skeptic.service';

// only generateSignals reads signalAt (stubbed in world()); the skeptic queue test turns real signals on for named symbols
const SIGNALS = new Set<string>();
vi.mock('./core/strategies', async (orig) => {
  const real: any = await orig();
  return { ...real, signalAt: (ctx: any, i: number, cfg: any) => (SIGNALS.has(ctx.symbol) ? { refPrice: ctx.bars[i].c, pivot: null, maxEntry: null, score: 1, notes: ['test signal'], plan: null } : real.signalAt(ctx, i, cfg)) };
});

/* ---------- a tiny in-memory stand-in for the mongoose calls the paper service makes ---------- */
const get = (d: any, k: string) => k.split('.').reduce((a, p) => a?.[p], d);
function matchVal(x: any, v: any): boolean {
  if (v === null) return x == null;
  if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) {
    return Object.entries(v).every(([op, w]: [string, any]) =>
      op === '$in' ? w.includes(x) : op === '$nin' ? !w.includes(x) : op === '$gt' ? x > w : op === '$lte' ? x <= w : op === '$lt' ? x < w : op === '$gte' ? x >= w : op === '$ne' ? x !== w : false);
  }
  return x === v;
}
const matches = (d: any, q: any = {}) => Object.entries(q).every(([k, v]) => matchVal(get(d, k), v));
const plain = (d: any) => JSON.parse(JSON.stringify(d));
let nid = 0;
function model(name: string, opts: { delayMs?: number; onWrite?: (op: string) => void } = {}) {
  const docs: any[] = [];
  const tick = () => (opts.delayMs ? new Promise((r) => setTimeout(r, opts.delayMs)) : Promise.resolve());
  const wrote = (op: string) => opts.onWrite?.(`${name}.${op}`);
  class Doc {
    [k: string]: any;
    constructor(d: any) { Object.assign(this, { _id: `${name}${++nid}` }, d); }
    async save() { await tick(); wrote('save'); if (!docs.includes(this)) docs.push(this); return this; }
    markModified() {}
    toObject() { return plain(this); }
  }
  const chain = (arr: any[], single: boolean) => {
    const c: any = {
      sort(spec: any) { const [k, dir] = Object.entries(spec)[0] as [string, number]; arr = [...arr].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * dir); return c; },
      limit(n: number) { arr = arr.slice(0, n); return c; },
      lean() { return tick().then(() => (single ? (arr[0] ? plain(arr[0]) : null) : arr.map(plain))); },
      then(res: any, rej: any) { return tick().then(() => (single ? arr[0] ?? null : arr)).then(res, rej); },
    };
    return c;
  };
  const M: any = function (d: any) { return new Doc(d); };
  Object.assign(M, {
    docs,
    find: (q: any) => chain(docs.filter((d) => matches(d, q)), false),
    findOne: (q: any) => chain(docs.filter((d) => matches(d, q)), true),
    countDocuments: async (q: any) => docs.filter((d) => matches(d, q)).length,
    create: async (d: any) => { await tick(); wrote('create'); const x = new Doc(d); docs.push(x); return x; },
    insertMany: async (xs: any[]) => { wrote('insertMany'); for (const x of xs) docs.push(new Doc(x)); },
    updateOne: async (q: any, u: any, o: any = {}) => {
      await tick();
      wrote('updateOne');
      const d = docs.find((x) => matches(x, q));
      if (d) { Object.assign(d, u.$set ?? {}); return { modifiedCount: 1 }; }
      if (o.upsert) docs.push(new Doc({ ...q, ...(u.$set ?? {}) }));
      return { modifiedCount: 0 };
    },
    updateMany: async (q: any, u: any) => { wrote('updateMany'); const ds = docs.filter((x) => matches(x, q)); ds.forEach((d) => Object.assign(d, u.$set ?? {})); return { modifiedCount: ds.length }; },
    aggregate: async () => [],
  });
  return M;
}

/* ---------- fixture: 260 rising sessions to 2026-12-03 (signal day), then today's bar 2026-12-04 ---------- */
const D = '2026-12-04';
const SIG = '2026-12-03';
const sessions = (n: number, end: string) => { const out: string[] = []; const t = new Date(end + 'T12:00:00Z'); while (out.length < n) { const wd = t.getUTCDay(); if (wd && wd !== 6) out.unshift(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() - 1); } return out; };
const DAYS = sessions(260, SIG);
function bars(px: number, today: { o: number; h: number; l: number; c: number }): Bar[] {
  const hist: Bar[] = DAYS.map((d, i) => { const c = px * (0.8 + (0.2 * i) / DAYS.length); return { d, o: c, h: c * 1.005, l: c * 0.995, c, v: 1e6 }; });
  return [...hist, { d: D, ...today, v: 1e6 }];
}
/** Today's daily bars. EEE gaps fine but trades through its 8% stop intraday; DDD hits its managed target. */
const TODAY: Record<string, { o: number; h: number; l: number; c: number }> = {
  AAA: { o: 100, h: 101, l: 99, c: 100.5 },
  BBB: { o: 50, h: 51, l: 49.5, c: 50.5 },
  CCC: { o: 80, h: 81, l: 79.5, c: 80.5 },
  DDD: { o: 40, h: 44, l: 39.8, c: 43 },
  EEE: { o: 60, h: 60.5, l: 54, c: 55 },
  FFF: { o: 200, h: 202, l: 199, c: 201 },
};
function ctxsOf() {
  const m = new Map<string, any>();
  for (const [s, t] of Object.entries(TODAY)) { const b = bars(t.o, t); m.set(s, makeContext(s, b, computeIndicators(b), () => true)); }
  return m;
}
const order = (strategyId: string, symbol: string, extra: any = {}) => ({ account: 'portfolio', side: 'buy', status: 'pending', strategyId, strategyVersion: '1.0.0', symbol, signalDate: SIG, score: 1, refPrice: TODAY[symbol]?.o ?? 50, maxEntry: null, plan: null, notes: [], reserved: { shares: 0, cost: 0, risk: 0 }, ...extra });
/** Ranked order (sleeve priority): AAA, BBB (pullback), CCC (breakout), DDD (range, managed), EEE (high52, last). */
const ORDERS = () => [
  order('pullback_rsi2', 'AAA', { score: 2, reserved: { shares: 3, cost: 300, risk: 24 } }),
  order('pullback_rsi2', 'BBB', { score: 1 }),
  order('base_breakout', 'CCC', { maxEntry: 82 }),
  order('range_reversion', 'DDD', { plan: { stop: 37, target: 45, atr: 1.2 } }), // target not reached today
  order('high52_momentum', 'EEE'),
];

function world(o: { paused?: boolean; orders?: any[]; delayMs?: number; onWrite?: (op: string) => void; lastProcessedDate?: string; cash?: number } = {}) {
  const m = { accounts: model('acct', o), positions: model('pos', o), orders: model('ord', o), ledger: model('led', o), equity: model('eq', o), runs: model('run', o) };
  m.accounts.docs.push(new (m.accounts as any)({ name: 'portfolio', kind: 'portfolio', cash: o.cash ?? 9000, hwm: 10000, startingEquity: 10000, lastProcessedDate: o.lastProcessedDate ?? SIG, paused: !!o.paused }));
  // an older position (pullback FFF since 12-02) that stays open today
  m.positions.docs.push(new (m.positions as any)({ account: 'portfolio', symbol: 'FFF', strategyId: 'pullback_rsi2', strategyVersion: '1.0.0', entryDate: '2026-12-02', entry: 200, shares: 5, status: 'open', lastClose: 199, mark: 199, markAt: SIG, state: { entry: 200, stop: 184, target: null, barsHeld: 1, pendingExit: null } }));
  for (const x of o.orders ?? ORDERS()) m.orders.docs.push(new (m.orders as any)(x));
  const analysis: any = { contextSeries: async () => { throw new Error('no series in tests'); }, market: async () => ({ summary: null, bars: [] }) };
  const news: any = { read: async () => { throw new Error('no news in tests'); } };
  const phase: any = { snapshot: async () => null };
  const paper = new PaperService(analysis, news, phase, m.accounts, m.positions, m.orders, m.ledger, m.equity);
  (paper as any).generateSignals = async () => []; // step 4 (new signals) is not under test here
  const nightly = () => (paper as any).portfolioDay(D, ctxsOf()) as Promise<string[]>;
  return { m, paper, nightly };
}
const dailyOpens = () => new Map(Object.entries(TODAY).map(([s, t]) => [s, t.o]));
const acctOf = (m: any) => m.accounts.docs.find((a: any) => a.name === 'portfolio');

/** Everything a fill changes, without record-only snapshots, ids or the fill-source tag. */
function snapshot(m: any) {
  const pos = m.positions.docs.map((p: any) => ({ symbol: p.symbol, strategyId: p.strategyId, entryDate: p.entryDate, entry: p.entry, shares: p.shares, status: p.status, state: plain(p.state), lastClose: p.lastClose, mark: p.mark, markAt: p.markAt, exit: p.exit ?? null, exitDate: p.exitDate ?? null, exitReason: p.exitReason ?? null, pnl: p.pnl ?? null, partials: plain(p.partials ?? []), sizing: plain(p.sizing ?? null) })).sort((a: any, b: any) => a.symbol.localeCompare(b.symbol));
  const ord = m.orders.docs.map((o: any) => ({ symbol: o.symbol, status: o.status, shares: o.shares ?? null, fillPrice: o.fillPrice ?? null, fillDate: o.fillDate ?? null, statusReason: o.statusReason ?? null, sizing: plain(o.sizing ?? null) })).sort((a: any, b: any) => a.symbol.localeCompare(b.symbol));
  const led = m.ledger.docs.map((l: any) => ({ kind: l.kind, sleeve: l.sleeve, symbol: l.symbol, shares: l.shares, price: l.price, amount: l.amount, cashAfter: l.cashAfter }));
  const a = acctOf(m);
  return { cash: a.cash, hwm: a.hwm, lastProcessedDate: a.lastProcessedDate, paused: !!a.paused, pos, ord, led, equity: m.equity.docs.map((e: any) => ({ date: e.date, equity: e.equity, cash: e.cash })) };
}

describe('open-fill: morning + nightly == nightly only (same opens)', () => {
  it('same fills, sizes, cash, positions, exits, ledger and equity', async () => {
    const A = world();
    await A.nightly();
    const B = world();
    const morning = await B.paper.fillOpenOrders(D, dailyOpens());
    expect(morning.ok).toBe(true);
    expect(morning.fills.filter((f) => f.action === 'fill').length).toBeGreaterThanOrEqual(4);
    await B.nightly();
    expect(snapshot(B.m)).toEqual(snapshot(A.m));
    // and the fixture exercised an entry-day stop (EEE, last in the ranking)
    const eee = B.m.positions.docs.find((p: any) => p.symbol === 'EEE');
    expect(eee).toMatchObject({ status: 'closed', exitReason: 'stop', exitDate: D });
    // the morning only changed cash: lastProcessedDate, hwm, signals and reservations were the nightly's
    const C = world();
    await C.paper.fillOpenOrders(D, dailyOpens());
    expect(acctOf(C.m)).toMatchObject({ lastProcessedDate: SIG, hwm: 10000 });
    expect(C.m.orders.docs.every((o: any) => o.reserved)).toBe(true);
    expect(C.m.equity.docs).toHaveLength(0);
  });

  it('same ranking and sizing as the nightly path (reserved size, caps, order of fills)', async () => {
    const A = world();
    const logA = await A.nightly();
    const B = world();
    const res = await B.paper.fillOpenOrders(D, dailyOpens());
    const buysA = logA.filter((l) => / BUY /.test(l)).map((l) => l.split(' (size')[0]);
    const buysB = res.log.filter((l) => / BUY /.test(l)).map((l) => l.split(' (size')[0]);
    expect(buysB).toEqual(buysA);
    expect(res.fills.map((f) => f.symbol)).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'EEE']);
    expect(res.fills[0]).toMatchObject({ action: 'fill', shares: 3, binding: 'reserved size' }); // min(reserved, allowed)
    for (const f of res.fills.filter((x) => x.action === 'fill')) expect(f.cost!).toBeLessThanOrEqual(10000 * 0.05 + 1e-6); // 5% per trade
    expect(B.m.orders.docs.filter((o: any) => o.status === 'filled').every((o: any) => o.fillSource === 'open-live')).toBe(true);
    expect(A.m.orders.docs.filter((o: any) => o.status === 'filled').every((o: any) => o.fillSource === 'nightly-bar')).toBe(true);
  });
});

describe('open-fill: documented difference (docs/openfill/DEPLOY-AND-RUN.md, risks)', () => {
  it("an earlier fill's same-day exit no longer frees room for a later fill at the same open", async () => {
    // nightly-only used to apply DDD's entry-day partial (an intraday event) before sizing EEE at the same 09:30 open
    const os = ORDERS().map((o) => (o.symbol === 'DDD' ? { ...o, plan: { stop: 37, target: 43.5, atr: 1.2 } } : o));
    const A = world({ orders: os });
    await A.nightly();
    const B = world({ orders: os });
    await B.paper.fillOpenOrders(D, dailyOpens());
    await B.nightly();
    const fills = (m: any) => m.orders.docs.map((o: any) => [o.symbol, o.status, o.shares ?? null, o.fillPrice ?? null]);
    expect(fills(B.m)).toEqual(fills(A.m)); // same fills, sizes and prices here
    expect(acctOf(B.m).cash).toBeCloseTo(acctOf(A.m).cash, 9);
    const eeeLimits = (m: any) => m.orders.docs.find((o: any) => o.symbol === 'EEE').sizing.limits;
    expect(eeeLimits(B.m)['open risk cap']).toBeLessThan(eeeLimits(A.m)['open risk cap']); // sized without the later partial
  });
});

describe('open-fill: never fills twice', () => {
  it('a second morning call is a no-op; the nightly after the morning adds no buy', async () => {
    const B = world();
    await B.paper.fillOpenOrders(D, dailyOpens());
    const after1 = snapshot(B.m);
    const again = await B.paper.fillOpenOrders(D, dailyOpens());
    expect(again).toMatchObject({ ok: false, reason: expect.stringMatching(/no pending daily orders/) });
    expect(snapshot(B.m)).toEqual(after1);
    await B.nightly();
    const buys = B.m.ledger.docs.filter((l: any) => l.kind === 'buy');
    expect(buys.map((l: any) => l.symbol).sort()).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'EEE']);
    expect(B.m.positions.docs.filter((p: any) => p.entryDate === D)).toHaveLength(5);
    // after the nightly, a morning call for the same session is refused (already processed)
    expect((await B.paper.fillOpenOrders(D, dailyOpens())).reason).toMatch(/already processed/);
  });
});

describe('open-fill: live open differs from the daily bar open', () => {
  it('fills at the live open (not the prior close); maxEntry and the managed stop gap use the live open', async () => {
    const B = world();
    const live = new Map([['AAA', 101], ['BBB', 49], ['CCC', 83], ['DDD', 36.5], ['EEE', 60]]);
    const res = await B.paper.fillOpenOrders(D, live);
    const by = Object.fromEntries(res.fills.map((f) => [f.symbol, f]));
    expect(by.AAA).toMatchObject({ action: 'fill', price: 101 * (1 + COST_PER_SIDE) });
    expect(by.CCC).toMatchObject({ action: 'cancelled', reason: 'opened 83.00, above buy zone 82.00' }); // daily bar open 80 would have filled
    expect(by.DDD).toMatchObject({ action: 'cancelled', reason: 'opened 36.50, at or below the stop 37.00' });
    const pos = B.m.positions.docs.find((p: any) => p.symbol === 'AAA');
    expect(pos).toMatchObject({ entry: 101 * (1 + COST_PER_SIDE), entryDate: D, mark: 101, lastClose: 101, fillSource: 'open-live' });
    const buy = B.m.ledger.docs.find((l: any) => l.kind === 'buy' && l.symbol === 'AAA');
    expect(buy.at).toEqual(new Date(etInstant(D, 9, 30)));
    // nightly then steps the morning position through today's bar as its entry bar and marks it at the close
    await B.nightly();
    expect(B.m.positions.docs.find((p: any) => p.symbol === 'AAA')).toMatchObject({ lastClose: 100.5, mark: 100.5, markAt: D, status: 'open' });
  });
});

describe('open-fill: entry-day exits are identical', () => {
  it('a position opened in the morning is stepped with isEntryBar = true at night (stop and managed partial)', async () => {
    const one = (strategyId: string, sym: string, extra: any = {}) => [order(strategyId, sym, extra)];
    for (const os of [one('high52_momentum', 'EEE'), one('range_reversion', 'DDD', { plan: { stop: 37, target: 43.5, atr: 1.2 } })]) {
      const A = world({ orders: os });
      await A.nightly();
      const B = world({ orders: os });
      await B.paper.fillOpenOrders(D, dailyOpens());
      await B.nightly();
      expect(snapshot(B.m)).toEqual(snapshot(A.m));
    }
  });
  it('a pending exit is never applied on the entry bar (isEntryBar)', async () => {
    const B = world({ orders: [order('pullback_rsi2', 'AAA')] });
    await B.paper.fillOpenOrders(D, dailyOpens());
    const pos = B.m.positions.docs.find((p: any) => p.symbol === 'AAA');
    pos.state = { ...pos.state, pendingExit: 'signal' }; // as if a stale flag were set: the entry bar must ignore it
    await B.nightly();
    expect(B.m.positions.docs.find((p: any) => p.symbol === 'AAA').status).toBe('open');
  });
});

describe('open-fill: stale, holiday, 429 leave the orders pending (the nightly is the fallback)', () => {
  it('no opens: nothing written, everything waits; the nightly then fills from the daily bar', async () => {
    const writes: string[] = [];
    const B = world({ onWrite: (w) => writes.push(w) });
    const res = await B.paper.fillOpenOrders(D, new Map());
    expect(res.fills.every((f) => f.action === 'wait')).toBe(true);
    expect(writes).toEqual([]);
    expect(B.m.orders.docs.every((o: any) => o.status === 'pending')).toBe(true);
    const A = world();
    await A.nightly();
    await B.nightly();
    expect(snapshot(B.m)).toEqual(snapshot(A.m));
  });
  it('some opens missing: those wait, the rest fill; the nightly fills the rest', async () => {
    const B = world();
    const res = await B.paper.fillOpenOrders(D, new Map([['AAA', 100]]));
    expect(res.fills.find((f) => f.symbol === 'AAA')!.action).toBe('fill');
    expect(B.m.orders.docs.filter((o: any) => o.status === 'pending').map((o: any) => o.symbol).sort()).toEqual(['BBB', 'CCC', 'DDD', 'EEE']);
    await B.nightly();
    expect(B.m.orders.docs.filter((o: any) => o.status === 'pending')).toHaveLength(0);
    expect(B.m.ledger.docs.filter((l: any) => l.kind === 'buy' && l.symbol === 'AAA')).toHaveLength(1);
  });
});

describe('open-fill: paused portfolio', () => {
  it('no fills (skipped: portfolio paused, as the nightly records it)', async () => {
    const B = world({ paused: true });
    const res = await B.paper.fillOpenOrders(D, dailyOpens());
    expect(res.fills.every((f) => f.action === 'skipped' && /paused/.test(f.reason!))).toBe(true);
    expect(B.m.positions.docs).toHaveLength(1);
    expect(B.m.ledger.docs).toHaveLength(0);
    expect(acctOf(B.m).cash).toBe(9000);
  });
});

describe('open-fill: preview (dry run)', () => {
  it('lists fills and skips with reasons and writes nothing', async () => {
    const writes: string[] = [];
    const B = world({ onWrite: (w) => writes.push(w) });
    const before = snapshot(B.m);
    const prev = await B.paper.fillOpenOrders(D, new Map([['AAA', 101], ['BBB', 49], ['CCC', 83], ['DDD', 40], ['EEE', 60]]), { dryRun: true });
    expect(writes).toEqual([]);
    expect(snapshot(B.m)).toEqual(before);
    expect(prev.fills.map((f) => [f.symbol, f.action])).toEqual([['AAA', 'fill'], ['BBB', 'fill'], ['CCC', 'cancelled'], ['DDD', 'fill'], ['EEE', 'fill']]);
    // the preview equals the real run's decisions
    const real = await world().paper.fillOpenOrders(D, new Map([['AAA', 101], ['BBB', 49], ['CCC', 83], ['DDD', 40], ['EEE', 60]]));
    expect(real.fills).toEqual(prev.fills);
    expect(real.cashAfter).toBeCloseTo(prev.cashAfter!, 9);
  });
});

describe('open-fill: preview of a day like Dec 4 (fixture, not production data)', () => {
  it('20 pending orders with about $9.5k cash: the caps fill some, every other order is skipped with a reason', async () => {
    const sleeves = ['pullback_rsi2', 'base_breakout', 'pead', 'cipher_confluence', 'double7_pullback'];
    const os = Array.from({ length: 20 }, (_, k) => ({ ...order(sleeves[k % 5], `S${String(k).padStart(2, '0')}`, { score: 20 - k, refPrice: 50 }), symbol: `S${String(k).padStart(2, '0')}` }));
    const w = world({ orders: os, cash: 9500 });
    const opens = new Map(os.map((o, k) => [o.symbol, 50 + k * 0.5]));
    const p = await w.paper.fillOpenOrders(D, opens, { dryRun: true });
    const fills = p.fills.filter((f) => f.action === 'fill');
    const skipped = p.fills.filter((f) => f.action !== 'fill');
    console.log(`[fixture preview] ${fills.length} fills, ${skipped.length} skipped; cash ${p.cashBefore} -> ${p.cashAfter!.toFixed(2)}; skip reasons: ${[...new Set(skipped.map((f) => f.reason))].join(' | ')}`);
    // deterministic for this synthetic book (the real count depends on the real opens and stops; the spec expects ~7-9)
    expect([fills.length, skipped.length]).toEqual([11, 9]);
    expect(new Set(skipped.map((f) => f.reason!.split(' (')[0]))).toEqual(new Set(['sleeve full', 'open risk cap']));
    expect(skipped.every((f) => typeof f.reason === 'string' && f.reason.length > 0)).toBe(true);
    expect(p.cashAfter!).toBeGreaterThanOrEqual(0.2 * p.startEquity! - 1e-6); // >= 20% cash kept
    expect(w.m.orders.docs.every((o: any) => o.status === 'pending')).toBe(true); // preview wrote nothing
  });
});

describe('open-fill: lock with the market-hours loop', () => {
  it('fillOpenOrders and an intraday pass never interleave', async () => {
    for (const first of ['fill', 'intraday'] as const) {
      const ev: string[] = [];
      const B = world({ delayMs: 2, onWrite: (w) => ev.push(`F:${w}`) });
      const intraday = () => withPortfolioLock(async () => { ev.push('I:start'); await new Promise((r) => setTimeout(r, 30)); ev.push('I:end'); });
      if (first === 'fill') await Promise.all([B.paper.fillOpenOrders(D, dailyOpens()), intraday()]);
      else await Promise.all([intraday(), B.paper.fillOpenOrders(D, dailyOpens())]);
      const s = ev.indexOf('I:start'), e = ev.indexOf('I:end');
      expect(e).toBe(s + 1); // nothing from the fill between the intraday pass's start and end
      expect(ev.filter((x) => x.startsWith('F:')).length).toBeGreaterThan(0);
    }
  });
});

describe('open-fill: paper only', () => {
  it('TRADING_MODE stays paper and the job refuses anything else', () => {
    expect(TRADING_MODE).toBe('paper');
    expect(OpenFillService.shouldSchedule({ NODE_ENV: 'production' }, 'paper')).toBe(true);
    expect(OpenFillService.shouldSchedule({ NODE_ENV: 'production' }, 'live')).toBe(false);
    expect(OpenFillService.shouldSchedule({ NODE_ENV: 'production', LQUID_OPENFILL: 'off' }, 'paper')).toBe(false);
    expect(OpenFillService.shouldSchedule({ NODE_ENV: 'test' }, 'paper')).toBe(false);
  });
  it('no broker code on the open-fill path', () => {
    for (const f of ['openfill.service.ts', 'core/open-fill.ts', 'paper.service.ts']) {
      const src = readFileSync(join(__dirname, f), 'utf8');
      expect(src).not.toMatch(/alpaca|broker\.|placeOrder|submitOrder|api\.alpaca/i);
    }
  });
});

/* ---------- the job: runs, retries, idempotency, switch ---------- */
function chart(symbol: string, d: string, open: number | null, marketDay = d) {
  const t = Math.floor(etInstant(d, 9, 30) / 1000);
  return { chart: { result: [{ meta: { symbol, regularMarketTime: Math.floor(etInstant(marketDay, 11, 0) / 1000) }, timestamp: [t - 60, t, t + 60], indicators: { quote: [{ open: [open, open, open] }] } }] } };
}
const NOW = new Date('2026-12-04T16:40:00Z'); // 11:40 ET (the one-time manual run)
const IN_WINDOW = (min: number) => new Date(etInstant(D, 9, 32) + min * 60e3);

describe('open-fill job', () => {
  let saved: string | undefined;
  beforeEach(() => { saved = process.env.LQUID_OPENFILL; delete process.env.LQUID_OPENFILL; });
  afterEach(() => { if (saved == null) delete process.env.LQUID_OPENFILL; else process.env.LQUID_OPENFILL = saved; });
  const job = (w: ReturnType<typeof world>, fetch: (s: string) => Promise<any>) => { const j = new OpenFillService(w.paper, w.m.runs); j.fetchChart = fetch; j.spacingMs = 0; return j; };
  const ok = async (s: string) => chart(s, D, TODAY[s].o);

  it('fills once, records lq_job_runs {openfill, ET date}; a second call is a no-op', async () => {
    const w = world();
    const j = job(w, ok);
    const r = await j.run({ now: NOW, final: true });
    expect(r).toMatchObject({ name: 'openfill', key: D, status: 'ok' });
    expect(r.summary.fills.filter((f: any) => f.action === 'fill').map((f: any) => [f.strategyId, f.symbol, f.shares])).toEqual([
      ['pullback_rsi2', 'AAA', 3], ['pullback_rsi2', 'BBB', expect.any(Number)], ['base_breakout', 'CCC', expect.any(Number)], ['range_reversion', 'DDD', expect.any(Number)], ['high52_momentum', 'EEE', expect.any(Number)],
    ]);
    const cash = acctOf(w.m).cash;
    expect(await j.run({ now: NOW, final: true })).toMatchObject({ status: 'already-run' });
    expect(await j.tick(IN_WINDOW(10))).toBeNull();
    expect(acctOf(w.m).cash).toBe(cash);
    expect(w.m.runs.docs.filter((x: any) => x.name === 'openfill')).toHaveLength(1);
  });

  it('429 after retries: run recorded as error, orders pending, retried up to 3 times, then the nightly fills', async () => {
    const w = world();
    let calls = 0;
    const j = job(w, async () => { calls++; throw new OpenFillRateLimited('HTTP 429'); });
    expect((await j.tick(IN_WINDOW(0)))).toMatchObject({ status: 'error' });
    expect(calls).toBe(1); // the batch stops at the first 429 (the fetch itself already backed off twice)
    expect(await j.tick(IN_WINDOW(2))).toBeNull(); // 5 minutes between attempts
    expect((await j.tick(IN_WINDOW(6)))).toMatchObject({ status: 'error' });
    expect((await j.tick(IN_WINDOW(12)))).toMatchObject({ status: 'error' });
    expect(await j.tick(IN_WINDOW(20))).toBeNull(); // max 3
    expect(w.m.orders.docs.every((o: any) => o.status === 'pending')).toBe(true);
    expect(acctOf(w.m).cash).toBe(9000);
    await w.nightly();
    expect(w.m.orders.docs.filter((o: any) => o.status === 'filled').every((o: any) => o.fillSource === 'nightly-bar')).toBe(true);
  });

  it('stale quotes / holiday: recorded stale, nothing filled', async () => {
    const w = world();
    const j = job(w, async (s) => chart(s, '2026-12-03', 100, '2026-12-03'));
    const r = await j.tick(IN_WINDOW(0));
    expect(r).toMatchObject({ status: 'stale' });
    expect(r.summary.missing[0].reason).toMatch(/not from today/);
    expect(w.m.orders.docs.every((o: any) => o.status === 'pending')).toBe(true);
  });

  it('missing opens: retried; on the last attempt the rest fill and the missing ones stay pending (partial)', async () => {
    const w = world();
    const j = job(w, async (s) => (s === 'EEE' ? chart(s, D, null) : ok(s)));
    expect(await j.tick(IN_WINDOW(0))).toMatchObject({ status: 'stale' });
    expect(await j.tick(IN_WINDOW(5))).toMatchObject({ status: 'stale' });
    const r = await j.tick(IN_WINDOW(10));
    expect(r).toMatchObject({ status: 'partial' });
    expect(w.m.orders.docs.filter((o: any) => o.status === 'pending').map((o: any) => o.symbol)).toEqual(['EEE']);
    expect(await j.tick(IN_WINDOW(20))).toBeNull(); // done for the day
  });

  it('LQUID_OPENFILL=off: no run (the nightly still fills); preview writes nothing', async () => {
    const w = world();
    const j = job(w, ok);
    process.env.LQUID_OPENFILL = 'off';
    expect(await j.tick(IN_WINDOW(0))).toBeNull();
    expect(await j.run({ now: NOW })).toMatchObject({ status: 'disabled' });
    const p = await j.preview(NOW);
    expect(p.summary.fills.length).toBe(5);
    expect(w.m.runs.docs).toHaveLength(0);
    expect(w.m.orders.docs.every((o: any) => o.status === 'pending')).toBe(true);
    await w.nightly();
    expect(w.m.orders.docs.some((o: any) => o.status === 'filled')).toBe(true);
  });

  it('outside the window the scheduler does nothing (the manual run is the API)', async () => {
    const w = world();
    const j = job(w, ok);
    expect(await j.tick(new Date(etInstant(D, 9, 31)))).toBeNull();
    expect(await j.tick(new Date(etInstant(D, 10, 30)))).toBeNull();
    expect(w.m.runs.docs).toHaveLength(0);
  });

  it('nothing eligible (nightly behind): recorded skipped, never filled at the wrong open', async () => {
    const w = world({ lastProcessedDate: '2026-12-02', orders: ORDERS().map((o) => ({ ...o, signalDate: '2026-12-02' })) });
    const r = await job(w, ok).run({ now: NOW, final: true });
    expect(r).toMatchObject({ status: 'skipped' });
    expect(r.summary.note).toMatch(/behind/);
    expect(w.m.orders.docs.every((o: any) => o.status === 'pending')).toBe(true);
  });
});


/* ---------- skeptic_v1 (docs/SKEPTIC.md) at the morning fill and at the queue ---------- */
function fakeSkeptic(by: Record<string, { verdict: 'PASS' | 'REDUCE' | 'VETO'; mult: number; enforced?: boolean }>) {
  const calls: any[] = [];
  return {
    calls,
    check: async (a: any) => {
      calls.push(a);
      const v = by[a.symbol] ?? { verdict: 'PASS', mult: 1 };
      return { v: 'skeptic_v1@1.0.0', stage: a.stage, symbol: a.symbol, verdict: v.verdict, mult: v.mult, reasons: [`${v.verdict} for ${a.symbol}`], asOf: new Date(a.asOfMs).toISOString(), evidence: null, mode: 'enforce', enforced: v.enforced ?? true, key: SkepticService.keyOf(a) };
    },
  };
}
const withSkeptic = (w: ReturnType<typeof world>, by: Parameters<typeof fakeSkeptic>[0]) => { const sk = fakeSkeptic(by); (w.paper as any).skeptic = sk; return sk; };

describe('skeptic: at the morning open fill', () => {
  it('a VETO is never placed (status vetoed, logged reason, no position, no ledger row); a REDUCE only shrinks', async () => {
    const base = world();
    const baseRes = await base.paper.fillOpenOrders(D, dailyOpens());
    const baseShares = Object.fromEntries(baseRes.fills.filter((f) => f.action === 'fill').map((f) => [f.symbol, f.shares!]));
    const B = world();
    const sk = withSkeptic(B, { BBB: { verdict: 'VETO', mult: 0 }, CCC: { verdict: 'REDUCE', mult: 0.5 } });
    const res = await B.paper.fillOpenOrders(D, dailyOpens());
    const by = Object.fromEntries(res.fills.map((f) => [f.symbol, f]));
    expect(by.BBB).toMatchObject({ action: 'cancelled', reason: expect.stringMatching(/^skeptic veto: VETO for BBB/) });
    const bbb = B.m.orders.docs.find((o: any) => o.symbol === 'BBB');
    expect(bbb).toMatchObject({ status: 'vetoed', statusReason: expect.stringMatching(/^skeptic veto/), fillSource: 'open-live' });
    expect(bbb.skeptic).toMatchObject({ verdict: 'VETO', stage: 'fill' });
    expect(B.m.positions.docs.some((p: any) => p.symbol === 'BBB')).toBe(false);
    expect(B.m.ledger.docs.some((l: any) => l.symbol === 'BBB')).toBe(false);
    // the REDUCE: never more than the unreduced size, binding says why
    expect(by.CCC.action).toBe('fill');
    expect(by.CCC.shares!).toBeLessThan(baseShares.CCC);
    expect(by.CCC.shares!).toBe(Math.floor(baseShares.CCC * 0.5));
    expect(by.CCC.binding).toBe('skeptic reduce');
    // everyone else filled exactly as before; the skeptic ran once per order that had an open
    expect(by.AAA.shares).toBe(baseShares.AAA);
    expect(sk.calls).toHaveLength(5);
    expect(sk.calls.every((c) => c.stage === 'fill' && c.asOfMs === etInstant(D, 9, 30))).toBe(true);
    // cash matches what was actually bought
    const spent = B.m.ledger.docs.filter((l: any) => l.kind === 'buy').reduce((a: number, l: any) => a - l.amount, 0);
    expect(acctOf(B.m).cash).toBeCloseTo(9000 - spent, 6);
    // the nightly afterwards does not place the vetoed order
    await B.nightly();
    expect(B.m.positions.docs.some((p: any) => p.symbol === 'BBB')).toBe(false);
    expect(B.m.orders.docs.find((o: any) => o.symbol === 'BBB').status).toBe('vetoed');
  });

  it('shadow (not enforced) and off change nothing', async () => {
    const A = world();
    await A.paper.fillOpenOrders(D, dailyOpens());
    const S = world();
    withSkeptic(S, { BBB: { verdict: 'VETO', mult: 0, enforced: false }, CCC: { verdict: 'REDUCE', mult: 0.5, enforced: false } });
    await S.paper.fillOpenOrders(D, dailyOpens());
    const strip = (m: any) => { const x = snapshot(m); return { ...x, ord: x.ord }; };
    expect(strip(S.m)).toEqual(strip(A.m));
    expect(S.m.orders.docs.find((o: any) => o.symbol === 'BBB').skeptic).toMatchObject({ verdict: 'VETO', enforced: false }); // still shown and logged
    const O = world();
    (O.paper as any).skeptic = { check: async () => null }; // switch off
    await O.paper.fillOpenOrders(D, dailyOpens());
    expect(snapshot(O.m)).toEqual(snapshot(A.m));
    expect(O.m.orders.docs.find((o: any) => o.symbol === 'BBB').skeptic).toBeUndefined();
  });

  it('forward-only: an order already filled is never checked, and a stock with no open yet is not judged', async () => {
    const B = world();
    await B.paper.fillOpenOrders(D, dailyOpens());
    const sk = withSkeptic(B, { AAA: { verdict: 'VETO', mult: 0 } });
    await B.paper.fillOpenOrders(D, dailyOpens()); // nothing pending any more
    expect(sk.calls).toHaveLength(0);
    const C = world();
    const sk2 = withSkeptic(C, {});
    await C.paper.fillOpenOrders(D, new Map([['AAA', 100]]));
    expect(sk2.calls.map((c) => c.symbol)).toEqual(['AAA']);
  });

  it('a preview (dry run) shows the veto and writes nothing', async () => {
    const writes: string[] = [];
    const B = world({ onWrite: (w) => writes.push(w) });
    withSkeptic(B, { BBB: { verdict: 'VETO', mult: 0 } });
    const res = await B.paper.fillOpenOrders(D, dailyOpens(), { dryRun: true });
    expect(res.fills.find((f) => f.symbol === 'BBB')).toMatchObject({ action: 'cancelled', reason: expect.stringMatching(/skeptic veto/) });
    expect(writes).toEqual([]);
    expect(B.m.orders.docs.every((o: any) => o.status === 'pending' && o.skeptic === undefined)).toBe(true);
  });

  it('a queue-stage REDUCE and an open-stage PASS keep the smaller size (the stricter stage wins)', async () => {
    const queued = { v: 'skeptic_v1@1.0.0', stage: 'queue', symbol: 'AAA', verdict: 'REDUCE', mult: 0.5, reasons: ['queue reduce'], asOf: 'x', evidence: null, mode: 'enforce', enforced: true, key: 'portfolio|pullback_rsi2|AAA|2026-12-03||queue' };
    const os = ORDERS().map((o) => (o.symbol === 'AAA' ? { ...o, reserved: { shares: 10, cost: 1000, risk: 80 }, skeptic: queued } : o));
    const A = world({ orders: os });
    withSkeptic(A, {});
    const res = await A.paper.fillOpenOrders(D, dailyOpens());
    const aaa = res.fills.find((f) => f.symbol === 'AAA')!;
    expect(aaa.action).toBe('fill');
    const full = world({ orders: os.map((o) => (o.symbol === 'AAA' ? { ...o, skeptic: undefined } : o)) });
    const fullRes = await full.paper.fillOpenOrders(D, dailyOpens());
    expect(aaa.shares!).toBeLessThanOrEqual(Math.floor(fullRes.fills.find((f) => f.symbol === 'AAA')!.shares! * 0.5));
  });
});

describe('skeptic: at the queue (nightly signals)', () => {
  it('a VETO is recorded as a vetoed order (never pending); REDUCE and PASS are queued with the verdict', async () => {
    SIGNALS.clear();
    ['AAA', 'BBB', 'CCC'].forEach((s) => SIGNALS.add(s));
    try {
      const B = world({ orders: [] });
      const sk = withSkeptic(B, { BBB: { verdict: 'VETO', mult: 0 }, CCC: { verdict: 'REDUCE', mult: 0.5 } });
      const cfg: any = (await import('./lquid.config')).STRATEGIES.find((c) => c.id === 'pullback_rsi2');
      const log: string[] = [];
      const out: any[] = await (PaperService.prototype as any).generateSignals.call(B.paper, cfg, SIG, ctxsOf(), log);
      expect(out.map((o) => o.symbol).sort()).toEqual(['AAA', 'CCC']);
      const byS = Object.fromEntries(B.m.orders.docs.map((o: any) => [o.symbol, o]));
      expect(byS.BBB).toMatchObject({ status: 'vetoed', statusReason: expect.stringMatching(/^skeptic veto/) });
      expect(byS.BBB.skeptic).toMatchObject({ verdict: 'VETO', stage: 'queue' });
      expect(byS.CCC).toMatchObject({ status: 'pending' });
      expect(byS.CCC.skeptic).toMatchObject({ verdict: 'REDUCE', mult: 0.5 });
      expect(byS.AAA.skeptic).toMatchObject({ verdict: 'PASS' });
      expect(log.some((l) => /VETO BBB: skeptic/.test(l))).toBe(true);
      expect(sk.calls.every((c) => c.stage === 'queue' && c.side === undefined)).toBe(true);
      // direction and ticker are what the strategy decided: every order is a buy of its own symbol
      expect(B.m.orders.docs.every((o: any) => o.side === 'buy')).toBe(true);
    } finally {
      SIGNALS.clear();
    }
  });
});
