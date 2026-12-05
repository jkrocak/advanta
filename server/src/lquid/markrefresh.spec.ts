import { afterEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { MarkRefreshRateLimited, MarkRefreshService, sparkOnce } from './markrefresh.service';
import { CONTROL_IDS } from './paper.service';
import { etInstant } from './core/open-fill';
import { Quote } from './core/provisional';

/* ---------- in-memory stand-ins (same idea as openfill.spec.ts) ---------- */
const get = (d: any, k: string) => k.split('.').reduce((a, p) => a?.[p], d);
const matchVal = (x: any, v: any) => (v && typeof v === 'object' && !(v instanceof Date) ? Object.entries(v).every(([op, w]: [string, any]) => (op === '$in' ? w.includes(x) : op === '$ne' ? x !== w : false)) : x === v);
const matches = (d: any, q: any = {}) => Object.entries(q).every(([k, v]) => matchVal(get(d, k), v));
const clone = (d: any) => structuredClone(d);
function model(name: string, writes: string[]) {
  const docs: any[] = [];
  const w = (op: string) => () => { writes.push(`${name}.${op}`); };
  return {
    docs,
    find: (q: any) => ({ lean: async () => docs.filter((d) => matches(d, q)).map(clone) }),
    findOne: (q: any) => ({ lean: async () => clone(docs.find((d) => matches(d, q)) ?? null) }),
    updateOne: async (q: any, u: any) => {
      writes.push(`${name}.updateOne ${JSON.stringify(Object.keys(u.$set ?? {}))}${Object.keys(u).filter((k) => k !== '$set').join(',')}`);
      const d = docs.find((x) => matches(x, q));
      if (d) Object.assign(d, u.$set ?? {});
      return { modifiedCount: d ? 1 : 0 };
    },
    create: w('create'), insertMany: w('insertMany'), updateMany: w('updateMany'), deleteOne: w('deleteOne'), deleteMany: w('deleteMany'), replaceOne: w('replaceOne'), findOneAndUpdate: w('findOneAndUpdate'),
  };
}

const D = '2026-12-04';
const CTRL = CONTROL_IDS.includes('random_4h') ? 'random_4h' : CONTROL_IDS[0];
const AT = etInstant(D, 12, 25);
const q = (symbol: string, price: number, time = AT - 4e3): Quote => ({ symbol, price, high: price, low: price, volume: 1, prevClose: null, time });

function world(opts: { quotes?: (s: string[]) => Promise<Quote[]> } = {}) {
  const writes: string[] = [];
  const positions = model('positions', writes);
  const state = (stop: number) => ({ stop, entry: 100, barsHeld: 3, highestClose: 105, target: 120, partialDone: false });
  positions.docs.push(
    { _id: 'p1', account: 'portfolio', symbol: 'AAA', strategyId: 'trend', status: 'open', entryDate: '2026-12-01', entry: 100, shares: 10, lastClose: 104, mark: 104, markAt: '2026-12-04 10:30', state: state(92), partials: [] },
    { _id: 'p2', account: 'portfolio', symbol: 'BBB', strategyId: 'rr_1h', status: 'open', entryDate: '2026-12-03 13:30', entry: 50, shares: 20, lastClose: 51, mark: 51, markAt: '2026-12-04 10:30', state: { ...state(46), managed: true }, partials: [{ shares: 5, price: 55 }] },
    { _id: 'p3', account: CTRL, symbol: 'ADP', strategyId: CTRL, status: 'open', entryDate: '2026-12-02 13:30', entry: 300, shares: 3, lastClose: 305, state: state(276), partials: [] },
    { _id: 'p4', account: 'portfolio', symbol: 'CCC', strategyId: 'trend', status: 'closed', entryDate: '2026-11-20', exitDate: '2026-12-02', entry: 80, shares: 5, lastClose: 70, mark: 70, markAt: '2026-12-02', state: state(73) },
    { _id: 'p5', account: 'trend', symbol: 'ZZZ', strategyId: 'trend', status: 'open', entryDate: '2026-10-01', entry: 10, shares: 1, lastClose: 11 },
  );
  const fetched: string[][] = [];
  const quotes = opts.quotes ?? (async (s: string[]) => s.map((x) => q(x, { AAA: 106, BBB: 52, ADP: 310, CCC: 1, ZZZ: 1 }[x] ?? 1)));
  const intraday: any = { busy: false }, scheduler: any = { busy: false }, openfill: any = { busy: false };
  const svc = new MarkRefreshService(intraday, scheduler, openfill, positions as any);
  svc.fetchQuotes = async (s) => { fetched.push(s); return quotes(s); };
  let now = AT;
  svc.clock = () => now;
  const timers: { fn: () => void; ms: number; armedAt: number }[] = [];
  svc.setTimer = (fn, ms) => { timers.push({ fn, ms, armedAt: now }); return timers.length; };
  return { svc, positions, writes, fetched, intraday, scheduler, openfill, timers, setNow: (t: number) => { now = t; } };
}
const byId = (w: ReturnType<typeof world>, id: string) => w.positions.docs.find((d) => d._id === id);
const TRADE_KEYS = ['state', 'shares', 'entry', 'entryDate', 'partials', 'status', 'lastClose', 'exitDate', 'account', 'strategyId'];

describe('MarkRefreshService.tick', () => {
  it('symbol set: portfolio opens only (the retired random controls are frozen, not marked), excluding closed and other accounts; one batched call', async () => {
    const w = world();
    const r = await w.svc.tick(AT);
    expect(w.fetched).toEqual([['AAA', 'BBB']]);
    expect(r).toEqual({ status: 'ok', symbols: 2, written: 2, skipped: {} });
  });

  it('only mark / markAt / markAtTs change (deep compare); trade state untouched; no other writes', async () => {
    const w = world();
    const before = clone(w.positions.docs);
    await w.svc.tick(AT);
    const after = w.positions.docs;
    for (let i = 0; i < before.length; i++) {
      const { mark: _m, markAt: _a, markAtTs: _t, ...b } = before[i];
      const { mark: _m2, markAt: _a2, markAtTs: _t2, ...a } = clone(after[i]);
      expect(a).toEqual(b);
      for (const k of TRADE_KEYS) expect(after[i][k]).toEqual(before[i][k]);
    }
    expect(byId(w, 'p1')).toMatchObject({ mark: 106, markAt: D, markAtTs: new Date(AT - 4e3) });
    expect(byId(w, 'p3')).toEqual(before[2]); // frozen control: not marked
    expect(byId(w, 'p4')).toEqual(before[3]);
    expect(byId(w, 'p5')).toEqual(before[4]);
    // writes: updateOne with exactly the three mark fields, nothing else, no ledger / order / account / job-run models
    expect(w.writes).toEqual(Array(2).fill('positions.updateOne ["mark","markAt","markAtTs"]'));
  });

  it('outside hours / weekend / off-grid: no fetch, no write', async () => {
    const w = world();
    for (const t of [etInstant(D, 9, 25), etInstant(D, 16, 5), etInstant('2026-12-05', 12, 0), AT + 60e3]) {
      expect(await w.svc.tick(t)).toEqual({ status: 'skipped', reason: 'outside hours' });
    }
    expect(w.fetched).toEqual([]);
    expect(w.writes).toEqual([]);
  });

  it('the 16:00 ET slot runs (final mark of the day)', async () => {
    const w = world({ quotes: async (s) => s.map((x) => q(x, 99, etInstant(D, 16, 0))) });
    w.setNow(etInstant(D, 16, 0) + 2e3);
    const r = await w.svc.tick(etInstant(D, 16, 0));
    expect(r.status).toBe('ok');
    expect(byId(w, 'p1').mark).toBe(99);
  });

  it('no overlap: a tick while the previous run is still going is skipped', async () => {
    let release!: () => void;
    const w = world({ quotes: (s) => new Promise((res) => { release = () => res(s.map((x) => q(x, 101))); }) });
    const first = w.svc.tick(AT);
    await Promise.resolve();
    expect(w.svc.busy).toBe(true);
    expect(await w.svc.tick(AT + 300e3)).toEqual({ status: 'skipped', reason: 'overlap' });
    release();
    expect((await first).status).toBe('ok');
    expect(w.fetched.length).toBe(1);
    expect(w.svc.busy).toBe(false);
  });

  it('skips while the nightly, the hourly pass or the open-fill runs (also if one starts during the fetch)', async () => {
    for (const k of ['scheduler', 'intraday', 'openfill'] as const) {
      const w = world();
      w[k].busy = true;
      expect((await w.svc.tick(AT)).status).toBe('skipped');
      expect(w.fetched).toEqual([]);
    }
    const w = world();
    w.svc.fetchQuotes = async (s) => { w.intraday.busy = true; return s.map((x) => q(x, 101)); };
    expect(await w.svc.tick(AT)).toEqual({ status: 'skipped', reason: 'hourly pass running' });
    expect(w.writes).toEqual([]);
  });

  it('429: tick skipped, nothing written', async () => {
    const w = world({ quotes: async () => { throw new MarkRefreshRateLimited('HTTP 429'); } });
    expect(await w.svc.tick(AT)).toEqual({ status: 'skipped', reason: 'rate-limited' });
    expect(w.writes).toEqual([]);
  });

  it('stale (yesterday / holiday) and pre-open quotes are ignored', async () => {
    const w = world({ quotes: async () => [q('AAA', 1, etInstant('2026-12-03', 16, 0)), q('DDD', 1, etInstant(D, 9, 29)), q('BBB', NaN)] });
    w.positions.docs.push({ _id: 'p6', account: 'portfolio', symbol: 'DDD', strategyId: 'trend', status: 'open', entryDate: '2026-12-01', entry: 10, shares: 1, lastClose: 10, state: { stop: 9, entry: 10, barsHeld: 1, highestClose: 10, target: 12, partialDone: false }, partials: [] });
    const r = await w.svc.tick(AT);
    expect(r).toEqual({ status: 'ok', symbols: 3, written: 0, skipped: { 'stale quote': 1, 'pre-open quote': 1, 'bad price': 1 } });
    expect(w.writes).toEqual([]);
  });

  it('does not overwrite a newer hourly mark or a newer markAtTs', async () => {
    const w = world();
    w.positions.docs.push({ _id: 'p6', account: 'portfolio', symbol: 'DDD', strategyId: 'trend', status: 'open', entryDate: '2026-12-01', entry: 10, shares: 1, lastClose: 10, state: { stop: 9, entry: 10, barsHeld: 1, highestClose: 10, target: 12, partialDone: false }, partials: [] });
    byId(w, 'p1').markAt = '2026-12-04 11:30'; // bar ends 12:30 > quote 12:24:56
    byId(w, 'p6').markAtTs = new Date(AT);
    const r = await w.svc.tick(AT);
    expect(r).toMatchObject({ written: 1, skipped: { 'newer mark': 1, 'newer markAtTs': 1 } });
    expect(byId(w, 'p1').mark).toBe(104);
    expect(byId(w, 'p6').mark).toBeUndefined();
    expect(byId(w, 'p2').mark).toBe(52);
  });
});

describe('MarkRefreshService scheduling', () => {
  it('arms on the wall-clock grid and re-arms from the clock at fire time; a slow run does not shift later slots', async () => {
    const w = world();
    w.setNow(etInstant(D, 12, 22) + 17e3); // process started at an arbitrary time
    w.svc.arm(w.svc.clock());
    expect(w.svc.nextAt).toBe(etInstant(D, 12, 25));
    expect(w.timers[0].ms).toBe(2 * 60e3 + 43e3);
    // fire slightly late; the quote fetch takes 7 minutes of wall-clock
    w.setNow(etInstant(D, 12, 25) + 30);
    w.svc.fetchQuotes = async (s) => { w.setNow(etInstant(D, 12, 32) + 5e3); return s.map((x) => q(x, 101)); };
    const fired = w.svc.fire(etInstant(D, 12, 25));
    // re-armed before the run, from the clock: next slot is 12:30, not run end + 5 minutes
    expect(w.svc.nextAt).toBe(etInstant(D, 12, 30));
    expect(w.timers[1].ms).toBe(5 * 60e3 - 30);
    // the 12:30 slot fires while the slow run is still going -> skipped (no overlap), re-arms 12:35
    w.setNow(etInstant(D, 12, 30));
    expect(await w.svc.fire(etInstant(D, 12, 30))).toEqual({ status: 'skipped', reason: 'overlap' });
    expect(w.svc.nextAt).toBe(etInstant(D, 12, 35));
    await fired;
    expect(w.svc.nextAt).toBe(etInstant(D, 12, 35));
  });

  it('after the 16:00 slot the next timer is the next weekday 09:30 ET; an early timer waits for its slot', async () => {
    const w = world();
    w.setNow(etInstant(D, 16, 0));
    await w.svc.fire(etInstant(D, 16, 0));
    expect(new Date(w.svc.nextAt!).toISOString()).toBe('2026-12-07T14:30:00.000Z');
    w.setNow(etInstant(D, 12, 24) + 30e3);
    expect(await w.svc.fire(AT)).toEqual({ status: 'skipped', reason: 'early' });
    expect(w.svc.nextAt).toBe(AT);
  });

  it('off switch: no timer when LQUID_MARKREFRESH=off, NODE_ENV=test or LQUID_SCHEDULER=off', () => {
    expect(MarkRefreshService.shouldSchedule({})).toBe(true);
    expect(MarkRefreshService.shouldSchedule({ LQUID_MARKREFRESH: 'off' })).toBe(false);
    expect(MarkRefreshService.shouldSchedule({ NODE_ENV: 'test' })).toBe(false);
    expect(MarkRefreshService.shouldSchedule({ LQUID_SCHEDULER: 'off' })).toBe(false);
    expect(MarkRefreshService.shouldSchedule({}, 'live')).toBe(false);
    const w = world();
    w.svc.onModuleInit(); // vitest runs with NODE_ENV=test
    expect(w.timers).toEqual([]);
  });
});

describe('sparkOnce', () => {
  afterEach(() => vi.restoreAllMocks());
  it('one batched spark call; a 429 is retried at most once, then gives up', async () => {
    const spy = vi.spyOn(axios, 'get').mockRejectedValue({ response: { status: 429 } });
    await expect(sparkOnce(['AAA', 'ADP'], 0)).rejects.toBeInstanceOf(MarkRefreshRateLimited);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(String(spy.mock.calls[0][0])).toContain('/v7/finance/spark?symbols=AAA,ADP&');
  });
  it('parses the spark response', async () => {
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { spark: { result: [{ symbol: 'ADP', response: [{ meta: { regularMarketPrice: 310, regularMarketTime: 1_800_000_000 } }] }] } } });
    expect(await sparkOnce(['ADP'], 0)).toMatchObject([{ symbol: 'ADP', price: 310, time: 1_800_000_000_000 }]);
  });
});
