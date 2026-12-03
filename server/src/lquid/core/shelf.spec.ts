import { describe, it, expect } from 'vitest';
import { shelfProfile, volumeShelf } from './shelf';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const bar = (i: number, l: number, h: number, c: number, v: number): Bar => ({ d: day(i), o: c, h, l, c, v });

// 40 sessions: heavy trading around 100–104, thin elsewhere (80–140 range)
function make(endAt: number): Bar[] {
  const b: Bar[] = [];
  for (let k = 0; k < 20; k++) b.push(bar(k, 100, 104, 102, 5000));
  for (let k = 20; k < 30; k++) b.push(bar(k, 120 + k - 20, 124 + k - 20, 122 + k - 20, 500));
  for (let k = 30; k < 39; k++) b.push(bar(k, 78 + k - 30, 82 + k - 30, 80 + k - 30, 500));
  b.push(bar(39, endAt - 2, endAt + 2, endAt, 800));
  return b;
}

describe('volume shelf', () => {
  it('flags a close on the heavy node as on-shelf, inside value area, rank 1-ish', () => {
    const b = make(102);
    const p = shelfProfile(b, b.length - 1, 0, 'all')!;
    expect(p.onShelf).toBe(true);
    expect(p.inValueArea).toBe(true);
    expect(p.closeRank).toBeLessThanOrEqual(3);
    expect(p.poc).toBeGreaterThan(99);
    expect(p.poc).toBeLessThan(105);
    expect(p.nodes[0].pctOfPoc).toBeCloseTo(1, 6);
  });
  it('flags a close in thin air as off-shelf', () => {
    const b = make(131);
    const p = shelfProfile(b, b.length - 1, 0, 'all')!;
    expect(p.onShelf).toBe(false);
    expect(p.closeRelVolume).toBeLessThan(1);
    expect(p.inValueArea).toBe(false);
  });
  it('needs enough bars and never reads past i', () => {
    const b = make(102);
    expect(shelfProfile(b, 10, 5, 'x')).toBeNull();
    const ext = [...b, bar(40, 1, 1000, 500, 1e12)];
    expect(JSON.stringify(shelfProfile(ext, 39, 0, 'x'))).toBe(JSON.stringify(shelfProfile(b, 39, 0, 'x')));
  });
  it('volumeShelf anchors at the highest high of the lookback; too-recent peaks give no peak profile', () => {
    const b = make(102);
    expect(volumeShelf(b, b.length - 1).peak).toBeNull(); // peak (index 29) is only 11 sessions old
    const early = [bar(0, 140, 150, 145, 1000), ...make(102)];
    const s = volumeShelf(early, early.length - 1);
    expect(s.peak!.anchorDate).toBe(day(0));
    expect(s.recent).not.toBeNull();
  });
});
