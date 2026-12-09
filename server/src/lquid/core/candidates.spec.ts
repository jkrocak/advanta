import { describe, it, expect } from 'vitest';
import { computeIndicators } from './indicators';
import { evaluate, exitSignalAt, IBS_REVERSION_V1, ibsOf, makeContext, RS_HIGH_V1, signalAt, TURTLE_V1 } from './strategies';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const flat = (n: number, c = 100): Bar[] => Array.from({ length: n }, (_, i) => ({ d: day(i), o: c, h: c + 1, l: c - 1, c, v: 1e6 }));
const ctx = (bars: Bar[], mc: (d: string) => number = () => NaN) => makeContext('X', bars, computeIndicators(bars), () => true, mc);
/** gently rising uptrend, so the 200-day average is below price */
const uptrend = (n: number): Bar[] => Array.from({ length: n }, (_, i) => { const c = 50 + i * 0.2; return { d: day(i), o: c, h: c + 0.5, l: c - 0.5, c, v: 1e6 }; });

describe('ibs_reversion@1.0.0', () => {
  it('is frozen as written', () => {
    expect(IBS_REVERSION_V1).toMatchObject({ id: 'ibs_reversion', version: '1.0.0', kind: 'ibs_reversion', rules: { maxIbs: 0.2, minPrice: 5 }, exit: { stopLossPct: 0.08, timeStopBars: 7, exitOnIbsAbove: 0.8 } });
    expect(Object.isFrozen(IBS_REVERSION_V1)).toBe(true);
    expect(IBS_REVERSION_V1.source.length).toBeGreaterThan(1);
  });
  it('ibsOf is where the close sits in the range', () => {
    expect(ibsOf({ d: 'x', o: 10, h: 12, l: 8, c: 8.4, v: 1 })).toBeCloseTo(0.1, 6);
    expect(Number.isNaN(ibsOf({ d: 'x', o: 10, h: 10, l: 10, c: 10, v: 1 }))).toBe(true);
  });
  it('fires on a low-IBS close in an uptrend, not on a high-IBS one or below the 200-day', () => {
    const bars = uptrend(260);
    const last = bars[259];
    bars[259] = { ...last, h: last.c + 3, l: last.c - 0.1, c: last.c - 0.05 + 0.0 }; // close near the high? make it low:
    bars[259] = { ...last, o: last.c, h: last.c + 3, l: last.c - 0.1, c: last.c - 0.05 };
    // IBS = (c-l)/(h-l) = 0.05/3.1 ≈ 0.016
    const sig = signalAt(ctx(bars), 259, IBS_REVERSION_V1);
    expect(sig).not.toBeNull();
    expect(sig!.strategy).toBe('ibs_reversion@1.0.0');
    expect(sig!.score).toBeLessThan(0);
    const hi = uptrend(260);
    hi[259] = { ...hi[259], h: hi[259].c + 0.1, l: hi[259].c - 3 };
    expect(signalAt(ctx(hi), 259, IBS_REVERSION_V1)).toBeNull();
    const down = flat(260, 100).map((b, i) => ({ ...b, c: 100 - i * 0.2, o: 100 - i * 0.2, h: 100 - i * 0.2 + 3, l: 100 - i * 0.2 - 0.1 }));
    expect(signalAt(ctx(down), 259, IBS_REVERSION_V1)).toBeNull();
  });
  it('exits at the next open after IBS closes above 0.8', () => {
    const bars = uptrend(260);
    const b = bars[259];
    bars[259] = { ...b, h: b.c + 0.1, l: b.c - 3 };
    expect(exitSignalAt(ctx(bars), 259, IBS_REVERSION_V1)).toBe(true);
    bars[259] = { ...b, h: b.c + 3, l: b.c - 0.1 };
    expect(exitSignalAt(ctx(bars), 259, IBS_REVERSION_V1)).toBe(false);
  });
});

describe('turtle_breakout@1.0.0', () => {
  it('is frozen as written', () => {
    expect(TURTLE_V1).toMatchObject({ id: 'turtle_breakout', rules: { entryLookback: 55, exitLookback: 20, stopAtr: 2, maxStopPct: 0.08 }, exit: { exitOnCloseBelowNLow: 20, managed: { partialFrac: 1, maxBars: 60 } } });
  });
  it('fires on a close above the prior 55-session high, with a 2 ATR stop capped at 8%', () => {
    const bars = flat(80, 100);
    bars[79] = { d: day(79), o: 101, h: 106, l: 100.5, c: 105, v: 1e6 };
    const sig = signalAt(ctx(bars), 79, TURTLE_V1)!;
    expect(sig).not.toBeNull();
    expect(sig.plan!.stop).toBeLessThan(105);
    expect(105 - sig.plan!.stop).toBeLessThanOrEqual(105 * 0.08 + 1e-9);
    expect(Number.isNaN(sig.plan!.target)).toBe(true); // no target: the channel exit is the exit
    const no = flat(80, 100);
    expect(signalAt(ctx(no), 79, TURTLE_V1)).toBeNull();
  });
  it('exits after a close below the lowest low of the prior 20 sessions', () => {
    const bars = flat(80, 100);
    bars[79] = { d: day(79), o: 99, h: 99.5, l: 97, c: 98, v: 1e6 };
    expect(exitSignalAt(ctx(bars), 79, TURTLE_V1)).toBe(true);
    expect(exitSignalAt(ctx(flat(80, 100)), 79, TURTLE_V1)).toBe(false);
  });
});

describe('rs_line_high@1.0.0', () => {
  it('is frozen as written', () => {
    expect(RS_HIGH_V1).toMatchObject({ id: 'rs_line_high', rules: { lookback: 252, minPrice: 5 }, exit: { exitOnCloseBelowSma50: true, timeStopBars: 126 } });
  });
  it('fires when close / SPY close makes a new 252-session high in an uptrend', () => {
    const bars = uptrend(270);
    const mkt = new Map(bars.map((b) => [b.d, 100]));
    const c = ctx(bars, (d) => mkt.get(d) ?? NaN);
    // stock rises against a flat market: the ratio rises every day, so today is a new high
    const sig = signalAt(c, 269, RS_HIGH_V1);
    expect(sig).not.toBeNull();
    expect(sig!.strategy).toBe('rs_line_high@1.0.0');
    // market rising faster than the stock after day 200: the ratio fell, no new high
    const mkt2 = new Map(bars.map((b, i) => [b.d, i < 200 ? 100 : 100 + (i - 200) * 4]));
    expect(signalAt(ctx(bars, (d) => mkt2.get(d) ?? NaN), 269, RS_HIGH_V1)).toBeNull();
    // no SPY series: never a signal
    expect(signalAt(ctx(bars), 269, RS_HIGH_V1)).toBeNull();
    expect(evaluate(c, 100, RS_HIGH_V1).allPass).toBe(false); // under 252 sessions of history
  });
  it('exits after a close below the 50-day average', () => {
    const bars = uptrend(270);
    bars[269] = { ...bars[269], c: 40, l: 39, h: 41, o: 41 };
    expect(exitSignalAt(ctx(bars), 269, RS_HIGH_V1)).toBe(true);
    expect(exitSignalAt(ctx(uptrend(270)), 269, RS_HIGH_V1)).toBe(false);
  });
});
