import { describe, it, expect } from 'vitest';
import { sma, atr, rsi, computeIndicators, priorHigh } from './indicators';
import { openPosition, stepPosition } from './position';
import { scorecard } from './scorecard';
import { BASE_BREAKOUT_V1, makeContext, signalAt, checklist, strategyKey } from './strategies';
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

describe('strategy config', () => {
  it('is locked and versioned', () => {
    expect(BASE_BREAKOUT_V1.locked).toBe(true);
    expect(Object.isFrozen(BASE_BREAKOUT_V1)).toBe(true);
    expect(strategyKey(BASE_BREAKOUT_V1)).toBe('base_breakout@1.0.0');
  });
});

describe('fixed stop/target fills (conservative)', () => {
  it('stop and target are 8% / 20% from the fill', () => {
    const st = openPosition(100, 0.08, 0.2);
    expect(st.stop).toBeCloseTo(92);
    expect(st.target).toBeCloseTo(120);
  });
  it('gap through the stop fills at the open', () => {
    expect(stepPosition(openPosition(100, 0.08, 0.2), bar('d', 85, 90, 84, 88))).toEqual({ price: 85, reason: 'stop' });
  });
  it('stop wins when both are touched in one bar', () => {
    expect(stepPosition(openPosition(100, 0.08, 0.2), bar('d', 100, 125, 90, 110))?.reason).toBe('stop');
  });
  it('gap above target fills at the open', () => {
    expect(stepPosition(openPosition(100, 0.08, 0.2), bar('d', 130, 131, 125, 128))).toEqual({ price: 130, reason: 'target' });
  });
  it('quiet bar = no exit', () => {
    expect(stepPosition(openPosition(100, 0.08, 0.2), bar('d', 100, 105, 95, 101))).toBeNull();
  });
});

describe('breakout signal', () => {
  const build = (breakVol: number, breakClose = 99.8) => {
    const bars: Bar[] = [];
    for (let i = 0; i < 260; i++) {
      const c = i < 229 ? 50 + i * 0.2 : 96 + (i % 2); // rise, then a flat base ~95.5–97.5
      bars.push(bar(day(i), c, c + 0.5, c - 0.5, c, 1000));
    }
    bars.push(bar(day(260), 97.6, 100, 97.5, breakClose, breakVol));
    return bars;
  };
  it('fires on a first close above the pivot on 1.4x+ volume', () => {
    const bars = build(3000);
    const ctx = makeContext('X', bars, computeIndicators(bars), BASE_BREAKOUT_V1, () => true);
    const s = signalAt(ctx, 260, BASE_BREAKOUT_V1);
    expect(s).not.toBeNull();
    expect(s!.maxEntry).toBeCloseTo(s!.pivot * 1.05);
    expect(s!.strategy).toBe('base_breakout@1.0.0');
  });
  it('does not fire on light volume', () => {
    const bars = build(1100);
    const ctx = makeContext('X', bars, computeIndicators(bars), BASE_BREAKOUT_V1, () => true);
    expect(signalAt(ctx, 260, BASE_BREAKOUT_V1)).toBeNull();
    expect(checklist(ctx, 260, BASE_BREAKOUT_V1).items.find((x) => x.rule.includes('volume'))!.pass).toBe(false);
  });
  it('does not fire when the market filter is off', () => {
    const bars = build(3000);
    const ctx = makeContext('X', bars, computeIndicators(bars), BASE_BREAKOUT_V1, () => false);
    expect(signalAt(ctx, 260, BASE_BREAKOUT_V1)).toBeNull();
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
