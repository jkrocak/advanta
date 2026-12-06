import { describe, expect, it } from 'vitest';
import { ASSETS, cleanHolding, holdingRow, totals } from './crypto.core';
import { CryptoService, PRICE_TTL_MS } from './crypto.service';
import { SEED_HOLDING } from './crypto.seed';

const h = (o: any = {}) => ({ _id: 'a1', asset: 'BTC', qty: 0.1, buyPrice: 49250, buyDate: '2026-12-04', exchange: 'Gemini', notes: '', source: 'manual', ...o });

describe('crypto P/L math', () => {
  it('cost, value, P/L in $ and %', () => {
    const r = holdingRow(h(), { price: 47000, at: 'x', src: 'test' });
    expect(r.cost).toBeCloseTo(4925, 6);
    expect(r.value).toBeCloseTo(4700, 6);
    expect(r.pnl).toBeCloseTo(-225, 6);
    expect(r.pnlPct).toBeCloseTo(-225 / 4925, 8);
    const up = holdingRow(h({ qty: 2, buyPrice: 100 }), { price: 150, at: 'x', src: 't' });
    expect([up.pnl, up.pnlPct]).toEqual([100, 0.5]);
  });
  it('no price gives nulls, never a guess; zero cost has no %', () => {
    const r = holdingRow(h(), null);
    expect([r.price, r.value, r.pnl, r.pnlPct]).toEqual([null, null, null, null]);
    expect(r.priceWhy).toBeTruthy();
    expect(holdingRow(h({ buyPrice: 0 }), { price: 5, at: 'x', src: 't' }).pnlPct).toBeNull();
  });
  it('totals only count priced rows', () => {
    const rows = [holdingRow(h(), { price: 50000, at: 'x', src: 't' }), holdingRow(h({ asset: 'ETH', qty: 1, buyPrice: 2000 }), null)];
    const t = totals(rows);
    expect(t).toMatchObject({ holdings: 2, priced: 1, cost: 4925, value: 5000, pnl: 75, unpricedCost: 2000 });
  });
  it('the seed is stored as Jeremy gave it', () => {
    expect(SEED_HOLDING).toEqual({ asset: 'BTC', qty: 0.1, buyPrice: 49250, buyDate: '2026-12-04', exchange: 'Gemini', notes: 'date approximate (Fri or Sat)', source: 'manual' });
    expect(SEED_HOLDING.qty * SEED_HOLDING.buyPrice).toBeCloseTo(4925, 6);
  });
});

describe('holding validation', () => {
  it('accepts a good body and cleans it', () => {
    const c: any = cleanHolding({ asset: ' btc ', qty: '0.5', buyPrice: '40000', buyDate: '2026-01-31', exchange: ' Gemini ', notes: 'x' });
    expect(c.ok).toBe(true);
    expect(c.v).toEqual({ asset: 'BTC', qty: 0.5, buyPrice: 40000, buyDate: '2026-01-31', exchange: 'Gemini', notes: 'x' });
  });
  it('rejects bad assets (stocks included), qty, price and dates', () => {
    for (const b of [{ asset: 'NVDA' }, { asset: 'BTC', qty: 0 }, { asset: 'BTC', qty: 1, buyPrice: -1 }, { asset: 'BTC', qty: 1, buyPrice: 1, buyDate: '2026-02-30' }, { asset: 'BTC', qty: 1, buyPrice: 1, buyDate: 'x' }]) {
      expect(cleanHolding(b).ok, JSON.stringify(b)).toBe(false);
    }
  });
  it('PATCH validates only the given fields', () => {
    expect((cleanHolding({ qty: 3 }, true) as any).v).toEqual({ qty: 3 });
    expect(cleanHolding({ qty: -3 }, true).ok).toBe(false);
  });
});

/** in-memory model: just enough of the mongoose calls the service makes, tracking what it touches */
function fakeModels() {
  const touched = new Set<string>();
  const rows: any[] = [];
  let n = 0;
  const holdings: any = {
    find: (q: any) => ({ sort: () => ({ lean: async () => rows.filter((r) => r.userId === q.userId).map((r) => ({ ...r })) }) }),
    create: async (d: any) => { const r = { ...d, _id: (++n).toString(16).padStart(24, '0') }; rows.push(r); return { ...r, toObject: () => ({ ...r }), _id: r._id, asset: r.asset }; },
    findOneAndUpdate: async (q: any, u: any) => { const r = rows.find((x) => x._id === q._id && x.userId === q.userId); if (!r) return null; Object.assign(r, u.$set); return { ...r }; },
    deleteOne: async (q: any) => { const i = rows.findIndex((x) => x._id === q._id && x.userId === q.userId); if (i >= 0) rows.splice(i, 1); return { deletedCount: i >= 0 ? 1 : 0 }; },
  };
  const journal: any = { findOne: (q: any) => ({ sort: () => ({ lean: async () => (JSON.stringify(q).includes('fng') ? { date: '2026-12-05', fng: { v: 9, label: 'Extreme Fear' } } : { date: '2026-12-05', m: { BTC: { v: 43027 }, ETH: { v: 1328 } } }) }) }) };
  const wrap = (name: string, m: any) => new Proxy(m, { get: (t, k: string) => { touched.add(name); return t[k]; } });
  return { holdings: wrap('lq_crypto_holdings', holdings), journal: wrap('lq_market_journal', journal), touched, rows };
}

describe('crypto endpoints (service layer)', () => {
  const mk = () => {
    const f = fakeModels();
    const s = new CryptoService(f.holdings, f.journal);
    let calls = 0;
    s.getJson = async (url: string) => {
      calls++;
      if (url.includes('yahoo')) return { chart: { result: [{ meta: { regularMarketPrice: url.includes('ETH') ? 1400 : 47000, regularMarketTime: 1796540000 } }] } };
      throw new Error('unexpected ' + url);
    };
    return { f, s, calls: () => calls, set: (fn: any) => (s.getJson = fn) };
  };
  it('add, list with live value and P/L, edit, delete; scoped to the user', async () => {
    const { s } = mk();
    const a: any = await s.add('u1', { asset: 'BTC', qty: 0.1, buyPrice: 49250, buyDate: '2026-12-04', exchange: 'Gemini' });
    expect(a).toMatchObject({ asset: 'BTC', price: 47000, source: 'manual' });
    expect(a.pnl).toBeCloseTo(-225, 6);
    const o: any = await s.overview('u1');
    expect(o.rows).toHaveLength(1);
    expect(o.totals).toMatchObject({ cost: 4925, priced: 1 });
    expect(o.fng).toMatchObject({ v: 9 });
    expect((await s.overview('u2') as any).rows).toHaveLength(0); // another user sees nothing
    const e: any = await s.update('u1', a.id, { qty: 0.2 });
    expect(e.qty).toBe(0.2);
    await expect(s.update('u2', a.id, { qty: 1 })).rejects.toThrow(); // not theirs
    await expect(s.remove('u2', a.id)).rejects.toThrow();
    expect(await s.remove('u1', a.id)).toEqual({ deleted: true });
    await expect(s.add('u1', { asset: 'NVDA', qty: 1, buyPrice: 1, buyDate: '2026-12-04' })).rejects.toThrow(/asset/);
  });
  it('caches prices for 60 s, then falls back to the last cached price when sources fail', async () => {
    const { s, calls, set } = mk();
    let t = 1_000_000;
    s.now = () => t;
    await s.quote('BTC'); await s.quote('BTC');
    expect(calls()).toBe(1);
    t += PRICE_TTL_MS + 1;
    set(async () => { throw new Error('down'); });
    const q: any = await s.quote('BTC');
    expect(q).toMatchObject({ price: 47000, stale: true });
  });
  it('with no cache and sources down, BTC falls back to the journal close; an asset without one has no price', async () => {
    const { s, set } = mk();
    set(async () => { throw new Error('down'); });
    expect(await s.quote('BTC')).toMatchObject({ price: 43027, stale: true });
    expect(await s.quote('SOL')).toBeNull();
  });
  it('only ever touches its own collection and the journal (read)', async () => {
    const { s, f } = mk();
    await s.add('u1', { asset: 'ETH', qty: 1, buyPrice: 1000, buyDate: '2026-12-04' });
    await s.overview('u1');
    expect([...f.touched].sort()).toEqual(['lq_crypto_holdings', 'lq_market_journal']);
  });
  it('supports a small fixed asset list', () => expect(Object.keys(ASSETS)).toContain('BTC'));
});
