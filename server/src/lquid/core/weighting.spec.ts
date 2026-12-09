import { describe, expect, it } from 'vitest';
import { ClosedTrade, computeWeights, diffWeights, multiplierFor, ramp, selectionFor, strategyFamily, WEIGHTING_V1, WeightingConfig } from './weighting';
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

describe('entry-selection tilt (strategy_weighting 1.1.0)', () => {
  const tech = (n: number, r: number, strat = 'pullback_rsi2', sym = 'AAA', sec = 'Technology') => many(n, () => T(strat, r, sec, sym));
  const mixed = () => computeWeights([...tech(30, -0.8, 'pullback_rsi2', 'AAA', 'Technology'), ...tech(30, 0.8, 'pullback_rsi2', 'BBB', 'Energy')]);

  it('neutral until there is enough data: today, 19 trades, no table, off, unknown strategy', () => {
    const today = computeWeights([T('high52_momentum', 0.8), T('range_reversion', -1), T('range_reversion_4h', -1.01, 'Finance', 'COIN'), T('range_reversion_4h', 0.5), T('range_reversion_4h', -0.3)]);
    for (const [f, sec] of [['high52_momentum', 'Technology'], ['range_reversion', 'Consumer Discretionary'], ['range_reversion_4h', 'Finance']]) {
      const x = selectionFor(today, f, sec, 'X', 2);
      expect(x).toMatchObject({ level: 'neutral', shift: 0, gated: false, threshold: null, adjusted: 2 });
    }
    expect(selectionFor(computeWeights([...tech(9, -2, 'pead'), ...tech(10, 2, 'pead', 'B', 'Energy')]), 'pead', 'Technology', 'A', 0.01).shift).toBe(0); // strategy has 19
    expect(selectionFor(null, 'pead', 'Technology', 'A', 1).shift).toBe(0);
    expect(selectionFor(mixed(), 'pullback_rsi2', 'Technology', 'AAA', -4, false).gated).toBe(false);
    expect(selectionFor(mixed(), 'mystery_strategy', 'Technology', 'AAA', 1).level).toBe('neutral');
  });

  it('weak sector: stricter bar, capped; borderline setups are gated, strong ones pass; strong sector ranks higher', () => {
    const t = mixed();
    const weak = selectionFor(t, 'pullback_rsi2', 'Technology', 'ZZZ', -4.9);
    expect(weak.level).toBe('sector');
    expect(weak.shift).toBeGreaterThan(0);
    expect(weak.shift).toBeLessThanOrEqual(0.25);
    expect(weak.threshold).toBeCloseTo(-5 + weak.shift * 5, 5);
    expect(weak.gated).toBe(true); // RSI(2) 4.9 is borderline
    const strongSetup = selectionFor(t, 'pullback_rsi2', 'Technology', 'ZZZ', -0.5);
    expect(strongSetup.gated).toBe(false); // RSI(2) 0.5 always passes: never an exclusion
    const hot = selectionFor(t, 'pullback_rsi2', 'Energy', 'ZZZ', -4.9);
    expect(hot.shift).toBeLessThan(0);
    expect(hot.shift).toBeGreaterThanOrEqual(-0.15);
    expect(hot.gated).toBe(false);
    expect(hot.adjusted!).toBeGreaterThan(-4.9);
    expect(weak.adjusted!).toBeLessThan(-4.9);
    expect(selectionFor(t, 'pullback_rsi2', 'Finance', 'ZZZ', -4.9).level).toBe('neutral'); // no cell
  });

  it('bounds: the shift never passes 0.25 stricter or 0.15 easier, even for extreme results', () => {
    const t = computeWeights([...tech(100, -2, 'pead', 'A', 'Technology'), ...tech(100, 3, 'pead', 'B', 'Energy')]);
    expect(t.selection!.pead.sector.Technology.shift).toBeLessThanOrEqual(0.25);
    expect(t.selection!.pead.sector.Energy.shift).toBeGreaterThanOrEqual(-0.15);
    expect(selectionFor(t, 'pead', 'Technology', 'A', 0.0).threshold).toBeLessThanOrEqual(0 + 0.25 * 0.1 + 1e-9);
  });

  it('stock cell needs 25+ trades, shrinks toward its sector, then the strategy', () => {
    const base = [...tech(30, 0.5, 'pead', 'A', 'Technology'), ...tech(30, 0.5, 'pead', 'B', 'Energy')];
    const few = computeWeights([...base, ...tech(24, -2, 'pead', 'CCC', 'Technology')]);
    expect(few.selection!.pead.stock.CCC.lambda).toBe(0);
    const thirty = computeWeights([...base, ...tech(30, -2, 'pead', 'CCC', 'Technology')]);
    const c = thirty.selection!.pead.stock.CCC;
    expect(c.lambda).toBeGreaterThan(0);
    expect(c.lambda).toBeLessThan(1);
    expect(c.shift).toBeGreaterThan(thirty.selection!.pead.sector.Technology.shift - 1e-9); // worse than its sector => at least as strict
    const full = computeWeights([...base, ...tech(120, -2, 'pead', 'CCC', 'Technology')]);
    expect(full.selection!.pead.stock.CCC.lambda).toBe(1);
    expect(selectionFor(full, 'pead', 'Technology', 'CCC', 0.0).level).toBe('stock');
  });

  it('strict patterns are never gated: wolfe ranks only, the session model is recorded only', () => {
    const t = computeWeights([...tech(40, -1.5, 'wolfe_wave', 'A', 'Technology'), ...tech(40, 1, 'wolfe_wave', 'B', 'Energy'), ...tech(40, -1.5, 'session_model', 'ES=F', 'Other'), ...tech(40, 1, 'session_model', 'NQ=F', 'Energy')]);
    const w = selectionFor(t, 'wolfe_wave', 'Technology', 'A', 1.5);
    expect(w.shift).toBeGreaterThan(0);
    expect(w.gated).toBe(false);
    expect(w.threshold).toBeNull();
    expect(w.adjusted!).toBeLessThan(1.5);
    expect(w.strict).toBe(true);
    const s = selectionFor(t, 'session_model', 'Energy', 'NQ=F', 2);
    expect(s.gated).toBe(false);
    expect(s.adjusted).toBe(2);
    expect(selectionFor(t, 'wolfe_wave@1.0.0', 'Technology', 'A', 99).gated).toBe(false);
  });

  it('cipher reads the wave part (shelf bonus aside) and only ranks; 1h/4h range rungs share the range reading', () => {
    const t = computeWeights([...tech(30, -1, 'cipher_confluence_v1_1', 'A', 'Technology'), ...tech(30, 1, 'cipher_confluence_v1_1', 'B', 'Energy')]);
    const c = selectionFor(t, 'cipher_confluence_v1_1', 'Technology', 'A', 1005);
    expect(c.gated).toBe(false);
    expect(c.adjusted!).toBeLessThan(1005);
    const r = computeWeights([...tech(30, -1, 'range_reversion_4h', 'A', 'Technology'), ...tech(30, 1, 'range_reversion_4h', 'B', 'Energy')]);
    const x = selectionFor(r, 'range_reversion_4h', 'Technology', 'A', 1.55);
    expect(x.threshold).toBeCloseTo(1.5 + x.shift * 1.5, 5);
    expect(x.gated).toBe(true);
  });

  it('kill switch (config) makes it neutral; the table is deterministic and diffWeights reports selection moves', () => {
    const t = mixed();
    const off: WeightingConfig = { ...WEIGHTING_V1, selection: { ...WEIGHTING_V1.selection, enabled: false } };
    expect(selectionFor(t, 'pullback_rsi2', 'Technology', 'Z', -4.9, true, off).shift).toBe(0);
    expect(multiplierFor(t, 'pullback_rsi2', 'Technology').strategy).toBeGreaterThan(0); // size part is separate
    const xs = [...tech(30, -0.8), ...tech(30, 0.8, 'pullback_rsi2', 'B', 'Energy')];
    expect(computeWeights(xs)).toEqual(computeWeights([...xs].reverse()));
    expect(diffWeights(null, t).join('\n')).toMatch(/pullback_rsi2 selection \/ Technology: bar \+0\.0\d -> \+0\.\d+ \(stricter, 30 trades\)|pullback_rsi2 selection \/ Technology: bar 0\.00 -> \+0\.\d+ \(stricter, 30 trades\)/);
  });
});

describe('ranking with the selection tilt', () => {
  it('no tilt = identical order; a tilted rank key reorders only within the sleeve', async () => {
    const { rankSignals } = await import('./portfolio');
    const xs = [{ sleeve: 'pead', symbol: 'B', score: 0.05 }, { sleeve: 'pead', symbol: 'A', score: 0.06 }, { sleeve: 'base_breakout', symbol: 'C', score: 9 }];
    expect(rankSignals(xs).map((x) => x.symbol)).toEqual(rankSignals(xs.map((x) => ({ ...x, rank: undefined }))).map((x) => x.symbol));
    expect(rankSignals(xs).map((x) => x.symbol)).toEqual(['C', 'A', 'B']); // sleeve order first (base_breakout before pead), then score
    const tilted = [{ ...xs[0], rank: 0.07 }, { ...xs[1], rank: 0.04 }, xs[2]];
    expect(rankSignals(tilted).map((x) => x.symbol)).toEqual(['C', 'B', 'A']);
  });
});

describe('stored tables lose empty objects (mongoose minimize)', () => {
  it('selectionFor and diffWeights cope with missing sector / stock maps', () => {
    const t: any = JSON.parse(JSON.stringify(computeWeights([...many(30, () => T('pead', -1, 'Technology', 'A')), ...many(30, () => T('pead', 1, 'Energy', 'B'))])));
    delete t.selection.pead.stock;
    expect(() => selectionFor(t, 'pead', 'Technology', 'A', 0.01)).not.toThrow();
    delete t.selection.pead.sector;
    expect(selectionFor(t, 'pead', 'Technology', 'A', 0.01).level).toBe('neutral');
    expect(() => diffWeights(t, t)).not.toThrow();
    expect(() => selectionFor({ ...t, selection: undefined }, 'pead', 'Technology', 'A', 0.01)).not.toThrow();
  });
});
