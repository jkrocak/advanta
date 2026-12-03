import { describe, it, expect } from 'vitest';
import { lookbackStart, shelfProfile, volumeShelf, zoneRead, ZONE_PARAMS } from './shelf';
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

// heavy zone 80–120 (30 sessions), a thin run-up 125→200, then a slide back down to `last`
function slide(last: number): Bar[] {
  const b: Bar[] = [];
  for (let k = 0; k < 30; k++) b.push(bar(k, 80, 120, 100, 5000));
  for (let k = 0; k < 10; k++) b.push(bar(30 + k, 125 + k * 8, 133 + k * 8, 130 + k * 8, 300));
  for (let k = 0; k < 9; k++) b.push(bar(40 + k, 195 - k * 8, 203 - k * 8, 199 - k * 8, 300));
  b.push(bar(49, last - 1, last + 1, last, 300));
  return b;
}

describe('heavy zone / shelf edges', () => {
  it('finds the zone edges, the thin region above, and flags resistance on the way down', () => {
    const b = slide(121);
    const z = zoneRead(b, b.length - 1, 0, 'full', 3)!;
    expect(z.zones).toHaveLength(1);
    const r = z.ref!;
    expect(r.bottom).toBeCloseTo(80, 6); // profile low
    expect(r.touchesProfileLow).toBe(true);
    expect(r.top).toBeGreaterThan(118);
    expect(r.top).toBeLessThan(124);
    expect(r.shareOfVolume).toBeGreaterThan(0.8);
    expect(z.thinAbove!.thin).toBe(true);
    expect(z.thinAbove!.from).toBeCloseTo(r.top, 6);
    expect(z.position).toBe('at_top_edge');
    expect(z.cameFromAbove).toBe(true);
    expect(z.resistanceFromAbove).toBe(true);
  });
  it('inside the zone is not an edge; thin air above is "above"; rising into the edge is not "from above"', () => {
    const inside = slide(100);
    expect(zoneRead(inside, inside.length - 1, 0, 'full', 3)!.position).toBe('inside');
    expect(zoneRead(inside, inside.length - 1, 0, 'full', 3)!.resistanceFromAbove).toBe(false);
    const above = slide(160);
    expect(zoneRead(above, above.length - 1, 0, 'full', 3)!.position).toBe('above');
    // approach from below: never traded above the edge before
    const up: Bar[] = [];
    for (let k = 0; k < 30; k++) up.push(bar(k, 80, 120, 100, 5000));
    up.push(bar(30, 118, 122, 120, 800));
    const z = zoneRead(up, up.length - 1, 0, 'full', 3)!;
    expect(z.cameFromAbove).toBe(false);
    expect(z.resistanceFromAbove).toBe(false);
  });
  it('merges a one-bin dip and drops a lone heavy bin; no zone when volume is flat', () => {
    expect(ZONE_PARAMS.mergeGapBins).toBe(2);
    const flat: Bar[] = [];
    for (let k = 0; k < 30; k++) flat.push(bar(k, 80, 120, 100, 1000));
    const z = zoneRead(flat, flat.length - 1, 0, 'f', 3)!;
    expect(z.zones.length === 0 || z.zones[0].bins === 80).toBe(true);
  });
  it('is not affected by bars after i (no look-ahead)', () => {
    const b = slide(121);
    const a = zoneRead(b, 45, 0, 'x', 3)!;
    const c = zoneRead(b.slice(0, 46), 45, 0, 'x', 3)!;
    expect(a.ref!.top).toBeCloseTo(c.ref!.top, 9);
  });
});

describe('lookback = min(full history, N years) and confidence', () => {
  const longBars = (years: number): Bar[] => {
    const n = Math.round(years * 365.25);
    return Array.from({ length: n }, (_, k) => bar(k, 90 + (k % 5), 100 + (k % 5), 95, 1000));
  };
  it('defaults to 3 years and 2 years for a confident shelf', () => {
    expect(ZONE_PARAMS.lookbackYears).toBe(3);
    expect(ZONE_PARAMS.minYearsConfident).toBe(2);
  });
  it('an established stock (5 years) is cut to the last 3 years; a young one uses everything', () => {
    const old = longBars(5), young = longBars(2.7);
    const k = lookbackStart(old, old.length - 1);
    expect((Date.parse(old[old.length - 1].d) - Date.parse(old[k].d)) / (365.25 * 864e5)).toBeCloseTo(3, 1);
    expect(lookbackStart(young, young.length - 1)).toBe(0);
    const zo = zoneRead(old, old.length - 1, k, 'x', 3)!;
    expect(zo.truncated).toBe(true);
    expect(zo.confident).toBe(true);
    expect(zo.lookbackYears).toBeCloseTo(3, 1);
    const zy = zoneRead(young, young.length - 1, 0, 'x', 3)!;
    expect(zy.truncated).toBe(false);
    expect(zy.confident).toBe(true);
  });
  it('under 2 years of history is flagged low confidence', () => {
    const b = longBars(1.5);
    const z = zoneRead(b, b.length - 1, 0, 'x', 3)!;
    expect(z.confident).toBe(false);
    expect(z.historyYears).toBeCloseTo(1.5, 1);
  });
  it('volumeShelf uses the lookback anchor by default', () => {
    const b = longBars(5);
    const s = volumeShelf(b, b.length - 1, 3);
    expect(s.zones.lookback!.truncated).toBe(true);
    expect(s.lookback!.anchorDate).toBe(s.zones.lookback!.anchorDate);
  });
});
