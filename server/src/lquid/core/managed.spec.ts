import { describe, it, expect } from 'vitest';
import { managedResult, openManaged, partialShares, stepManaged, ManagedPlan } from './position';
import { RANGE_REVERSION_V1, earningsWithin, evaluate, makeContext } from './strategies';
import { computeIndicators } from './indicators';
import { Bar } from './types';

const plan: ManagedPlan = { stop: 90, target: 115, atr: 4, partialFrac: 0.5, trailAtrMult: 3, timeStopBars: 15, maxBars: 40 };
const B = (o: number, h: number, l: number, c: number, d = '2026-12-03'): Bar => ({ d, o, h, l, c, v: 1000 });
const flat = (n: number) => Array.from({ length: n }, () => B(101, 103, 99, 101));

describe('managed position engine (range_reversion@1.0.0)', () => {
  it('stop beats target when one bar touches both; exits everything at the stop', () => {
    const st = openManaged(100, 10, plan);
    const ev = stepManaged(st, B(100, 120, 85, 100));
    expect(ev).toEqual([{ kind: 'exit', price: 90, shares: 10, reason: 'stop' }]);
  });
  it('a gap below the stop fills at the open', () => {
    const st = openManaged(100, 10, plan);
    expect(stepManaged(st, B(80, 82, 78, 81))[0]).toMatchObject({ kind: 'exit', price: 80, reason: 'stop' });
  });
  it('target: sells half (at the open on a gap up), moves the stop to breakeven, then trails at highest high − 3×ATR', () => {
    const st = openManaged(100, 11, plan);
    const ev = stepManaged(st, B(118, 121, 117, 120));
    expect(ev).toEqual([{ kind: 'partial', price: 118, shares: 5 }]);
    expect(st.sharesOpen).toBe(6);
    // close-based trail after the partial: max(breakeven 100, 121 − 12 = 109)
    expect(st.stop).toBe(109);
    stepManaged(st, B(120, 130, 119, 129));
    expect(st.stop).toBe(118);
    stepManaged(st, B(125, 126, 120, 121)); // lower high: the trail never moves down
    expect(st.stop).toBe(118);
    const out = stepManaged(st, B(119, 120, 110, 112));
    expect(out).toEqual([{ kind: 'exit', price: 118, shares: 6, reason: 'trail' }]);
  });
  it('a 1-share position sells everything at the target', () => {
    expect(partialShares(1, 0.5)).toBe(1);
    expect(partialShares(3, 0.5)).toBe(1);
    const st = openManaged(100, 1, plan);
    expect(stepManaged(st, B(110, 116, 109, 115))).toEqual([{ kind: 'exit', price: 115, shares: 1, reason: 'target' }]);
  });
  it('breakeven stop after the partial exits as "stop" at the entry when the trail is still below it', () => {
    const st = openManaged(100, 10, { ...plan, atr: 10 });
    stepManaged(st, B(110, 116, 109, 112)); // partial at 115; trail 116 − 30 = 86 < breakeven 100
    expect(st.stop).toBe(100);
    expect(stepManaged(st, B(104, 105, 98, 99))).toEqual([{ kind: 'exit', price: 100, shares: 5, reason: 'trail' }]);
  });
  it('time stop: target not hit after 15 sessions → sell all at the next open', () => {
    const st = openManaged(100, 10, plan);
    flat(14).forEach((b) => expect(stepManaged(st, b)).toEqual([]));
    expect(stepManaged(st, B(101, 103, 99, 101))).toEqual([]);
    expect(st.pendingExit).toBe('time');
    expect(stepManaged(st, B(102, 103, 99, 101))).toEqual([{ kind: 'exit', price: 102, shares: 10, reason: 'time' }]);
  });
  it('after the partial the 15-session stop no longer applies; the remainder is capped at 40 sessions', () => {
    const st = openManaged(100, 10, { ...plan, atr: 20 });
    stepManaged(st, B(110, 116, 109, 112)); // partial
    for (let k = 1; k < 39; k++) expect(stepManaged(st, B(112, 113, 111, 112))).toEqual([]);
    expect(st.pendingExit).toBeNull();
    stepManaged(st, B(112, 113, 111, 112));
    expect(st.barsHeld).toBe(40);
    expect(st.pendingExit).toBe('time');
  });
  it('on the entry bar a pending exit is not filled, but the stop and target are checked', () => {
    const st = openManaged(100, 10, plan);
    st.pendingExit = 'signal';
    expect(stepManaged(st, B(100, 101, 99, 100), false, true)).toEqual([]);
  });
  it('trade R uses every fill against the initial risk', () => {
    // 10 shares, entry 100, stop 90 → risk $100; 5 sold at 115 (+75), 5 at 109 (+45) → +1.2R
    const r = managedResult(100, 90, 10, [{ shares: 5, price: 115 }, { shares: 5, price: 109 }]);
    expect(r.pnl).toBeCloseTo(120, 9);
    expect(r.r).toBeCloseTo(1.2, 9);
  });
});

describe('range_reversion@1.0.0 config and entry', () => {
  it('is locked, frozen, versioned, with the approved defaults', () => {
    const c = RANGE_REVERSION_V1;
    expect(`${c.id}@${c.version}`).toBe('range_reversion@1.0.0');
    expect(Object.isFrozen(c) && Object.isFrozen(c.rules) && Object.isFrozen(c.exit.managed)).toBe(true);
    expect(c.rules).toMatchObject({ window: 20, maxStopPct: 0.12, minRewardRisk: 1.5, earningsBlackoutSessions: 5 });
    expect(c.exit.managed).toEqual({ partialFrac: 0.5, trailAtrMult: 3, timeStopBars: 15, maxBars: 40 });
    expect(c.risk.riskPerTrade).toBe(0.005);
  });
  it('earnings blackout counts weekday sessions after the signal (signal day included)', () => {
    const bars = [B(1, 1, 1, 1, '2026-12-04')]; // Friday
    const ctx = makeContext('X', bars, computeIndicators(bars), () => true, () => NaN, [
      { symbol: 'X', date: '2026-12-11', time: 'pre-market', epsActual: null, epsEstimate: 1, surprisePct: null, source: 't' },
    ]);
    expect(earningsWithin(ctx, 0, 5)?.date).toBe('2026-12-11'); // Mon..Fri = 5 sessions
    expect(earningsWithin(ctx, 0, 4)).toBeNull();
  });
  it('evaluate() returns the detector checklist plus the blackout row, and a plan with stop/target when it signals', () => {
    const bars: Bar[] = [];
    const dd = (k: number) => new Date(Date.UTC(2026, 0, 5) + k * 864e5).toISOString().slice(0, 10);
    // 60 sessions near 100, then a drop and a 20-session range 71.5–81.5 with a heavy floor near 72; close 72.3
    for (let k = 0; k < 60; k++) bars.push(B(100, 100.5, 99.5, 100, dd(k)));
    const path = [80, 76, 72.4, 72, 74, 78, 81, 79, 75, 72.2, 72.5, 76, 80, 81, 77, 73, 72.1, 72.6, 72.4, 72.3];
    path.forEach((c, k) => bars.push({ d: dd(60 + k), o: c, h: c + 0.5, l: c - 0.5, c, v: c < 73 ? 3000 : 1500 }));
    const ind = computeIndicators(bars);
    const ctx = makeContext('X', bars, ind, () => true, () => NaN, []);
    const r = evaluate(ctx, bars.length - 1, RANGE_REVERSION_V1);
    const ctxE = makeContext('X', bars, ind, () => true, () => NaN, [{ symbol: 'X', date: bars.at(-1)!.d, time: 'after-hours', epsActual: null, epsEstimate: 1, surprisePct: null, source: 't' }]);
    const rE = evaluate(ctxE, bars.length - 1, RANGE_REVERSION_V1);
    expect(rE.setup).toBeNull();
    expect(rE.items.at(-1)!.pass).toBe(false);
    expect(r.items.at(-1)!.rule).toContain('earnings');
    expect(r.items.length).toBeGreaterThanOrEqual(9);
    expect(r.items.every((x) => x.pass)).toBe(true);
    expect(r.setup!.plan!.stop).toBeLessThan(r.setup!.refPrice);
    expect(r.setup!.plan!.target).toBeGreaterThan(r.setup!.refPrice);
    expect(r.setup!.score).toBeCloseTo(r.setup!.plan!.rewardRisk, 9);
    expect(r.setup!.score).toBeGreaterThanOrEqual(1.5);
    expect(r.setup!.maxEntry).toBeGreaterThan(r.setup!.refPrice);
  });
});
