import { describe, it, expect } from 'vitest';
import { volumeProfile, visits, readRange, RANGE_PARAMS } from './range';
import { atr } from './indicators';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const bar = (i: number, l: number, h: number, c: number, v = 1000): Bar => ({ d: day(i), o: c, h, l, c, v });

describe('volume profile', () => {
  it('spreads volume proportionally over the bins a bar overlaps', () => {
    const vp = volumeProfile([{ d: 'a', o: 1, h: 10, l: 0, c: 5, v: 1000 }], 10, 0.7)!;
    expect(vp.vol.every((x) => Math.abs(x - 100) < 1e-9)).toBe(true);
    expect(vp.total).toBeCloseTo(1000, 9);
  });
  it('finds the POC and a value area covering ≥70% and containing the POC', () => {
    const bars: Bar[] = [bar(0, 0, 100, 50, 100), ...Array.from({ length: 10 }, (_, k) => bar(k + 1, 40, 50, 45, 1000))];
    const vp = volumeProfile(bars, 20, 0.7)!;
    expect(vp.poc).toBeGreaterThanOrEqual(40);
    expect(vp.poc).toBeLessThanOrEqual(50);
    expect(vp.val).toBeLessThanOrEqual(vp.poc);
    expect(vp.vah).toBeGreaterThanOrEqual(vp.poc);
    const inVa = vp.vol.reduce((a, x, k) => (vp.lo + (k + 1) * vp.binWidth > vp.val + 1e-9 && vp.lo + k * vp.binWidth < vp.vah - 1e-9 ? a + x : a), 0);
    expect(inVa / vp.total).toBeGreaterThanOrEqual(0.7);
  });
  it('returns null without volume or range', () => {
    expect(volumeProfile([{ d: 'a', o: 1, h: 1, l: 1, c: 1, v: 10 }], 10, 0.7)).toBeNull();
    expect(volumeProfile([{ d: 'a', o: 1, h: 2, l: 1, c: 1, v: 0 }], 10, 0.7)).toBeNull();
  });
});

describe('visits', () => {
  it('counts separate runs', () => {
    expect(visits([true, true, false, true, false, false, true])).toBe(3);
    expect(visits([])).toBe(0);
  });
});

// 60 sessions decline 200 → 100, then 20 sessions oscillating 100–130, ending in the lower third.
function series(endLow: boolean): Bar[] {
  const bars: Bar[] = [];
  for (let k = 0; k < 60; k++) { const c = 200 - k * (100 / 60); bars.push(bar(k, c - 2, c + 2, c)); }
  const path = [100, 112, 124, 130, 118, 105, 101, 110, 125, 129, 120, 108, 102, 111, 126, 128, 116, 106, 104, endLow ? 104 : 124];
  path.forEach((c, k) => bars.push(bar(60 + k, c - 3, c + 3, c, 1000 + (c < 110 ? 300 : 0))));
  return bars;
}

describe('readRange', () => {
  it('needs enough history', () => {
    const b = series(true).slice(0, 50);
    expect(readRange(b, atr(b, 14), 49).state).toBe('none');
  });
  it('signals in the lower third of a valid range after a decline, with floor, stop and target', () => {
    const b = series(true);
    const r = readRange(b, atr(b, 14), b.length - 1);
    expect(r.checks.filter((x) => !x.pass).map((x) => x.id)).toEqual([]);
    expect(r.state).toBe('signal');
    expect(r.stop!).toBeLessThan(r.profile!.floorLow);
    expect(r.target!).toBeGreaterThan(r.entry!);
    expect(r.rewardRisk!).toBeGreaterThanOrEqual(RANGE_PARAMS.minRewardRisk);
    expect(r.maxEntry!).toBeGreaterThan(r.range!.lo);
  });
  it('is a range but not a signal when the close is in the upper part', () => {
    const b = series(false);
    const r = readRange(b, atr(b, 14), b.length - 1);
    expect(r.state).toBe('range');
    expect(r.checks.find((x) => x.id === 'zone')!.pass).toBe(false);
  });
  it('does not use future bars (result at i unchanged by appending)', () => {
    const b = series(true);
    const a = atr(b, 14);
    const i = b.length - 1;
    const ext = [...b, bar(100, 1, 500, 200, 1e9)];
    expect(JSON.stringify(readRange(ext, atr(ext, 14), i))).toBe(JSON.stringify(readRange(b, a, i)));
  });
});
