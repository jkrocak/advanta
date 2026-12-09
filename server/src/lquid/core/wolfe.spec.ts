import { describe, it, expect } from 'vitest';
import { computeIndicators } from './indicators';
import { evaluate, exitSignalAt, makeContext, signalAt, WOLFE_V1 } from './strategies';
import { readWolfe, swingPoints, WOLFE_PARAMS } from './wolfe';
import { openManaged, stepManaged } from './position';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 864e5).toISOString().slice(0, 10);
/** price path through (index, price) knots, straight lines between them; bars carry ±0.2 high/low. */
function path(knots: [number, number][], scale = 1): Bar[] {
  const out: Bar[] = [];
  for (let k = 0; k < knots.length - 1; k++) {
    const [x0, y0] = knots[k], [x1, y1] = knots[k + 1];
    for (let x = x0; x < x1; x++) { const c = (y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)) * scale; out.push({ d: day(x), o: c, h: c + 0.2 * scale, l: c - 0.2 * scale, c, v: 1e6 }); }
  }
  const [xl, yl] = knots[knots.length - 1];
  out.push({ d: day(xl), o: yl * scale, h: (yl + 0.2) * scale, l: (yl - 0.2) * scale, c: yl * scale, v: 1e6 });
  return out;
}
// 1 low 50 · 2 high 60 · 3 low 48 · 4 high 57 · 5 low 43, then a small bounce to 45 (point 5 is confirmed on index 61)
const GOOD: [number, number][] = [[0, 55], [10, 50], [22, 60], [34, 48], [46, 57], [58, 43], [61, 45]];
const ctxOf = (bars: Bar[]) => makeContext('X', bars, computeIndicators(bars), () => true);

describe('wolfe_wave@1.0.0 (frozen v1)', () => {
  it('rules are frozen as written', () => {
    expect(WOLFE_V1.version).toBe('1.0.0');
    expect(WOLFE_PARAMS).toMatchObject({ strength: 3, window: 120, minSpan: 20, minLeg: 3, stopAtr: 0.25, maxStopPct: 0.08, minRewardRisk: 1.5, minPrice: 5, timeStopBars: 20 });
    expect(Object.isFrozen(WOLFE_PARAMS)).toBe(true);
    expect(WOLFE_V1.exit.managed).toMatchObject({ partialFrac: 1, trailAtrMult: 0, timeStopBars: 20, maxBars: 20 });
  });
  it('finds the five points and fires once, on the day point 5 is confirmed', () => {
    const bars = path(GOOD);
    const i = bars.length - 1;
    expect(i).toBe(61);
    const sp = swingPoints(bars, i);
    expect(sp.slice(-5).map((x) => [x.kind, x.i])).toEqual([['L', 10], ['H', 22], ['L', 34], ['H', 46], ['L', 58]]);
    const w = readWolfe(bars, i, computeIndicators(bars).atr14[i]);
    expect([w.shape, w.fresh, w.order, w.converging, w.overshoot, w.spans]).toEqual([true, true, true, true, true, true]);
    const sig = signalAt(ctxOf(bars), i, WOLFE_V1)!;
    expect(sig.strategy).toBe('wolfe_wave@1.0.0');
    expect(sig.plan!.stop).toBeLessThan(43);
    expect(sig.plan!.stop).toBeGreaterThan(41);
    // target = the line through points 1 and 4 at the next session (index 62)
    expect(sig.plan!.target).toBeCloseTo(49.8 + ((57.2 - 49.8) / 36) * (62 - 10), 1);
    expect(sig.maxEntry).toBeCloseTo((sig.plan!.target + sig.plan!.stop) / 2, 6);
    expect(sig.plan!.rewardRisk).toBeGreaterThanOrEqual(1.5);
    // one bar earlier or later: no signal (point 5 is not "confirmed today")
    expect(signalAt(ctxOf(bars.slice(0, 61)), 60, WOLFE_V1)).toBeNull();
    const later = path([...GOOD, [62, 45.5]]);
    expect(signalAt(ctxOf(later), later.length - 1, WOLFE_V1)).toBeNull();
  });
  it('each rule can fail on its own', () => {
    const fail = (knots: [number, number][], rule: RegExp) => {
      const bars = path(knots);
      const ev = evaluate(ctxOf(bars), bars.length - 1, WOLFE_V1);
      expect(ev.setup).toBeNull();
      expect(ev.items.filter((x) => !x.pass).map((x) => x.rule).join('|')).toMatch(rule);
    };
    fail([[0, 55], [10, 50], [22, 60], [34, 51], [46, 57], [58, 43], [61, 45]], /Point 3 below point 1/); // point 3 above point 1
    fail([[0, 55], [10, 50], [22, 60], [34, 48], [46, 61], [58, 43], [61, 45]], /Point 3 below point 1/); // point 4 above point 2
    fail([[0, 55], [10, 50], [22, 60], [34, 48], [46, 57], [58, 47.5], [61, 49]], /overshoot/); // point 5 not beyond the 1–3 line (line at 58 is 46)
    fail([[0, 55], [10, 50], [22, 52], [34, 48.5], [46, 57], [58, 43], [61, 45]], /Wedge closes in|Point 3 below/); // widening, not closing
    fail([[0, 55], [10, 50], [14, 60], [18, 48], [22, 57], [26, 43], [29, 45]], /spans/); // 16 sessions: too short
  });
  it('price floor, stop rail and reward:risk', () => {
    const cheap = path(GOOD, 0.08); // everything under $5
    const ev = evaluate(ctxOf(cheap), cheap.length - 1, WOLFE_V1);
    expect(ev.items.find((x) => /Price above/.test(x.rule))!.pass).toBe(false);
    expect(ev.setup).toBeNull();
    // close right under the target line: reward to risk below 1.5
    const rich = path([...GOOD.slice(0, -1), [61, 59]]);
    const ev2 = evaluate(ctxOf(rich), rich.length - 1, WOLFE_V1);
    expect(ev2.items.find((x) => /Reward to risk/.test(x.rule))!.pass).toBe(false);
  });
  it('managed exit: stop first, target sells everything, 20-session time stop', () => {
    const plan = { stop: 42, target: 60, atr: 1, partialFrac: 1, trailAtrMult: 0, timeStopBars: 20, maxBars: 20 };
    const bar = (o: number, h: number, l: number, c: number): Bar => ({ d: 'x', o, h, l, c, v: 1 });
    const st = openManaged(45, 10, plan);
    expect(stepManaged(st, bar(46, 61, 41, 50), false, true)).toEqual([{ kind: 'exit', price: 42, shares: 10, reason: 'stop' }]); // both touched: stop wins
    const st2 = openManaged(45, 10, plan);
    expect(stepManaged(st2, bar(46, 61, 45, 50), false, true)).toEqual([{ kind: 'exit', price: 60, shares: 10, reason: 'target' }]);
    const st3 = openManaged(45, 10, plan);
    for (let k = 0; k < 19; k++) expect(stepManaged(st3, bar(46, 47, 44, 46), false, k === 0)).toEqual([]);
    expect(st3.pendingExit).toBeNull();
    stepManaged(st3, bar(46, 47, 44, 46), false, false);
    expect(st3.pendingExit).toBe('time');
    expect(stepManaged(st3, bar(47, 48, 46, 47), false, false)).toEqual([{ kind: 'exit', price: 47, shares: 10, reason: 'time' }]);
    expect(exitSignalAt(ctxOf(path(GOOD)), 61, WOLFE_V1)).toBe(false);
  });
});
