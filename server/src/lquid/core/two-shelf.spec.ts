import { describe, it, expect } from 'vitest';
import { computeIndicators } from './indicators';
import { makeContext, signalAt, evaluate, TWO_SHELF_SHORT_V1, TWO_SHELF_LONG_V1, VALUE_RETURN_SHORT_V1 } from './strategies';
import { readTwoShelf, shelvesOf, stackedPairs, thinShareBetween, rowOf, TWO_SHELF_PARAMS } from './two-shelf';
import { readValueReturnShort } from './value-return';
import { volumeProfile } from './range';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const bar = (i: number, c: number, v: number, lo = c - 0.5, hi = c + 0.5): Bar => ({ d: day(i), o: c, h: hi, l: lo, c, v });
const ctx = (bars: Bar[]) => makeContext('X', bars, computeIndicators(bars), () => true);

/**
 * 64 base sessions (0..63): the LOWER shelf forms first at 96 (20 closes), a thin rise, the UPPER shelf forms at 110
 * (20 closes), price goes up above it (thin, 116), then comes back near the upper shelf (112). Then the 3-session
 * trigger window (64..66) and the signal session 67.
 */
function base(): Bar[] {
  const b: Bar[] = [];
  let i = 0;
  for (let k = 0; k < 20; k++) b.push(bar(i++, 96, 1e6));
  for (let k = 0; k < 4; k++) b.push(bar(i++, 101 + k * 2, 5e4));
  for (let k = 0; k < 20; k++) b.push(bar(i++, 110, 1e6));
  for (let k = 0; k < 10; k++) b.push(bar(i++, 116, 1e5));
  for (let k = 0; k < 10; k++) b.push(bar(i++, 112, 1e5));
  return b;
}
const I = 67;
const shortBars = (signal = 104): Bar[] => [...base(), bar(64, 110, 1e6), bar(65, 110.2, 1e6), bar(66, 110, 1e6), bar(67, signal, 1e6)];
const longBars = (signal = 99): Bar[] => [...base(), bar(64, 96.2, 1e6), bar(65, 96, 1e6), bar(66, 96.1, 1e6), bar(67, signal, 1e6)];

describe('two-shelf definitions (profile from sessions i-67 .. i-4 only)', () => {
  const b = base();
  const vp = volumeProfile(b, 24, 0.7)!;

  it('shelf = local peak row with >= 50% of the busiest; formed = 5+ of the 64 closes in or next to it', () => {
    const sh = shelvesOf(b, vp);
    const formed = sh.filter((s) => s.formed);
    expect(formed.map((s) => Math.round(s.mid))).toEqual([96, 110]);
    for (const s of sh) expect(s.vol).toBeGreaterThanOrEqual(0.5 * vp.vol[vp.pocBin]);
    // only 4 closes at a heavy level: a shelf by volume, but not formed
    const few = [...b.slice(0, 60), ...Array.from({ length: 4 }, (_, k) => bar(60 + k, 120, 8e6))];
    const vp2 = volumeProfile(few, 24, 0.7)!;
    const s120 = shelvesOf(few, vp2).find((s) => Math.abs(s.mid - 120) < 1)!;
    expect(s120).toBeDefined();
    expect(s120.closes).toBe(4);
    expect(s120.formed).toBe(false);
  });

  it('stacked pair: lower formed first, price rose above the upper after it formed, thin gap (>= half the rows thin)', () => {
    const p = stackedPairs(b, vp);
    expect(p).toHaveLength(1);
    expect(p[0].lower.timeCenter).toBeLessThan(p[0].upper.timeCenter);
    expect(p[0].gapRows).toBeGreaterThanOrEqual(1);
    expect(p[0].gapThinShare).toBeGreaterThanOrEqual(0.5);
    expect(thinShareBetween(vp, p[0].lower.row, p[0].upper.row, 0.25)).toBe(p[0].gapThinShare);
  });

  it('order in time: if the upper shelf formed first, there is no pair', () => {
    const swapped = [...b.slice(20, 44), ...b.slice(0, 20), ...b.slice(44)]; // 110 block first, then 96
    expect(stackedPairs(swapped, volumeProfile(swapped, 24, 0.7)!)).toHaveLength(0);
  });

  it('went up after the upper shelf: without a close above it afterwards, there is no pair', () => {
    const flat = b.map((x, k) => (k >= 44 ? bar(k, 105, 1e5) : x)); // after the upper shelf formed, price never closes above it
    expect(stackedPairs(flat, volumeProfile(flat, 24, 0.7)!)).toHaveLength(0);
  });

  it('thin-row rule: a gap filled with volume is not a gap', () => {
    const filled = b.map((x, k) => (k >= 20 && k < 24 ? bar(k, 103, 4e7, 97, 109) : x)); // heavy volume across the gap rows
    expect(stackedPairs(filled, volumeProfile(filled, 24, 0.7)!)).toHaveLength(0);
  });
});

describe('two_shelf_short@1.0.0', () => {
  it('fires on a punch down through the upper shelf into the gap; target the lower shelf, stop above', () => {
    const s = signalAt(ctx(shortBars()), I, TWO_SHELF_SHORT_V1);
    expect(s).not.toBeNull();
    expect(s!.strategy).toBe('two_shelf_short@1.0.0');
    expect(s!.plan!.target).toBeCloseTo(s!.plan!.shelves!.lower, 9);
    expect(s!.plan!.stop).toBeGreaterThan(110.7);
    expect((s!.plan!.stop - 104) / 104).toBeLessThanOrEqual(0.08);
    expect(s!.plan!.rewardRisk).toBeGreaterThanOrEqual(1);
    expect(s!.maxEntry).toBeNull();
  });
  it('does not fire when the close stays on the upper shelf (no punch-through)', () => {
    expect(signalAt(ctx(shortBars(110)), I, TWO_SHELF_SHORT_V1)).toBeNull();
  });
  it('no look-ahead: bars after i, or the volume of the trigger window, never change it; shelves come only from i-67 .. i-4', () => {
    const a = readTwoShelf(shortBars(), computeIndicators(shortBars()).atr14, I, 'short');
    const more = [...shortBars(), bar(68, 60, 9e9), bar(69, 200, 9e9)];
    expect(signalAt(ctx(more), I, TWO_SHELF_SHORT_V1)).toEqual(signalAt(ctx(shortBars()), I, TWO_SHELF_SHORT_V1));
    const heavy = shortBars().map((x, k) => (k >= 64 ? { ...x, v: 9e9 } : x));
    const h = readTwoShelf(heavy, computeIndicators(heavy).atr14, I, 'short');
    expect(h.pair).toEqual(a.pair);
    expect(h.profile).toEqual(a.profile);
    // ten earlier sessions in front (outside i-67 .. i-4) change nothing about the pair
    const pre = [...Array.from({ length: 10 }, (_, k) => bar(-10 + k, 300, 9e9)), ...shortBars()];
    const p = readTwoShelf(pre, computeIndicators(pre).atr14, I + 10, 'short');
    expect(p.pair).toEqual(a.pair);
  });
});

describe('two_shelf_long@1.0.0', () => {
  it('fires on a break back up out of the lower shelf into the gap; target the upper shelf', () => {
    const s = signalAt(ctx(longBars()), I, TWO_SHELF_LONG_V1);
    expect(s).not.toBeNull();
    expect(s!.plan!.target).toBeCloseTo(s!.plan!.shelves!.upper, 9);
    expect(s!.plan!.stop).toBeLessThan(95.5);
    expect((99 - s!.plan!.stop) / 99).toBeLessThanOrEqual(0.08);
    expect(s!.maxEntry!).toBeLessThan(s!.plan!.target);
  });
  it('does not fire while the close is still on the lower shelf', () => {
    expect(signalAt(ctx(longBars(96.3)), I, TWO_SHELF_LONG_V1)).toBeNull();
  });
  it('no look-ahead: bars after i never change it', () => {
    const more = [...longBars(), bar(68, 300, 9e9)];
    expect(signalAt(ctx(more), I, TWO_SHELF_LONG_V1)).toEqual(signalAt(ctx(longBars()), I, TWO_SHELF_LONG_V1));
  });
  it('the reader rows match the profile', () => {
    const b = longBars(), vp = volumeProfile(b.slice(0, 64), 24, 0.7)!;
    expect(rowOf(vp, vp.lo - 5)).toBe(0);
    expect(rowOf(vp, vp.hi + 5)).toBe(23);
    expect(TWO_SHELF_PARAMS.formedCloses).toBe(5);
  });
});

describe('value_return_short@1.0.0 (exact mirror of value_return)', () => {
  /** mirror of the long fixture: a heavy block low (POC), a block higher, quiet bars at the top; a thin push above VAH */
  function vrs(o: { signalClose?: number; pushHigh?: number; pushVol?: number } = {}): Bar[] {
    const b: Bar[] = [];
    for (let i = 0; i < 32; i++) b.push(bar(i, 90, 1e6));
    for (let i = 32; i < 60; i++) b.push(bar(i, 99, 1e6));
    for (let i = 60; i < 64; i++) b.push(bar(i, 104, 1e5));
    for (let i = 64; i < 67; i++) b.push(bar(i, 101, o.pushVol ?? 1e6, 100.5, o.pushHigh ?? 101.5));
    b.push(bar(67, o.signalClose ?? 98.5, 1e6));
    return b;
  }
  it('is frozen and mirrors the long numbers exactly', () => {
    expect(VALUE_RETURN_SHORT_V1).toMatchObject({ id: 'value_return_short', version: '1.0.0', side: 'short', rules: { profileBars: 64, bins: 24, valueArea: 0.7, thinFrac: 0.25, pushBars: 3, stopAtr: 0.5, maxStopPct: 0.08, minRewardRisk: 1.0, minPrice: 5, earningsBlackoutSessions: 5, timeStopBars: 10 }, exit: { stopLossPct: 0.08, timeStopBars: 10 } });
    expect(Object.isFrozen(VALUE_RETURN_SHORT_V1)).toBe(true);
  });
  it('fires on a thin push above VAH that closes back inside; target POC below, stop above the push high', () => {
    const s = signalAt(ctx(vrs()), I, VALUE_RETURN_SHORT_V1);
    expect(s).not.toBeNull();
    const vp = volumeProfile(vrs().slice(0, 64), 24, 0.7)!;
    expect(s!.plan!.target).toBeCloseTo(vp.poc, 9);
    expect(s!.plan!.stop).toBeGreaterThan(101.5);
    expect(s!.plan!.levels).toEqual({ poc: vp.poc, val: vp.val, vah: vp.vah });
  });
  it('does not fire when the close is not back inside value, or when the stop would be more than 8% above', () => {
    expect(signalAt(ctx(vrs({ signalClose: 101 })), I, VALUE_RETURN_SHORT_V1)).toBeNull();
    expect(signalAt(ctx(vrs({ pushHigh: 115 })), I, VALUE_RETURN_SHORT_V1)).toBeNull();
  });
  it("no look-ahead: the push cannot shape its own value; bars after i change nothing; session i's high is ignored", () => {
    const a = readValueReturnShort(vrs(), computeIndicators(vrs()).atr14, I);
    const heavy = vrs({ pushVol: 5e7 });
    expect(readValueReturnShort(heavy, computeIndicators(heavy).atr14, I).profile).toEqual(a.profile);
    expect(signalAt(ctx([...vrs(), bar(68, 300, 9e9)]), I, VALUE_RETURN_SHORT_V1)).toEqual(signalAt(ctx(vrs()), I, VALUE_RETURN_SHORT_V1));
    const hiI = vrs(); hiI[I] = { ...hiI[I], h: 130 };
    expect(readValueReturnShort(hiI, computeIndicators(hiI).atr14, I).pushIdx).toEqual(a.pushIdx);
    expect(evaluate(ctx(vrs()), I, VALUE_RETURN_SHORT_V1).extra.side).toBe('short');
  });
});
