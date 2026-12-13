import { describe, it, expect } from 'vitest';
import { computeIndicators } from './indicators';
import { CANDIDATE_FROM, evaluate, exitSignalAt, makeContext, signalAt, VALUE_RETURN_V1 } from './strategies';
import { readValueReturn, thinAt, VALUE_RETURN_PARAMS } from './value-return';
import { volumeProfile } from './range';
import { fillBench, stepBench, BenchTrade } from './bench';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const bar = (i: number, c: number, v: number, lo = c - 0.5, hi = c + 0.5): Bar => ({ d: day(i), o: c, h: hi, l: lo, c, v });
const ctx = (bars: Bar[]) => makeContext('X', bars, computeIndicators(bars), () => true);

/**
 * 64 base sessions (0..63): a few quiet bars near 96, a block at 101 and a heavier block at 110 (the POC). Then a
 * 3-session push (64..66) closing at 99, below the value-area low on a row with no base volume, and the signal
 * session 67 closing back inside value at 101.5.
 */
function setup(o: { pushVol?: number; pushLow?: number; signalClose?: number } = {}): Bar[] {
  const bars: Bar[] = [];
  for (let i = 0; i < 4; i++) bars.push(bar(i, 96, 1e5));
  for (let i = 4; i < 32; i++) bars.push(bar(i, 101, 1e6));
  for (let i = 32; i < 64; i++) bars.push(bar(i, 110, 1e6));
  for (let i = 64; i < 67; i++) bars.push(bar(i, 99, o.pushVol ?? 1e6, o.pushLow ?? 98.5));
  bars.push(bar(67, o.signalClose ?? 101.5, 1e6));
  return bars;
}
const I = 67;

describe('value_return@1.0.0', () => {
  it('is frozen as written in the spec', () => {
    expect(VALUE_RETURN_V1).toMatchObject({
      id: 'value_return', version: '1.0.0', kind: 'value_return',
      rules: { profileBars: 64, bins: 24, valueArea: 0.7, thinFrac: 0.25, pushBars: 3, stopAtr: 0.5, maxStopPct: 0.08, minRewardRisk: 1.0, minPrice: 5, earningsBlackoutSessions: 5, timeStopBars: 10 },
      exit: { stopLossPct: 0.08, timeStopBars: 10, managed: { partialFrac: 1, trailAtrMult: 0, timeStopBars: 10, maxBars: 10 } },
    });
    expect(Object.isFrozen(VALUE_RETURN_V1)).toBe(true);
    expect(Object.isFrozen(VALUE_RETURN_PARAMS)).toBe(true);
    expect(CANDIDATE_FROM.value_return).toBe('2026-12-14');
  });

  it('fires on a thin push below value that closes back inside, with the stop under the push and the POC as target', () => {
    const bars = setup();
    const sig = signalAt(ctx(bars), I, VALUE_RETURN_V1);
    expect(sig).not.toBeNull();
    expect(sig!.strategy).toBe('value_return@1.0.0');
    const vp = volumeProfile(bars.slice(0, 64), 24, 0.7)!;
    expect(sig!.plan!.target).toBeCloseTo(vp.poc, 9);
    expect(sig!.plan!.levels).toEqual({ poc: vp.poc, val: vp.val, vah: vp.vah });
    expect(sig!.plan!.stop).toBeLessThan(98.5); // under the push low
    expect((101.5 - sig!.plan!.stop) / 101.5).toBeLessThanOrEqual(0.08);
    expect(sig!.plan!.rewardRisk).toBeGreaterThanOrEqual(1);
    expect(sig!.maxEntry!).toBeLessThan(vp.poc);
    expect(sig!.score).toBe(sig!.plan!.rewardRisk);
  });

  it('uses a profile that ends before the push: the push cannot shape its own value (rule A)', () => {
    const a = readValueReturn(setup(), computeIndicators(setup()).atr14, I);
    const heavy = setup({ pushVol: 5e7 });
    const b = readValueReturn(heavy, computeIndicators(heavy).atr14, I);
    expect(b.profile).toEqual(a.profile);
    expect(b.allPass).toBe(true);
  });

  it('does not fire when the close is not back inside value', () => {
    expect(signalAt(ctx(setup({ signalClose: 99.5 })), I, VALUE_RETURN_V1)).toBeNull();
  });

  it('does not fire when the push row is not thin', () => {
    const bars = setup();
    for (let i = 0; i < 4; i++) bars[i] = bar(i, 99, 2e7); // heavy base volume where the push closes
    const r = evaluate(ctx(bars), I, VALUE_RETURN_V1);
    expect(r.allPass).toBe(false);
    expect(r.setup).toBeNull();
  });

  it('does not fire when the stop would be more than 8% below the close', () => {
    expect(signalAt(ctx(setup({ pushLow: 90 })), I, VALUE_RETURN_V1)).toBeNull();
  });

  it('needs 64 sessions of profile before the push window', () => {
    const r = readValueReturn(setup(), computeIndicators(setup()).atr14, 50);
    expect(r.ready).toBe(false);
    expect(r.allPass).toBe(false);
  });

  it('treats a price outside the profile as thin', () => {
    const vp = volumeProfile(setup().slice(0, 64), 24, 0.7)!;
    expect(thinAt(vp, vp.lo - 1, 0.25)).toBe(true);
    expect(thinAt(vp, vp.poc, 0.25)).toBe(false);
  });

  it('has no close-based exit signal (stop, target and time only)', () => {
    const bars = setup();
    expect(exitSignalAt(ctx(bars), I, VALUE_RETURN_V1)).toBe(false);
  });

  it('bench fill: cancels an open at or above the POC or at or below the stop; fills in between', () => {
    const sig = signalAt(ctx(setup()), I, VALUE_RETURN_V1)!;
    const o = { symbol: 'X', maxEntry: sig.maxEntry, plan: sig.plan };
    expect(fillBench(o, VALUE_RETURN_V1, sig.plan!.target, 0).kind).toBe('drop');
    expect(fillBench(o, VALUE_RETURN_V1, sig.plan!.stop, 0).kind).toBe('drop');
    const f = fillBench(o, VALUE_RETURN_V1, 102, 0);
    expect(f.kind).toBe('fill');
  });

  it('bench trade: sells everything at the POC, or at the next open after 10 sessions held', () => {
    const sig = signalAt(ctx(setup()), I, VALUE_RETURN_V1)!;
    const o = { symbol: 'X', maxEntry: sig.maxEntry, plan: sig.plan };
    const open = (f: any): BenchTrade => ({ status: 'open', strategyId: 'value_return', entry: f.entry, shares: f.shares, state: f.st, partials: [] });
    // target: a later bar reaches the POC
    const f1 = fillBench(o, VALUE_RETURN_V1, 102, 0) as any;
    const t1 = open(f1);
    expect(stepBench(t1, bar(68, 102, 1e6), false, VALUE_RETURN_V1, day(68), 0, true)).toBe(false);
    expect(stepBench(t1, bar(69, 105, 1e6, 104, sig.plan!.target + 0.1), false, VALUE_RETURN_V1, day(69), 0)).toBe(true);
    expect(t1.exitReason).toBe('target');
    expect(t1.r).toBeGreaterThan(0);
    // time: never hits stop or target; 10 sessions held, sold at the next open
    const t2 = open(fillBench(o, VALUE_RETURN_V1, 102, 0) as any);
    let closedAt = -1;
    for (let k = 0; k < 12 && closedAt < 0; k++) if (stepBench(t2, bar(68 + k, 102, 1e6), false, VALUE_RETURN_V1, day(68 + k), 0, k === 0)) closedAt = k;
    expect(t2.exitReason).toBe('time');
    expect(closedAt).toBe(10); // entry bar counts as session 1; queued after the 10th, sold at the 11th bar's open
  });
});
