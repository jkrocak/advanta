import { describe, expect, it } from 'vitest';
import { etMs, flowSession, M1, M1_MS, rthBars } from './flow.core';
import { analyze } from './flow.snapshot';
import { D, PD, ET, walk1m } from './flow.fixtures-spec';

/** Section 5 gate 3: injected pre-market and after-hours bars never reach VWAP, POC, the value area, pressure or OBs. */
const t = { symbol: 'XYZ', kind: 'stock' as const, etf: 'XLK', adv: 1, rank: 1 };

function extended(d: string, from: [number, number], to: [number, number], price: number, vol: number): M1[] {
  const out: M1[] = [];
  for (let x = etMs(d, ...from); x < etMs(d, ...to); x += M1_MS) out.push({ t: x, o: price, h: price * 1.05, l: price * 0.95, c: price * 1.02, v: vol });
  return out;
}

describe('RTH-only', () => {
  const clean = [...walk1m(PD, 80, 21), ...walk1m(D, 80, 22)];
  const noisy = [
    ...extended(PD, [4, 0], [9, 30], 300, 9e6), ...extended(PD, [16, 0], [20, 0], 1, 9e6),
    ...clean,
    ...extended(D, [4, 0], [9, 30], 300, 9e6), ...extended(D, [16, 0], [20, 0], 1, 9e6),
  ];
  for (const [label, now] of [['live at 12:07', ET(D, 12, 7)], ['after the close', ET(D, 16, 30)]] as const) {
    it(`${label}: VWAP, POC, VAH, VAL, pressure, open, OBs and the 5m bars are identical with or without extended-hours bars`, () => {
      const s = flowSession(now);
      const a = analyze(t, { bars: clean, ok: true }, s, 80);
      const b = analyze(t, { bars: noisy, ok: true }, s, 80);
      for (const k of ['vwap', 'poc', 'vah', 'val', 'buyShare', 'netDelta', 'rthOpen', 'price', 'movePct', 'gapPct'] as const) expect(b[k], k).toBe(a[k]);
      expect(b.zones).toEqual(a.zones);
      expect(b._b5).toEqual(a._b5);
      expect(b._b5prev).toEqual(a._b5prev);
      expect(a.vwap).not.toBeNull();
    });
  }
  it('early close (Dec 24): bars after 13:00 ET are not part of the session', () => {
    const d = '2026-12-24';
    const bars = [...walk1m(d, 50, 3, 210), ...extended(d, [13, 0], [16, 0], 999, 9e6)];
    expect(rthBars(bars, d)).toHaveLength(210);
    const a = analyze(t, { bars, ok: true }, flowSession(etMs(d, 14, 0)), 50);
    expect(a.price).toBeLessThan(100);
  });
});
