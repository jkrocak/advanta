import { describe, it, expect } from 'vitest';
import { SessionService } from './session.service';
import { ctParts, SBar, SESSION_PARAMS, windows } from './core/session';

/* minimal in-memory mongoose stand-in */
let seq = 0;
const get = (d: any, k: string) => k.split('.').reduce((a, p) => a?.[p], d);
const ok = (x: any, v: any): boolean => (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) ? Object.entries(v).every(([op, w]: [string, any]) => (op === '$in' ? w.includes(x) : op === '$ne' ? x !== w : op === '$gt' ? x > w : false)) : x === v);
const matches = (d: any, q: any = {}) => Object.entries(q).every(([k, v]) => ok(get(d, k), v));
function model(init: any[] = []) {
  const docs: any[] = [];
  const wrap = (d: any) => { const o = { _id: `id${++seq}`, ...d }; Object.defineProperty(o, 'save', { value: async () => o, enumerable: false }); Object.defineProperty(o, 'markModified', { value: () => undefined, enumerable: false }); docs.push(o); return o; };
  init.forEach(wrap);
  const chain = (arr: any[], single: boolean): any => {
    const c: any = { sort: () => c, limit: () => c, lean: async () => structuredClone(single ? arr[0] ?? null : arr), then: (res: any, rej: any) => Promise.resolve(single ? arr[0] ?? null : arr).then(res, rej) };
    return c;
  };
  return {
    docs,
    find: (q: any) => chain(docs.filter((d) => matches(d, q)), false),
    findOne: (q: any) => chain(docs.filter((d) => matches(d, q)).slice(0, 1), true),
    countDocuments: async (q: any) => docs.filter((d) => matches(d, q)).length,
    create: async (d: any) => wrap(d),
    updateOne: async (q: any, u: any, o: any = {}) => {
      let d = docs.find((x) => matches(x, q));
      if (!d && o.upsert) d = wrap({ ...q });
      if (d) Object.assign(d, u.$set ?? {});
    },
  };
}

const DATE = '2026-12-09';
const W = windows(DATE);
const Q = SESSION_PARAMS.barMs;
const flat = (p: number): [number, number, number, number] => [p, p + 0.5, p - 0.5, p];
/** one instrument's 15-minute bars, from 18:00 CT the evening before until `until` (exclusive) */
function bars(px: (t: number) => [number, number, number, number], until: number): SBar[] {
  const out: SBar[] = [];
  for (let t = W.asiaFrom; t < until; t += Q) { const [o, h, l, c] = px(t); out.push({ t, o, h, l, c }); }
  return out;
}
// ES-like: Asia 6990–7010; London sweeps the low to 6985 and comes back; NY closes back above 6990 on the 08:45 bar then rises to the target
const esPx = (rally: boolean) => (t: number): [number, number, number, number] => {
  if (t < W.asiaTo) return t === W.asiaFrom + 4 * Q ? [7009.5, 7010, 7009, 7009.5] : t === W.asiaFrom + 8 * Q ? [6991, 6991.5, 6990, 6991] : flat(7000);
  if (t < W.lonTo) return t === W.lonFrom + 6 * Q ? [6986, 6987, 6985, 6986] : flat(6988);
  if (t < W.nyFrom + Q) return flat(6988);
  if (t === W.nyFrom + Q) return [6988, 6994, 6988, 6993];
  if (t < W.nyFrom + 5 * Q) return flat(6992);
  return rally ? [7005, 7012, 7004, 7010] : flat(6992);
};
const NQ_none = (t: number): [number, number, number, number] => flat(26000); // no sweep: nothing to do

function rig(pf: any = {}, positions: any[] = []) {
  const m = { days: model(), accounts: model([{ name: 'portfolio', cash: 10000, hwm: 10000, startingEquity: 10000, ...pf }]), positions: model(positions), orders: model(), ledger: model() };
  const svc = new SessionService(m.days as any, m.accounts as any, m.positions as any, m.orders as any, m.ledger as any);
  return { svc, ...m };
}
const at = (hm: string) => { const [h, mi] = hm.split(':').map(Number); return W.nyFrom + ((h * 60 + mi) - (8 * 60 + 30)) * 60e3; };

describe('SessionService (paper, in-memory db)', () => {
  it('opens a long once when the rule fires, sizes it by the portfolio caps, and does not re-enter', async () => {
    const r = rig();
    const now = at('09:07');
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(false) : NQ_none, now + 2 * Q);
    const a = await r.svc.pass(now);
    expect(a.opened.length).toBe(1);
    const pos = r.positions.docs[0];
    expect(pos).toMatchObject({ symbol: 'ES=F', strategyId: 'session_model', strategyVersion: '1.0.0', status: 'open', account: 'portfolio' });
    const cost = pos.shares * pos.entry;
    expect(cost).toBeLessThanOrEqual(500.0001); // 5% of $10,000 per trade
    expect(cost).toBeGreaterThan(490);
    expect(pos.state).toMatchObject({ stop: 6985, target: 7010, managed: true });
    expect(r.accounts.docs[0].cash).toBeCloseTo(10000 - cost, 4);
    expect(r.ledger.docs.filter((l) => l.kind === 'buy' && l.sleeve === 'session_model').length).toBe(1);
    const day = r.days.docs.find((d) => d.symbol === 'ES=F');
    expect(day).toMatchObject({ status: 'signal', side: 'long', traded: true, decided: true });
    expect(r.days.docs.find((d) => d.symbol === 'NQ=F')).toMatchObject({ status: 'no-sweep' });
    // next tick: no duplicate
    const b = await r.svc.pass(now + 5 * 60e3);
    expect(b.opened).toEqual([]);
    expect(r.positions.docs.length).toBe(1);
  });
  it('closes at the target, books pnl and R, and returns the cash', async () => {
    const r = rig();
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(true) : NQ_none, W.flat);
    await r.svc.pass(at('09:07'));
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(true) : NQ_none, at('11:30'));
    const c = await r.svc.pass(at('11:30'));
    expect(c.closed.length).toBe(1);
    const pos = r.positions.docs[0];
    expect(pos.status).toBe('closed');
    expect(pos.exitReason).toBe('target');
    expect(pos.pnl).toBeGreaterThan(0);
    expect(pos.r).toBeGreaterThan(0);
    expect(r.accounts.docs[0].cash).toBeCloseTo(10000 + pos.pnl, 4);
    expect(r.ledger.docs.filter((l) => l.kind === 'sell').length).toBe(1);
  });
  it('flat at 15:00 CT when neither level is hit', async () => {
    const r = rig();
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(false) : NQ_none, at('09:07') + 2 * Q);
    await r.svc.pass(at('09:07'));
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(false) : NQ_none, W.flat);
    await r.svc.pass(W.flat + 60e3);
    const pos = r.positions.docs[0];
    expect(pos).toMatchObject({ status: 'closed', exitReason: 'flat 15:00 CT' });
    expect(pos.mark).toBeCloseTo(6992 * 0.9995, 6);
  });
  it('a signal found late (service down) is recorded as missed, never filled at a stale open', async () => {
    const r = rig();
    const now = at('10:30');
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(false) : NQ_none, now);
    const a = await r.svc.pass(now);
    expect(a.opened).toEqual([]);
    expect(r.positions.docs.length).toBe(0);
    expect(r.days.docs.find((d) => d.symbol === 'ES=F')).toMatchObject({ status: 'signal', traded: false, decided: true });
    expect(r.days.docs.find((d) => d.symbol === 'ES=F').tradeNote).toMatch(/missed/);
  });
  it('respects the 20% strategy cap and a paused portfolio', async () => {
    const full = [1, 2, 3, 4].map((k) => ({ account: 'portfolio', symbol: 'Z' + k, strategyId: 'session_model', status: 'open', entry: 100, shares: 5, mark: 100, lastClose: 100, state: { stop: 99 } }));
    const r = rig({ cash: 8000 }, full);
    const now = at('09:07');
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(false) : NQ_none, now + 2 * Q);
    await r.svc.pass(now);
    expect(r.positions.docs.length).toBe(4);
    expect(r.days.docs.find((d) => d.symbol === 'ES=F').tradeNote).toMatch(/sleeve full/);
    const p = rig({ paused: true, pauseReason: 'drawdown' });
    p.svc.fetchBars = async (s) => bars(s === 'ES=F' ? esPx(false) : NQ_none, now + 2 * Q);
    await p.svc.pass(now);
    expect(p.positions.docs.length).toBe(0);
    expect(p.days.docs.find((d) => d.symbol === 'ES=F').tradeNote).toMatch(/paused/);
  });
  it('the mirror short is recorded as observed and never traded; nothing runs outside 08:30–15:10 CT on a weekday', async () => {
    const r = rig();
    const short = (t: number): [number, number, number, number] => {
      if (t < W.asiaTo) return t === W.asiaFrom + 4 * Q ? [7009.5, 7010, 7009, 7009.5] : t === W.asiaFrom + 8 * Q ? [6991, 6991.5, 6990, 6991] : flat(7000);
      if (t < W.lonTo) return t === W.lonFrom + 6 * Q ? [7014, 7015, 7013, 7014] : flat(7012);
      if (t < W.nyFrom + Q) return flat(7012);
      return t === W.nyFrom + Q ? [7012, 7012, 7006, 7007] : flat(7008);
    };
    const now = at('09:07');
    r.svc.fetchBars = async (s) => bars(s === 'ES=F' ? short : NQ_none, now + 2 * Q);
    const a = await r.svc.pass(now);
    expect(a.opened).toEqual([]);
    expect(r.positions.docs.length).toBe(0);
    expect(r.days.docs.find((d) => d.symbol === 'ES=F')).toMatchObject({ status: 'signal', side: 'short', traded: false });
    let calls = 0;
    r.svc.fetchBars = async () => { calls++; return []; };
    expect((await r.svc.pass(W.nyFrom - 3600e3)).status).toBe('idle'); // 07:30 CT
    expect((await r.svc.pass(Date.UTC(2026, 11, 12, 16, 0))).status).toBe('idle'); // a Saturday
    expect(calls).toBe(0);
    expect(ctParts(Date.UTC(2026, 11, 12, 16, 0)).weekday).toBe('Sat');
  });
});
