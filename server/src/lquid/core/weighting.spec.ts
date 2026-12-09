import { describe, expect, it } from 'vitest';
import { ClosedTrade, computeWeights, diffWeights, multiplierFor, ramp, strategyFamily, WEIGHTING_V1, WeightingConfig } from './weighting';
import { Book, sizeEntry } from './portfolio';
import { decideDailyFill } from './open-fill';
import { sizeSession } from './session-config';
import { dueSlot, fridayOnOrBefore } from '../weighting.service';

const T = (strategyId: string, r: number, sector = 'Technology', symbol = 'AAA', exitDate = '2026-12-10'): ClosedTrade => ({ strategyId, symbol, r, sector, exitDate });
const many = (n: number, f: (i: number) => ClosedTrade) => Array.from({ length: n }, (_, i) => f(i));

describe('strategy_weighting@1.0.0 core', () => {
  it('families fold versions together, timeframes stay separate', () => {
    expect(strategyFamily('cipher_confluence_v1_1')).toBe('cipher_confluence');
    expect(strategyFamily('wolfe_wave@1.0.0')).toBe('wolfe_wave');
    expect(strategyFamily('range_reversion_4h')).toBe('range_reversion_4h');
  });

  it('ramp: 0 below the minimum, linear, 1 at full strength', () => {
    const b = WEIGHTING_V1.strategy;
    expect(ramp(19, b)).toBe(0);
    expect(ramp(20, b)).toBe(0);
    expect(ramp(40, b)).toBeCloseTo(0.5);
    expect(ramp(60, b)).toBe(1);
    expect(ramp(500, b)).toBe(1);
  });

  it('too little data: every multiplier is exactly 1.0 (today: 5 closed trades)', () => {
    const today = [T('high52_momentum', 0.8), T('range_reversion', -1), T('range_reversion_4h', -1.01, 'Finance', 'COIN'), T('range_reversion_4h', 0.5), T('range_reversion_4h', -0.3)];
    const t = computeWeights(today);
    for (const s of Object.values(t.strategies)) expect(s.weight).toBe(1);
    for (const m of Object.values(t.sectors)) for (const c of Object.values(m)) expect(c.tilt).toBe(1);
    expect(multiplierFor(t, 'range_reversion_4h', 'Finance').mult).toBe(1);
    expect(multiplierFor(null, 'pead', 'Technology').mult).toBe(1);
    // 19 big winners are still not enough
    expect(computeWeights(many(19, () => T('pead', 3))).strategies.pead.weight).toBe(1);
  });

  it('a winning strategy gains weight gradually, clamped at 1.5x; a losing one shrinks, floored at 0.5x', () => {
    const w = (n: number, r: number) => computeWeights(many(n, () => T('pead', r))).strategies.pead.weight;
    expect(w(40, 0.5)).toBeCloseTo(1.25); // half strength
    expect(w(60, 0.5)).toBeCloseTo(1.5);
    expect(w(60, 0.2)).toBeCloseTo(1.2);
    expect(w(200, 3)).toBe(1.5);
    expect(w(60, -0.3)).toBeCloseTo(0.7);
    expect(w(200, -2)).toBe(0.5);
  });

  it('outliers are clipped to [-2, +3] R before averaging', () => {
    const xs = [...many(59, () => T('pead', 0)), T('pead', 60)];
    const s = computeWeights(xs).strategies.pead;
    expect(s.meanR).toBeCloseTo(3 / 60, 4);
    expect(s.weight).toBeCloseTo(1.05, 4);
  });

  it('sector tilt is relative to the strategy, needs 10+ trades, and stays within 0.75x..1.25x', () => {
    const xs = [...many(30, () => T('pead', 1, 'Technology')), ...many(30, () => T('pead', -0.5, 'Energy')), ...many(5, () => T('pead', 3, 'Utilities'))];
    const t = computeWeights(xs);
    const mean = t.strategies.pead.meanR;
    expect(t.sectors.pead.Technology.tilt).toBeGreaterThan(1);
    expect(t.sectors.pead.Energy.tilt).toBeLessThan(1);
    expect(t.sectors.pead.Technology.tilt).toBeCloseTo(Math.min(1.25, 1 + 0.5 * (1 - mean)), 3);
    expect(t.sectors.pead.Utilities.tilt).toBe(1); // only 5 trades
    const big = computeWeights([...many(100, () => T('pead', 3, 'Technology')), ...many(100, () => T('pead', -2, 'Energy'))]);
    expect(big.sectors.pead.Technology.tilt).toBe(1.25);
    expect(big.sectors.pead.Energy.tilt).toBe(0.75);
    const m = multiplierFor(big, 'pead', 'Energy');
    expect(m.mult).toBeCloseTo(m.strategy * 0.75, 4);
    expect(multiplierFor(big, 'pead', 'Real Estate').tilt).toBe(1); // no trades in that sector: no tilt
  });

  it('only forward trades count (exits from PORTFOLIO_START on); non-numeric R is ignored', () => {
    const xs = [...many(60, () => T('pead', 1, 'Technology', 'A', '2026-11-30')), T('pead', NaN)];
    const t = computeWeights(xs);
    expect(t.trades).toBe(0);
    expect(multiplierFor(t, 'pead', 'Technology').mult).toBe(1);
  });

  it('kill switch: config off or in-app off gives 1.0 everywhere', () => {
    const t = computeWeights(many(100, () => T('pead', 3)));
    expect(multiplierFor(t, 'pead', 'Technology').mult).toBe(1.5);
    expect(multiplierFor(t, 'pead', 'Technology', false).mult).toBe(1);
    const off: WeightingConfig = { ...WEIGHTING_V1, enabled: false };
    expect(multiplierFor(t, 'pead', 'Technology', true, off).mult).toBe(1);
  });

  it('deterministic, and diffWeights lists what moved', () => {
    const xs = many(80, (i) => T('pead', i % 2 ? 1 : -0.2));
    expect(computeWeights(xs)).toEqual(computeWeights([...xs].reverse()));
    const d = diffWeights(null, computeWeights(xs));
    expect(d.join('\n')).toMatch(/^pead: x1\.00 -> x1\.40/);
    expect(diffWeights(computeWeights(xs), computeWeights(xs))).toEqual([]);
  });
});

describe('sizing with a weight never passes a cap', () => {
  const book = (): Book => ({ equity: 10000, cash: 10000, holdings: [], paused: false });
  it('no weight passed = exactly the old result (no weight field)', () => {
    const q = { sleeve: 'pead', symbol: 'AAA', entry: 100, stop: 80, riskPerTrade: 0.005, intraday: false };
    const a = sizeEntry(book(), q);
    expect(a).toEqual({ shares: 2, binding: 'risk per trade', limits: a.limits });
    expect(a.weight).toBeUndefined();
    const b = sizeEntry(book(), { ...q, weight: 1 });
    expect(b.shares).toBe(a.shares);
    expect(b.binding).toBe(a.binding);
    expect(b.limits).toEqual(a.limits);
  });
  it('the weight scales only the risk budget', () => {
    const q = { sleeve: 'pead', symbol: 'AAA', entry: 10, stop: 9, riskPerTrade: 0.005, intraday: false }; // risk wants 50 sh, cap 50
    expect(sizeEntry(book(), { ...q, weight: 0.5 }).shares).toBe(25);
    expect(sizeEntry(book(), { ...q, weight: 0.5 }).binding).toBe('risk per trade');
    // up-weight: the 5% position cap still binds
    const up = sizeEntry(book(), { ...q, weight: 1.5 });
    expect(up.shares).toBe(50);
    expect(up.binding).toBe('position cap');
    // absurd values are clamped / ignored
    expect(sizeEntry(book(), { ...q, stop: 5, weight: 99 }).limits['risk per trade']).toBe(Math.floor((10000 * 0.005 * 1.875) / 5));
    expect(sizeEntry(book(), { ...q, weight: NaN }).limits['risk per trade']).toBe(50);
  });
  it('sleeve cap holds even at the top weight', () => {
    const b = book();
    b.holdings.push({ sleeve: 'pead', symbol: 'X', cost: 1900, value: 1900, risk: 0, intraday: false });
    const z = sizeEntry(b, { sleeve: 'pead', symbol: 'AAA', entry: 10, stop: 9.9, riskPerTrade: 0.005, intraday: false, weight: 1.875 });
    expect(z.shares).toBe(10);
    expect(z.binding).toBe('sleeve full');
  });
  it('daily fill passes the weight through and records it', () => {
    const cfg: any = { id: 'pead', exit: { stopLossPct: 0.1, managed: null, profitTargetPct: null }, risk: { riskPerTrade: 0.005 } };
    const fb = { equity: 10000, cash: 10000, holdings: [], paused: false, held: () => false };
    const plain = decideDailyFill({ symbol: 'AAA' }, cfg, 10, fb, undefined as any, 0, 'cancel');
    const half = decideDailyFill({ symbol: 'AAA' }, cfg, 10, { ...fb, weight: 0.5 }, undefined as any, 0, 'cancel');
    expect(plain.kind).toBe('fill');
    expect(half.kind).toBe('fill');
    if (plain.kind === 'fill' && half.kind === 'fill') {
      expect(plain.sizing.weight).toBeUndefined();
      expect(half.sizing.weight).toBe(0.5);
      expect(half.shares).toBeLessThan(plain.shares);
    }
  });
  it('session model sizing takes the weight', () => {
    const b = book();
    const a = sizeSession(b, 'ES=F', 6000, 5970);
    const w = sizeSession(b, 'ES=F', 6000, 5970, 1);
    expect(w).toEqual(a);
  });
});

describe('weekly slot', () => {
  it('Friday from 7 PM ET, Saturday and Sunday catch up to that Friday, other days nothing', () => {
    expect(fridayOnOrBefore('2026-12-11')).toBe('2026-12-11');
    expect(fridayOnOrBefore('2026-12-13')).toBe('2026-12-11');
    expect(fridayOnOrBefore('2026-12-10')).toBe('2026-12-04');
    expect(dueSlot(new Date('2026-12-11T23:30:00Z'))).toBe(null); // Fri 6:30 PM ET
    expect(dueSlot(new Date('2026-12-12T00:10:00Z'))).toBe('2026-12-11'); // Fri 7:10 PM ET
    expect(dueSlot(new Date('2026-12-13T15:00:00Z'))).toBe('2026-12-11'); // Sun
    expect(dueSlot(new Date('2026-12-09T23:00:00Z'))).toBe(null); // Wed
  });
});

describe('WeightingService wiring', () => {
  it('every constructor parameter has an explicit Nest token', async () => {
    const { readFileSync } = await import('fs');
    for (const f of ['weighting.service.ts']) {
      const src = readFileSync(__dirname + '/../' + f, 'utf8');
      const m = src.match(/constructor\(([\s\S]*?)\n  \) \{\}/);
      expect(m).toBeTruthy();
      for (const l of m![1].split('\n').map((x) => x.trim()).filter(Boolean)) expect(l).toMatch(/^(@Optional\(\) )?@Inject(Model)?\(/);
    }
    for (const f of ['paper.service.ts', 'intraday.service.ts', 'session.service.ts']) {
      expect(readFileSync(__dirname + '/../' + f, 'utf8')).toMatch(/@Optional\(\) @Inject\(WeightingService\) private readonly weighting\?: WeightingService/);
    }
  });
});
