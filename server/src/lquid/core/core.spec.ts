import { wave, greenDot, redDot, resampleAt } from './cipher';
import { describe, it, expect } from 'vitest';
import { sma, atr, rsi, computeIndicators, priorHigh } from './indicators';
import { openPosition, stepPosition } from './position';
import { scorecard } from './scorecard';
import { BASE_BREAKOUT_V1, PULLBACK_RSI2_V1, PEAD_V1, CIPHER_V1, exitSignalAt, makeContext, signalAt, evaluate, strategyKey } from './strategies';
import { classifyPhase } from './phase';
import { Bar } from './types';

const bar = (d: string, o: number, h: number, l: number, c: number, v = 1000): Bar => ({ d, o, h, l, c, v });
const day = (i: number) => new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10);

describe('indicators', () => {
  it('sma', () => {
    expect(sma([1, 2, 3, 4, 5], 3).slice(2)).toEqual([2, 3, 4]);
    expect(Number.isNaN(sma([1, 2], 3)[1])).toBe(true);
  });
  it('atr on constant ranges equals the range', () => {
    const bars = Array.from({ length: 30 }, (_, i) => bar(day(i), 10, 11, 9, 10));
    expect(atr(bars, 14)[29]).toBeCloseTo(2, 10);
  });
  it('rsi extremes', () => {
    expect(rsi(Array.from({ length: 20 }, (_, i) => i + 1), 14)[19]).toBe(100);
    expect(rsi(Array.from({ length: 20 }, (_, i) => 20 - i), 14)[19]).toBe(0);
  });
  it('priorHigh excludes the current bar', () => {
    const bars = [bar(day(0), 1, 5, 1, 1), bar(day(1), 1, 3, 1, 1), bar(day(2), 1, 9, 1, 1)];
    expect(priorHigh(bars, 2)[2]).toBe(5);
  });
});

describe('strategy configs', () => {
  it('are locked, deep-frozen and versioned', () => {
    for (const c of [BASE_BREAKOUT_V1, PULLBACK_RSI2_V1, PEAD_V1, CIPHER_V1]) {
      expect(c.locked).toBe(true);
      expect(Object.isFrozen(c)).toBe(true);
      expect(Object.isFrozen(c.rules)).toBe(true);
      expect(Object.isFrozen(c.exit)).toBe(true);
      expect(c.source.length).toBeGreaterThan(0);
    }
    expect(strategyKey(PULLBACK_RSI2_V1)).toBe('pullback_rsi2@1.0.0');
    expect(strategyKey(PEAD_V1)).toBe('pead@1.0.0');
  });
  it('share identical risk rails', () => {
    expect(PULLBACK_RSI2_V1.risk).toEqual(BASE_BREAKOUT_V1.risk);
    expect(PEAD_V1.risk).toEqual(BASE_BREAKOUT_V1.risk);
    expect(CIPHER_V1.risk).toEqual(BASE_BREAKOUT_V1.risk);
  });
});

describe('exits (conservative)', () => {
  const brk = BASE_BREAKOUT_V1.exit;
  it('stop/target from the fill', () => {
    const st = openPosition(100, brk);
    expect(st.stop).toBeCloseTo(92);
    expect(st.target).toBeCloseTo(120);
    expect(openPosition(100, PULLBACK_RSI2_V1.exit).target).toBeNull();
  });
  it('gap through the stop fills at the open', () => {
    expect(stepPosition(openPosition(100, brk), bar('d', 85, 90, 84, 88), false, brk)).toEqual({ price: 85, reason: 'stop' });
  });
  it('stop wins when both touch in one bar', () => {
    expect(stepPosition(openPosition(100, brk), bar('d', 100, 125, 90, 110), false, brk)?.reason).toBe('stop');
  });
  it('pullback: close above SMA5 queues a sell at the next open', () => {
    const ex = PULLBACK_RSI2_V1.exit;
    const st = openPosition(100, ex);
    expect(stepPosition(st, bar('d', 100, 103, 99, 102), true, ex, true)).toBeNull();
    expect(st.pendingExit).toBe('signal');
    expect(stepPosition(st, bar('n', 102.5, 104, 102, 103), true, ex)).toEqual({ price: 102.5, reason: 'signal' });
  });
  it('pullback: time stop after 7 sessions', () => {
    const ex = PULLBACK_RSI2_V1.exit;
    const st = openPosition(100, ex);
    for (let k = 0; k < 7; k++) expect(stepPosition(st, bar('d', 100, 101, 99, 99.5), false, ex, k === 0)).toBeNull();
    expect(st.pendingExit).toBe('time');
  });
});

const trendBase = (breakVol: number, breakClose = 99.8) => {
  const bars: Bar[] = [];
  for (let i = 0; i < 260; i++) {
    const c = i < 229 ? 50 + i * 0.2 : 96 + (i % 2);
    bars.push(bar(day(i), c, c + 0.5, c - 0.5, c, 1000));
  }
  bars.push(bar(day(260), 97.6, 100, 97.5, breakClose, breakVol));
  return bars;
};

describe('breakout signal', () => {
  it('fires on a first close above the pivot on 1.4x+ volume', () => {
    const bars = trendBase(3000);
    const ctx = makeContext('X', bars, computeIndicators(bars), () => true);
    const s = signalAt(ctx, 260, BASE_BREAKOUT_V1);
    expect(s).not.toBeNull();
    expect(s!.maxEntry).toBeCloseTo(s!.pivot! * 1.05);
  });
  it('does not fire on light volume or when the market filter is off', () => {
    const bars = trendBase(1100);
    expect(signalAt(makeContext('X', bars, computeIndicators(bars), () => true), 260, BASE_BREAKOUT_V1)).toBeNull();
    const b2 = trendBase(3000);
    expect(signalAt(makeContext('X', b2, computeIndicators(b2), () => false), 260, BASE_BREAKOUT_V1)).toBeNull();
  });
});

describe('RSI(2) pullback signal', () => {
  it('fires on a sharp 2-day dip above the 200-day average, not otherwise', () => {
    const bars: Bar[] = Array.from({ length: 260 }, (_, i) => bar(day(i), 50 + i * 0.2, 51 + i * 0.2, 49 + i * 0.2, 50 + i * 0.2));
    const last = bars[259].c;
    bars.push(bar(day(260), last, last, last - 3, last - 2.5));
    bars.push(bar(day(261), last - 2.5, last - 2.5, last - 5, last - 4.5));
    const ctx = makeContext('X', bars, computeIndicators(bars), () => true);
    const ev = evaluate(ctx, 261, PULLBACK_RSI2_V1);
    expect(ev.extra.rsi2).toBeLessThan(5);
    expect(ev.setup).not.toBeNull();
    expect(evaluate(ctx, 259, PULLBACK_RSI2_V1).setup).toBeNull();
  });
});

describe('PEAD signal', () => {
  const mk = (eps: number, est: number, reactUp: boolean, vol: number) => {
    const bars: Bar[] = Array.from({ length: 260 }, (_, i) => bar(day(i), 50 + i * 0.1, 51 + i * 0.1, 49 + i * 0.1, 50 + i * 0.1));
    const c = bars[259].c;
    bars.push(bar(day(260), c, c * 1.08, c, reactUp ? c * 1.07 : c * 0.97, vol));
    bars.push(bar(day(261), c, c * 1.09, c, reactUp ? c * 1.08 : c * 0.96, 1000));
    const spy = new Map(bars.map((b) => [b.d, 100]));
    const ev = { symbol: 'X', date: day(260), time: 'pre-market', epsActual: eps, epsEstimate: est, surprisePct: ((eps - est) / est) * 100, source: 'test' };
    return makeContext('X', bars, computeIndicators(bars), () => true, (d) => spy.get(d) ?? NaN, [ev]);
  };
  it('fires at the end of the 2-day window after a beat with a positive heavy-volume reaction', () => {
    const ctx = mk(1.2, 1.0, true, 5000);
    expect(signalAt(ctx, 261, PEAD_V1)).not.toBeNull();
    expect(signalAt(ctx, 260, PEAD_V1)).toBeNull(); // window not over yet
  });
  it('does not fire on a miss, a negative reaction, or light volume', () => {
    expect(signalAt(mk(0.9, 1.0, true, 5000), 261, PEAD_V1)).toBeNull();
    expect(signalAt(mk(1.2, 1.0, false, 5000), 261, PEAD_V1)).toBeNull();
    expect(signalAt(mk(1.2, 1.0, true, 1000), 261, PEAD_V1)).toBeNull();
  });
  it('never fires without an earnings report on file', () => {
    const bars = trendBase(3000);
    expect(signalAt(makeContext('X', bars, computeIndicators(bars), () => true), 260, PEAD_V1)).toBeNull();
  });
});

describe('scorecard', () => {
  it('win rate, avg R, R drawdown', () => {
    const s = scorecard([{ r: 2.5, exitDate: '2026-01-02' }, { r: -1, exitDate: '2026-01-03' }, { r: -1, exitDate: '2026-01-04' }]);
    expect(s.trades).toBe(3);
    expect(s.winRate).toBeCloseTo(1 / 3);
    expect(s.avgR).toBeCloseTo(0.5 / 3);
    expect(s.maxDrawdownR).toBeCloseTo(2);
    expect(scorecard([]).winRate).toBeNull();
  });
});

describe('phase', () => {
  it('steady rise = markup, steady fall = markdown', () => {
    const up = Array.from({ length: 260 }, (_, i) => bar(day(i), 50 + i, 51 + i, 49 + i, 50 + i));
    expect(classifyPhase(up, computeIndicators(up)).phase).toBe('markup');
    const dn = Array.from({ length: 260 }, (_, i) => bar(day(i), 400 - i, 401 - i, 399 - i, 400 - i));
    expect(classifyPhase(dn, computeIndicators(dn)).phase).toBe('markdown');
  });
});

describe('cipher pieces', () => {
  const series = (f: (i: number) => number, n = 400) => Array.from({ length: n }, (_, i) => { const c = f(i); return bar(day(i), c, c * 1.01, c * 0.99, c, 1000); });
  it('WaveTrend matches the LazyBear definition on a hand-checked point', () => {
    const bars = series((i) => 100 + 10 * Math.sin(i / 8));
    const w = wave(bars);
    // recompute wt2 = SMA(wt1, 4) at the last bar
    const L = bars.length - 1;
    expect(w.wt2[L]).toBeCloseTo((w.wt1[L] + w.wt1[L - 1] + w.wt1[L - 2] + w.wt1[L - 3]) / 4, 8);
    expect(w.vwap[L]).toBeCloseTo(w.wt1[L] - w.wt2[L], 8);
    expect(Math.abs(w.wt1[L])).toBeLessThan(150);
    // first valid wt1 needs 10 + 10 + 21 - 2 bars of warm-up
    expect(isNaN(w.wt1[37])).toBe(true);
    expect(isFinite(w.wt1[38])).toBe(true);
  });
  it('money flow is SMA(((c-o)/(h-l))*150, 60) - 2.5', () => {
    const bars = Array.from({ length: 80 }, (_, i) => bar(day(i), 100, 102, 98, 101, 1000));
    const w = wave(bars);
    expect(isNaN(w.mf[58])).toBe(true);
    expect(w.mf[79]).toBeCloseTo((1 / 4) * 150 - 2.5, 8);
  });
  it('dots are wt1/wt2 crosses', () => {
    const bars = series((i) => 100 + 10 * Math.sin(i / 8));
    const w = wave(bars);
    let g = 0, r = 0;
    for (let i = 50; i < bars.length; i++) { if (greenDot(w, i)) g++; if (redDot(w, i)) r++; }
    expect(g).toBeGreaterThan(3);
    expect(Math.abs(g - r)).toBeLessThanOrEqual(1);
  });
  it('weekly resample at a mid-week close has no look-ahead', () => {
    const bars = series((i) => 100 + i);
    const i = 200;
    const wk = resampleAt(bars, i, 'week');
    expect(wk[wk.length - 1].c).toBe(bars[i].c);
    expect(wk[wk.length - 1].d).toBe(bars[i].d);
    expect(wk.every((b) => b.d <= bars[i].d)).toBe(true);
    const mo = resampleAt(bars, i, 'month');
    expect(mo[mo.length - 1].h).toBeLessThanOrEqual(bars[i].h);
  });
  it('checklist covers the three timeframes and only signals on a green dot', () => {
    const bars = series((i) => 100 + 10 * Math.sin(i / 8) + i * 0.05);
    const ctx = makeContext('X', bars, computeIndicators(bars), () => true);
    const w = wave(bars);
    for (let i = 300; i < bars.length; i++) {
      const ev = evaluate(ctx, i, CIPHER_V1);
      expect(ev.items).toHaveLength(8);
      if (ev.setup) expect(greenDot(w, i)).toBe(true);
    }
    expect(typeof exitSignalAt(ctx, 399, CIPHER_V1)).toBe('boolean');
  });
});
