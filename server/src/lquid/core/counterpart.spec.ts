import { describe, expect, it } from 'vitest';
import { IBar } from './intraday';
import { compareCounterparts, computeCounterparts, counterpartSeed, pickCounterpart } from './counterpart';

const H = 3600e3, T0 = Date.parse('2026-12-03T15:30:00Z'); // 10:30 ET
const bar = (k: number, o: number, h: number, l: number, c: number): IBar => ({ t: T0 + k * H, d: `2026-12-03 ${String(10 + k).padStart(2, '0')}:30`, s: '2026-12-03', o, h, l, c, v: 1 });
// a flat stock with an optional bump at bar 2
const flat = (p: number, k2?: [number, number, number, number]): IBar[] => [0, 1, 2, 3, 4, 5].map((k) => (k === 2 && k2 ? bar(k, ...k2) : k > 2 && k2 ? bar(k, k2[3], k2[3] * 1.001, k2[3] * 0.999, k2[3]) : bar(k, p, p * 1.001, p * 0.999, p)));
const plan = { partialFrac: 0.5, trailAtrMult: 3, timeStopBars: 15, maxBars: 40 };
const real = (symbol: string, entryK = 1) => ({ _id: symbol, strategyId: 'range_reversion_1h', symbol, entry: 100, entryDate: bar(entryK, 1, 1, 1, 1).d, state: { initialStop: 95, target: 110, sharesInitial: 20, sharesOpen: 20, plan }, counterpart: null });

describe('pickCounterpart', () => {
  it('is deterministic, order-independent and inside the pool', () => {
    const seed = counterpartSeed('range_reversion_1h', T0, 'AAA');
    const a = pickCounterpart(seed, ['C', 'A', 'B', 'D']), b = pickCounterpart(seed, ['D', 'B', 'A', 'C']);
    expect(a).toBe(b);
    expect(['A', 'B', 'C', 'D']).toContain(a);
    expect(pickCounterpart(seed, [])).toBeNull();
  });
});

describe('computeCounterparts', () => {
  const series = () => new Map<string, IBar[]>([['AAA', flat(100)], ['BBB', flat(50, [50, 56, 49.9, 55])], ['CCC', flat(20)]]);
  const cutoff = T0 + 5 * H;
  it('opens at the same bar, same % geometry, same dollars; never the real stock; stores the result', () => {
    const [r] = computeCounterparts([real('AAA')], series(), cutoff, 0.0005);
    expect(r.created).toBe(true);
    const c = r.counterpart;
    expect(c.symbol).not.toBe('AAA');
    expect(c.entryDate).toBe(real('AAA').entryDate);
    expect(c.stopPct).toBeCloseTo(0.05, 10);
    expect(c.targetPct).toBeCloseTo(0.10, 10);
    expect(c.stop0).toBeCloseTo(c.entry * 0.95, 8);
    expect(c.target0).toBeCloseTo(c.entry * 1.10, 8);
    expect(c.entry * c.shares).toBeGreaterThan(1990); expect(c.entry * c.shares).toBeLessThan(2010); // 20 sh x 100
    expect(c.seed).toBe(counterpartSeed('range_reversion_1h', T0 + H, 'AAA'));
  });
  it('is reproducible (same inputs, same record)', () => {
    const a = computeCounterparts([real('AAA')], series(), cutoff, 0.0005)[0].counterpart;
    const b = computeCounterparts([real('AAA')], series(), cutoff, 0.0005)[0].counterpart;
    expect(b).toEqual(a);
  });
  it('a target touch gives a partial then runs on; a stop gives a closed negative R (hand-checked on a forced pick)', () => {
    // only one other stock, so the pick is forced: BBB bumps at bar 2 by 12% (hits +10% target), then flat
    const s = new Map<string, IBar[]>([['AAA', flat(100)], ['BBB', flat(50, [50, 56, 49.9, 55])]]);
    const [r] = computeCounterparts([real('AAA')], s, cutoff, 0);
    const c = r.counterpart;
    expect(c.symbol).toBe('BBB');
    expect(c.partials).toHaveLength(1);
    expect(c.partials[0].price).toBeCloseTo(55, 8); // 50 x 1.10
    expect(c.status).toBe('open');
    const dn = new Map<string, IBar[]>([['AAA', flat(100)], ['BBB', flat(50, [50, 50.1, 47, 48])]]); // -6% low breaks the -5% stop at 47.5
    const [d] = computeCounterparts([real('AAA')], dn, cutoff, 0);
    expect(d.counterpart.status).toBe('closed');
    expect(d.counterpart.exitReason).toBe('stop');
    expect(d.counterpart.r).toBeCloseTo(-1, 6);
    expect(d.counterpart.pnl!).toBeLessThan(0);
  });
  it('an open counterpart advances with new bars only; a closed one is left alone; entries not covered by the bars are skipped', () => {
    const early = new Map<string, IBar[]>([['AAA', flat(100)], ['BBB', flat(50)]]);
    const first = computeCounterparts([real('AAA')], early, T0 + 2 * H, 0)[0];
    expect(first.counterpart.lastT).toBe(T0 + 2 * H);
    const again = computeCounterparts([{ ...real('AAA'), counterpart: first.counterpart }], early, cutoff, 0);
    expect(again[0].created).toBe(false);
    expect(again[0].counterpart.lastT).toBe(cutoff);
    const none = computeCounterparts([{ ...real('AAA'), counterpart: again[0].counterpart }], early, cutoff, 0);
    expect(none).toEqual([]); // nothing new
    expect(computeCounterparts([{ ...real('ZZZ') }], early, cutoff, 0)).toEqual([]); // no bars for the real stock
  });
  it('two real trades at one bar never share a counterpart stock', () => {
    const s = new Map<string, IBar[]>([['AAA', flat(100)], ['AAB', flat(100)], ['BBB', flat(50)], ['CCC', flat(20)]]);
    const res = computeCounterparts([real('AAA'), real('AAB')], s, cutoff, 0);
    expect(new Set(res.map((r) => r.counterpart.symbol)).size).toBe(2);
  });
});

describe('compareCounterparts', () => {
  it('compares closed pairs only: total $, average R, wins; open pairs counted, not compared', () => {
    const cp = (status: 'open' | 'closed', r: number, pnl: number) => ({ status, r, pnl });
    const c = compareCounterparts([
      { r: 1, pnl: 100, counterpart: cp('closed', -1, -50) },
      { r: -1, pnl: -50, counterpart: cp('closed', 0.5, 25) },
      { r: 2, pnl: 200, counterpart: cp('open', 0.1, 5) },
      { r: 0.3, pnl: 30 },
    ]);
    expect(c).toMatchObject({ trades: 4, withCounterpart: 3, pairs: 2, strategyWins: 1 });
    expect(c.strategy).toEqual({ pnl: 50, avgR: 0 });
    expect(c.counterpart).toEqual({ pnl: -25, avgR: -0.25 });
    expect(compareCounterparts([]).strategy.avgR).toBeNull();
  });
});
