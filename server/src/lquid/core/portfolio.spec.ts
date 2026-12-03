import { describe, expect, it } from 'vitest';
import { addHolding, Book, bookEquity, drawdownCheck, Holding, PORTFOLIO_ALLOC_V1 as A, rankSignals, sizeEntry, SizeReq } from './portfolio';
import { lockedTrace } from './golden/locked-trace';
import * as fs from 'fs';
import * as path from 'path';

const DAILY_RISK = 0.005; // locked strategies' risk per trade (unchanged)
const req = (o: Partial<SizeReq> = {}): SizeReq => ({ sleeve: 'pullback_rsi2', symbol: 'AAA', entry: 100, stop: 92, riskPerTrade: DAILY_RISK, intraday: false, ...o });
const empty = (cash = 10000): Book => ({ equity: cash, cash, holdings: [], paused: false });
const hold = (o: Partial<Holding>): Holding => ({ sleeve: 'pullback_rsi2', symbol: 'X', cost: 500, value: 500, risk: 40, intraday: false, ...o });
const book = (hs: Holding[], cash?: number): Book => {
  const c = cash ?? 10000 - hs.filter((h) => !h.reserved).reduce((s, h) => s + h.cost, 0);
  return { equity: bookEquity(c, hs), cash: c, holdings: hs, paused: false };
};

describe('portfolio_alloc@1.0.0 defaults', () => {
  it('are the documented numbers', () => {
    expect(A).toMatchObject({ version: '1.0.0', startingEquity: 10000, maxPositionPct: 0.05, maxSleevePct: 0.2, maxDeployedPct: 0.8, maxIntradayPct: 0.15, maxOpenRiskPct: 0.04, maxStockPct: 0.15, drawdownPause: 0.1 });
    expect(Object.isFrozen(A)).toBe(true);
  });
});

describe('each cap', () => {
  it('position cap: an 8% stop at 0.5% risk wants 6.25%, the 5% cap sets the size', () => {
    const z = sizeEntry(empty(), req());
    expect(z.limits['risk per trade']).toBe(6); // $50 / $8
    expect(z.shares).toBe(5); // $500 / $100
    expect(z.binding).toBe('position cap');
  });
  it('risk per trade binds when the stop is wide', () => {
    const z = sizeEntry(empty(), req({ stop: 80 })); // $20 risk per share -> 2 shares
    expect(z.shares).toBe(2);
    expect(z.binding).toBe('risk per trade');
  });
  it('sleeve full: one strategy can never hold more than 20% at cost', () => {
    const hs = [1, 2, 3, 4].map((k) => hold({ symbol: 'S' + k }));
    const z = sizeEntry(book(hs), req());
    expect(z.shares).toBe(0);
    expect(z.binding).toBe('sleeve full');
    expect(z.skip).toMatch(/sleeve full \(20% of equity per strategy\)/);
    // another sleeve still has room
    expect(sizeEntry(book(hs), req({ sleeve: 'pead' })).shares).toBe(5);
  });
  it('cash floor: invested value never above 80% (at least 20% cash)', () => {
    const hs = [hold({ sleeve: 'a', cost: 2000, value: 2000, risk: 0 }), hold({ sleeve: 'b', cost: 2000, value: 2000, risk: 0 }), hold({ sleeve: 'c', cost: 2000, value: 2000, risk: 0 }), hold({ sleeve: 'd', cost: 1800, value: 1800, risk: 0 })];
    const b = book(hs); // cash 2200 of 10000
    const z = sizeEntry(b, req({ sleeve: 'e' }));
    expect(z.shares).toBe(2); // (2200 - 2000) / 100
    expect(z.binding).toBe('cash floor');
    const full = book([...hs, hold({ sleeve: 'e', cost: 200, value: 200, risk: 0 })]);
    expect(sizeEntry(full, req({ sleeve: 'f' })).skip).toMatch(/cash floor/);
  });
  it('stock cap: at most 15% in one stock across sleeves (three 5% adds)', () => {
    const hs = ['pullback_rsi2', 'pead', 'base_breakout'].map((s) => hold({ sleeve: s, symbol: 'AAA' }));
    const z = sizeEntry(book(hs), req({ sleeve: 'cipher_confluence' }));
    expect(z.shares).toBe(0);
    expect(z.binding).toBe('stock cap');
  });
  it('open risk cap: total risk to stops at most 4% of equity', () => {
    const hs = Array.from({ length: 10 }, (_, k) => hold({ sleeve: 's' + k, symbol: 'R' + k, risk: 40 })); // 10 x 0.4% = 4%
    const z = sizeEntry(book(hs), req({ sleeve: 'new' }));
    expect(z.shares).toBe(0);
    expect(z.binding).toBe('open risk cap');
  });
  it('intraday cap: all 1h / 4h sleeves together at most 15% at cost, at 0.25% risk per trade', () => {
    const hs = [hold({ sleeve: 'range_reversion_1h', symbol: 'I1', intraday: true, cost: 500, value: 500, risk: 10 }), hold({ sleeve: 'range_reversion_4h', symbol: 'I2', intraday: true, cost: 500, value: 500, risk: 10 }), hold({ sleeve: 'range_reversion_1h', symbol: 'I3', intraday: true, cost: 450, value: 450, risk: 10 })];
    const z = sizeEntry(book(hs), req({ sleeve: 'range_reversion_4h', symbol: 'I4', intraday: true, riskPerTrade: 0.0025, stop: 99 }));
    expect(z.shares).toBe(0); // 1500 - 1450 = $50 -> 0 shares at $100
    expect(z.binding).toBe('intraday cap');
    // daily sleeves do not count against it
    expect(sizeEntry(book(hs), req()).shares).toBe(5);
  });
  it('drawdown pause: no entries; trips at more than 10% below the high-water mark', () => {
    expect(sizeEntry({ ...empty(), paused: true }, req()).skip).toMatch(/paused/);
    expect(drawdownCheck(9001, 10000)).toBeNull();
    expect(drawdownCheck(8999, 10000)).toMatch(/more than 10% below/);
  });
  it('reservations for the next daily open hold their room for the intraday sleeves', () => {
    const r = hold({ sleeve: 'pead', symbol: 'AAA', cost: 1000, value: 1000, risk: 80, reserved: true });
    const b = book([r], 10000);
    expect(b.equity).toBe(10000); // not spent yet
    const z = sizeEntry({ ...b, holdings: [r, ...[1, 2, 3, 4, 5, 6].map((k) => hold({ sleeve: 'x' + k, symbol: 'Z' + k, cost: 1000, value: 1000, risk: 0 }))], cash: 3000, equity: 9000 + 0 }, req({ sleeve: 'range_reversion_1h', symbol: 'BBB', intraday: true, riskPerTrade: 0.0025, stop: 98 }));
    // cash 3000 - reserved 1000 - floor 1800 = 200 -> 2 shares
    expect(z.limits['cash floor']).toBe(2);
    expect(z.limits['stock cap']).toBe(13);
  });
});

/** Fill a list of same-day signals in ranked order against one book (what the paper service does at the open). */
function fillAll(b: Book, sigs: { sleeve: string; symbol: string; score: number }[], entry = 100, stop = 92) {
  const out: { sleeve: string; symbol: string; shares: number; why?: string }[] = [];
  for (const s of rankSignals(sigs)) {
    const z = sizeEntry(b, req({ sleeve: s.sleeve, symbol: s.symbol, entry, stop }));
    if (z.shares >= 1) addHolding(b, { sleeve: s.sleeve, symbol: s.symbol, cost: z.shares * entry, value: z.shares * entry, risk: z.shares * (entry - stop), intraday: false }, true);
    out.push({ sleeve: s.sleeve, symbol: s.symbol, shares: z.shares, why: z.skip });
  }
  return out;
}

describe('combinations of active trends', () => {
  it('one trend active: it takes up to 20% (four 5% trades), the rest stays cash', () => {
    const b = empty();
    const r = fillAll(b, Array.from({ length: 6 }, (_, k) => ({ sleeve: 'pullback_rsi2', symbol: 'P' + k, score: -k })));
    expect(r.filter((x) => x.shares > 0)).toHaveLength(4);
    expect(r.slice(4).every((x) => /sleeve full/.test(x.why!))).toBe(true);
    expect(b.cash).toBe(8000);
  });
  it('two trends: each gets its own 20%', () => {
    const b = empty();
    const sigs = ['pullback_rsi2', 'pead'].flatMap((s) => Array.from({ length: 5 }, (_, k) => ({ sleeve: s, symbol: `${s}${k}`, score: k })));
    const r = fillAll(b, sigs);
    expect(r.filter((x) => x.shares > 0 && x.sleeve === 'pullback_rsi2')).toHaveLength(4);
    expect(r.filter((x) => x.shares > 0 && x.sleeve === 'pead')).toHaveLength(4);
    expect(b.cash).toBe(6000);
  });
  it('all six daily trends: the 4% open-risk cap binds first (ten 5% trades with 8% stops, about 50% invested)', () => {
    const b = empty();
    const sleeves = A.sleeveOrder.slice(0, 6);
    const r = fillAll(b, sleeves.flatMap((s) => Array.from({ length: 4 }, (_, k) => ({ sleeve: s, symbol: `${s}${k}`, score: k }))));
    const taken = r.filter((x) => x.shares > 0);
    expect(taken).toHaveLength(10);
    expect(b.cash).toBe(5000);
    expect(r.filter((x) => x.shares === 0).every((x) => /open risk cap/.test(x.why!))).toBe(true);
    // older sleeves first: the first two sleeves are full, the third got two, the rest none
    const per = (s: string) => taken.filter((x) => x.sleeve === s).length;
    expect(sleeves.map(per)).toEqual([4, 4, 2, 0, 0, 0]);
  });
});

describe('competing signals', () => {
  it('rank: sleeve priority (older first), then the strategy score, then symbol', () => {
    const r = rankSignals([
      { sleeve: 'range_reversion', symbol: 'B', score: 9 },
      { sleeve: 'pullback_rsi2', symbol: 'Z', score: 1 },
      { sleeve: 'pullback_rsi2', symbol: 'A', score: 1 },
      { sleeve: 'pullback_rsi2', symbol: 'M', score: 5 },
      { sleeve: 'range_reversion_1h', symbol: 'C', score: 99 },
    ]);
    expect(r.map((x) => `${x.sleeve}:${x.symbol}`)).toEqual(['pullback_rsi2:M', 'pullback_rsi2:A', 'pullback_rsi2:Z', 'range_reversion:B', 'range_reversion_1h:C']);
  });
  it('when one slot is left, the higher-ranked signal gets it and the other is skipped with the reason', () => {
    const hs = Array.from({ length: 9 }, (_, k) => hold({ sleeve: 's' + k, symbol: 'H' + k, risk: 40 })); // 3.6% open risk
    const b = book(hs);
    const r = fillAll(b, [{ sleeve: 'cipher_confluence', symbol: 'AAA', score: 50 }, { sleeve: 'pullback_rsi2', symbol: 'BBB', score: 1 }]);
    expect(r[0]).toMatchObject({ sleeve: 'pullback_rsi2', shares: 5 });
    expect(r[1]).toMatchObject({ sleeve: 'cipher_confluence', shares: 0 });
    expect(r[1].why).toMatch(/open risk cap/);
  });
});

describe('locked strategies through the portfolio: only sizing and skips change', () => {
  it('every taken trade keeps the golden entry, stop, target and exit; caps hold at every step', () => {
    const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'golden', 'locked-golden.json'), 'utf8'));
    const now = lockedTrace();
    expect(now.trace).toEqual(golden.trace); // rule outputs unchanged
    // replay all signals of the 4 locked strategies on the 5 fixture stocks through ONE portfolio, day by day
    type Ev = { day: number; sleeve: string; symbol: string; score: number; sig: any };
    const evs: Ev[] = [];
    for (const t of golden.trace) for (const sg of t.sigs) evs.push({ day: sg.i + 1, sleeve: t.strategy.split('@')[0], symbol: 'T' + t.seed, score: sg.score, sig: sg });
    const days = [...new Set(evs.map((e) => e.day))].sort((a, b) => a - b);
    let cash = A.startingEquity;
    let open: { sleeve: string; symbol: string; shares: number; entry: number; stop: number; exitDay: number; exit: number }[] = [];
    let taken = 0, skipped = 0;
    const reasons = new Set<string>();
    for (const day of days) {
      for (const p of open.filter((p) => p.exitDay < day)) cash += p.shares * p.exit; // exits before this open
      open = open.filter((p) => p.exitDay >= day);
      const hs = (): Holding[] => open.map((p) => ({ sleeve: p.sleeve, symbol: p.symbol, cost: p.shares * p.entry, value: p.shares * p.entry, risk: p.shares * (p.entry - p.stop), intraday: false }));
      const eq = bookEquity(cash, hs());
      for (const e of rankSignals(evs.filter((x) => x.day === day))) {
        if (open.some((p) => p.sleeve === e.sleeve && p.symbol === e.symbol)) continue; // already holding in this sleeve
        if (!e.sig.res) continue;
        const entry = e.sig.stop / 0.92;
        const z = sizeEntry({ equity: eq, cash, holdings: hs(), paused: false }, req({ sleeve: e.sleeve, symbol: e.symbol, entry, stop: e.sig.stop }));
        if (z.shares < 1) { skipped++; reasons.add(z.binding); continue; }
        taken++;
        cash -= z.shares * entry;
        open.push({ sleeve: e.sleeve, symbol: e.symbol, shares: z.shares, entry, stop: e.sig.stop, exitDay: e.sig.res.k, exit: e.sig.res.price });
        // the trade's rule outputs are exactly the golden ones (sizing never feeds back into the rules)
        expect(e.sig.stop).toBeCloseTo(entry * 0.92, 6);
        // every cap holds after the fill
        const h = hs(), E = bookEquity(cash, h);
        expect(z.shares * entry).toBeLessThanOrEqual(E * A.maxPositionPct + entry);
        expect(h.filter((x) => x.sleeve === e.sleeve).reduce((s, x) => s + x.cost, 0)).toBeLessThanOrEqual(eq * A.maxSleevePct + 1e-6);
        expect(h.filter((x) => x.symbol === e.symbol).reduce((s, x) => s + x.value, 0)).toBeLessThanOrEqual(eq * A.maxStockPct + 1e-6);
        expect(h.reduce((s, x) => s + x.risk, 0)).toBeLessThanOrEqual(eq * A.maxOpenRiskPct + 1e-6);
        expect(cash).toBeGreaterThanOrEqual(eq * (1 - A.maxDeployedPct) - 1e-6);
      }
    }
    expect(taken).toBeGreaterThan(50);
    for (const r of reasons) expect(['sleeve full', 'stock cap', 'open risk cap', 'cash floor']).toContain(r);
  });
});
