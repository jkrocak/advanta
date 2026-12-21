import { afterEach, describe, expect, it } from 'vitest';
import { FlowService } from './flow.service';
import { FlowDb, FlowFeed, FlowRateLimited } from './flow.io';
import { etDate, M1, M1_MS, rthOpenMs } from './flow.core';
import { prevSessionDay } from '../market-time';
import { universeV1, SECTOR_ETF } from './flow.universe';
import { D, PD, ET, walk1m } from './flow.fixtures-spec';

/**
 * Section 5 gate 4 (the states the UI shows, at the API) and the refresh rules: lazy (only on a GET), at most once per
 * closed 5m bar plus one freeze after the close, 0.4 s serial pacing, 429 back-off with the last good board marked Stale,
 * halted symbols, fewer than 3 cards, market closed, the off switch. The database is read-only (a write would throw).
 */
const SECTORS = Object.keys(SECTOR_ETF);
const seedOf = (s: string) => [...s].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 100000;

function readOnlyDb(): FlowDb & { calls: string[] } {
  const calls: string[] = [];
  const db: FlowDb = {
    async dailyWindow(symbols, from, to) {
      calls.push(`dailyWindow ${from}..${to}`);
      if (from === to) return symbols.map((s) => ({ symbol: s, bars: [{ d: to, c: 100, v: 1 }] }));
      return symbols.map((s, i) => ({ symbol: s, bars: Array.from({ length: 20 }, (_, k) => ({ d: `2026-11-${String(k + 10).padStart(2, '0')}`, c: 100, v: 1e7 - i * 1e4 })) }));
    },
    async sectors(symbols) {
      calls.push('sectors');
      return symbols.map((s, i) => ({ symbol: s, sector: SECTORS[i % SECTORS.length] }));
    },
  };
  return new Proxy(Object.assign(db, { calls }), {
    get(t: any, k) {
      if (!['dailyWindow', 'sectors', 'calls', 'then'].includes(String(k))) throw new Error(`write or unknown DB call: ${String(k)}`);
      return t[k];
    },
  });
}

type Mode = 'walk' | 'flat' | 'up' | 'halt' | 'error' | '429' | 'hang';
/** Yahoo stand-in: 5 sessions of 1m bars up to `now` (the forming minute included, as Yahoo sends it). */
function fakeFeed(clock: { t: number }, modes: Record<string, Mode> = {}, dflt: Mode = 'walk') {
  const calls: { sym: string; at: number }[] = [];
  let gate: (() => void) | null = null;
  const feed: FlowFeed & { calls: typeof calls; release: () => void } = {
    calls,
    release: () => gate?.(),
    async fetch1m(sym: string) {
      calls.push({ sym, at: clock.t });
      const mode = modes[sym] ?? dflt;
      if (mode === '429') throw new FlowRateLimited(sym);
      if (mode === 'error') throw new Error('socket hang up');
      if (mode === 'hang') await new Promise<void>((r) => (gate = r));
      const days: string[] = [];
      let d = etDate(clock.t);
      if (rthOpenMs(d) > clock.t || ![1, 2, 3, 4, 5].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = prevSessionDay(d);
      while (days.length < 5) { days.unshift(d); d = prevSessionDay(d); }
      const bars: M1[] = days.flatMap((day, i) => {
        if (mode === 'flat') return walk1m(day, 100, 1, 390, 0).map((b) => ({ ...b, o: 100, h: 100, l: 100, c: 100 }));
        if (mode === 'up') return walk1m(day, 100, 1, 390, 0).map((b, k) => ({ ...b, o: 100 + k * 0.01, h: 100 + k * 0.01 + 0.006, l: 100 + k * 0.01 - 0.001, c: 100 + k * 0.01 + 0.005 }));
        return walk1m(day, 100, seedOf(sym) + i);
      });
      const cutHalt = mode === 'halt' ? ET(etDate(clock.t), 10, 30) : Infinity;
      return bars.filter((b) => b.t <= clock.t && !(b.t >= cutHalt && etDate(b.t) === etDate(clock.t)));
    },
  };
  return feed;
}

function make(at: number, modes: Record<string, Mode> = {}, dflt: Mode = 'walk') {
  const clock = { t: at };
  const db = readOnlyDb();
  const feed = fakeFeed(clock, modes, dflt);
  const sleeps: number[] = [];
  const svc = new FlowService(db, feed, { now: () => clock.t, sleep: async (ms) => { sleeps.push(ms); }, paceMs: 400 });
  const ov = async () => { await svc.overview(); await svc.settle(); return (await svc.overview()) as any; }; // the pass publishes for the next read
  const read = async () => (await svc.overview()) as any; // no wait
  return { clock, db, feed, sleeps, svc, ov, read };
}

const stockSyms = async (svc: FlowService) => (await svc.getUniverse()).symbols.filter((s) => s.kind === 'stock').map((s) => s.symbol);

afterEach(() => { delete process.env.LQUID_FLOW; });

describe('refresh rules', () => {
  it('nothing is fetched until the view asks; one pass per closed 5m bar; 50 symbols in series 0.4 s apart', async () => {
    const x = make(ET(D, 11, 7));
    expect(x.feed.calls).toHaveLength(0);
    const first = await x.read();
    expect(first).toMatchObject({ enabled: true, readOnly: true, refreshing: true, board: null });
    await x.svc.settle();
    expect(x.feed.calls).toHaveLength(50);
    expect(new Set(x.feed.calls.map((c) => c.sym)).size).toBe(50);
    expect(x.sleeps).toEqual(new Array(49).fill(400));
    x.clock.t = ET(D, 11, 9, 59);
    await x.ov();
    expect(x.feed.calls).toHaveLength(50); // same closed bar: served from the shared cache
    x.clock.t = ET(D, 11, 10, 31);
    const r = await x.ov();
    expect(x.feed.calls).toHaveLength(100);
    expect(r.board.asOf).toBe('11:10');
  });
  it('after the close: one freeze pass, then frozen', async () => {
    const x = make(ET(D, 16, 5));
    const r = await x.ov();
    expect(r.session).toMatchObject({ state: 'post', banner: 'After hours' });
    expect(r.board).toMatchObject({ date: D, asOf: '16:00' });
    for (const t of [ET(D, 16, 30), ET(D, 18, 0), ET(D, 19, 59)]) { x.clock.t = t; await x.ov(); }
    expect(x.feed.calls).toHaveLength(50);
  });
  it('the database is only read (frozen list once, prior closes once per session)', async () => {
    const x = make(ET(D, 11, 7));
    await x.ov();
    x.clock.t = ET(D, 11, 15, 31);
    await x.ov();
    expect(x.db.calls).toEqual(['dailyWindow 2026-11-03..2026-12-18', 'sectors', `dailyWindow ${PD}..${PD}`]);
  });
  it('LQUID_FLOW=off: no fetches, the overview says it is off', async () => {
    process.env.LQUID_FLOW = 'off';
    const x = make(ET(D, 11, 7));
    expect(await x.ov()).toEqual({ enabled: false, readOnly: true });
    expect(await x.svc.stock('AAPL')).toBeUndefined();
    expect(x.feed.calls).toHaveLength(0);
  });
});

describe('UI states at the API', () => {
  it('pre-market: the last completed session, with the banner', async () => {
    const r = await make(ET(D, 8, 0)).ov();
    expect(r.session).toMatchObject({ state: 'pre', banner: `Pre-market · showing ${PD}`, showDate: PD });
    expect(r.board.date).toBe(PD);
    expect(r.stale).toBe(false);
  });
  it('waiting for the first 5m close', async () => {
    const r = await make(ET(D, 9, 32)).ov();
    expect(r.session).toMatchObject({ state: 'waiting', banner: 'Waiting for first 5m close' });
  });
  it('live RTH: today to the last closed 5m bar, no banner, exact breadth of 50', async () => {
    const r = await make(ET(D, 11, 7)).ov();
    expect(r.session).toMatchObject({ state: 'live', banner: null });
    expect(r.board).toMatchObject({ date: D, asOf: '11:05', readOnly: true });
    expect(r.board.universe.size).toBe(50);
    for (const k of ['sinceOpen', 'sincePrior'] as const) {
      const b = r.board.breadth[k];
      expect(b.up + b.flat + b.down + b.noData).toBe(50);
      expect(b.of).toBe(50);
    }
    expect(r.board.sectors).toHaveLength(11);
    expect(r.board.indexes.map((x: any) => x.symbol)).toEqual(['SPY', 'QQQ']);
    for (const c of [...r.board.bullish, ...r.board.bearish]) expect(c.kind).toBe('stock');
    const bulls = new Set(r.board.bullish.map((c: any) => c.symbol));
    expect(r.board.bearish.some((c: any) => bulls.has(c.symbol))).toBe(false); // guard 6
    for (const c of r.board.bullish) expect(c.bull.total).toBeGreaterThan(c.bear.total);
  });
  it('market closed (weekend): the last session, with the date', async () => {
    const r = await make(ET('2026-12-19', 12, 0)).ov();
    expect(r.session).toMatchObject({ state: 'closed', banner: 'US market closed · showing 2026-12-18' });
    expect(r.board.date).toBe('2026-12-18');
  });
  it('stale feed: a 429 keeps the last good board, marks it Stale with its time, backs off, then recovers', async () => {
    const x = make(ET(D, 11, 7));
    await x.ov();
    const syms = await stockSyms(x.svc);
    const modes: Record<string, any> = {};
    (x.feed as any).fetch1m = ((orig) => async (s: string) => { if (modes[s]) throw new FlowRateLimited(s); return orig(s); })(x.feed.fetch1m.bind(x.feed));
    modes[syms[3]] = '429';
    x.clock.t = ET(D, 11, 12);
    const r = await x.ov();
    expect(r.board.asOf).toBe('11:05'); // nothing partial published
    expect(r).toMatchObject({ stale: true, staleText: 'Stale · as of 11:05 ET' });
    expect(r.lastError).toContain('429');
    const n = x.feed.calls.length;
    x.clock.t = ET(D, 11, 13);
    await x.ov();
    expect(x.feed.calls.length).toBe(n); // backing off: no fetch
    delete modes[syms[3]];
    x.clock.t = ET(D, 11, 15, 31);
    const ok = await x.ov();
    expect(ok).toMatchObject({ stale: false, staleText: null, lastError: null });
    expect(ok.board.asOf).toBe('11:15');
  });
  it('stale when more than 2 5m intervals behind, even while a pass is still running', async () => {
    const x = make(ET(D, 11, 7));
    await x.ov();
    const syms = await stockSyms(x.svc);
    (x.feed as any).fetch1m = ((orig) => async (s: string) => { if (s === syms[0]) await new Promise((r) => setTimeout(r, 30)); return orig(s); })(x.feed.fetch1m.bind(x.feed));
    x.clock.t = ET(D, 11, 22);
    const r = await x.read(); // the pass is in flight; the board is 3 intervals old
    expect(r).toMatchObject({ refreshing: true, stale: true, staleText: 'Stale · as of 11:05 ET' });
    await x.svc.settle();
  });
  it('halted symbol: shown Halted with its last trade, never a synthetic flat line, never on the cards', async () => {
    const x = make(ET(D, 11, 7));
    const syms = await stockSyms(x.svc);
    const h = syms[0];
    const y = make(ET(D, 11, 7), { [h]: 'halt' });
    const r = await y.ov();
    const row = r.board.rows.find((z: any) => z.symbol === h);
    expect(row).toMatchObject({ status: 'halted', statusText: 'Halted · last trade 10:29 ET', side: null });
    expect(row.mini.bars).toHaveLength(12); // 09:30-10:25 only: nothing drawn after the halt
    expect([...r.board.bullish, ...r.board.bearish].some((c: any) => c.symbol === h)).toBe(false);
    void x;
  });
  it('fewer than 3 cards: only stocks that strictly lean one way are listed', async () => {
    const x = make(ET(D, 11, 7), {}, 'flat');
    const syms = await stockSyms(x.svc);
    const y = make(ET(D, 11, 7), { [syms[5]]: 'up' }, 'flat');
    const r = await y.ov();
    expect(r.board.bullish.map((c: any) => c.symbol)).toEqual([syms[5]]);
    expect(r.board.bearish).toEqual([]);
  });
  it('a feed error on one symbol: "No data · feed error" for it, the board still publishes', async () => {
    const x = make(ET(D, 11, 7));
    const syms = await stockSyms(x.svc);
    const r = await make(ET(D, 11, 7), { [syms[1]]: 'error' }).ov();
    expect(r.board.rows.find((z: any) => z.symbol === syms[1])).toMatchObject({ status: 'nodata', statusText: 'No data · feed error' });
    expect(r.board.breadth.sinceOpen.noData).toBe(1);
  });
});

describe('stock detail', () => {
  it('untracked symbols are 404 (undefined); a tracked one returns bars, VWAP, profile, every OB with its confirm time, the breakdown', async () => {
    const x = make(ET(D, 15, 0));
    await x.ov();
    expect(await x.svc.stock('ZZZZ')).toBeUndefined();
    const sym = (await stockSyms(x.svc))[0];
    const r: any = await x.svc.stock(sym);
    const d = r.detail;
    expect(d).toMatchObject({ symbol: sym, readOnly: true });
    expect(d.bars.filter((b: any) => b.prior)).toHaveLength(78);
    expect(d.bars.filter((b: any) => !b.prior)).toHaveLength(65); // at 15:00:00 the 14:55 bar is still settling: 09:30-14:50
    expect(d.profile).toMatchObject({ note: 'approx. from 1m bars' });
    expect(d.profile.rows).toHaveLength(28);
    for (const z of d.zones) expect(z.confirmed).toMatch(/^\d\d:\d\d ET$/);
    expect(Object.keys(d.scores)).toEqual(['bull', 'bear']);
    expect(d.checks.map((c: any) => c.key)).toEqual(['vwap', 'poc', 'pressure']);
    if (d.invalidation) expect(d.invalidation.text).toMatch(/^Broken if a 5m candle closes (below|above) \d+\.\d\d$/);
    void M1_MS;
  });
});
