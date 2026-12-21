import { describe, expect, it } from 'vitest';
import { B5, flowSession, M1, M1_MS, orderBlocks, rthBars, rthOpenMs, to5m, Zone } from './flow.core';
import { analyze } from './flow.snapshot';
import { D, PD, ET, walk1m, walk5m, series } from './flow.fixtures-spec';

/**
 * Section 5 gate 2: bar-by-bar replay proves zero repainting. For every prefix of closed bars, every zone seen so far must
 * still exist with the same side, bounds, OB candle and confirmedAt; states only move forward (untested -> held -> broken,
 * or untested -> broken); confirmedAt is a bar close at or before the replay point and after the OB candle (never backdated).
 */
const RANK: Record<Zone['state'], number> = { untested: 0, held: 1, broken: 2 };
const ident = (z: Zone) => ({ id: z.id, side: z.side, low: z.low, high: z.high, obT: z.obT, confirmedAt: z.confirmedAt });

function replayCheck(bars: B5[]) {
  const seen = new Map<string, { id: ReturnType<typeof ident>; rank: number; heldAt: number | null; brokenAt: number | null }>();
  let total = 0;
  for (let n = 1; n <= bars.length; n++) {
    const zs = orderBlocks(bars.slice(0, n)).zones;
    const upTo = bars[n - 1].end;
    for (const z of zs) {
      expect(z.confirmedAt).toBeLessThanOrEqual(upTo);
      expect(z.confirmedAt).toBeGreaterThan(z.obT + 5 * 60_000 - 1); // after the OB candle closed
      expect(bars.some((b) => b.end === z.confirmedAt)).toBe(true);
      const prev = seen.get(z.id);
      if (prev) {
        expect(ident(z)).toEqual(prev.id);
        expect(RANK[z.state]).toBeGreaterThanOrEqual(prev.rank);
        if (prev.heldAt != null) expect(z.heldAt).toBe(prev.heldAt);
        if (prev.brokenAt != null) expect(z.brokenAt).toBe(prev.brokenAt);
      }
      seen.set(z.id, { id: ident(z), rank: RANK[z.state], heldAt: z.heldAt, brokenAt: z.brokenAt });
    }
    for (const id of seen.keys()) expect(zs.some((z) => z.id === id)).toBe(true); // nothing disappears
    total = zs.length;
  }
  return { zones: total, seen };
}

describe('bar-by-bar replay: zero repainting', () => {
  it('two sessions of seeded 5m bars (several seeds): no zone ever moves, shrinks, re-dates or disappears; states go one way', () => {
    let zones = 0, held = 0, broken = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const bars = [...walk5m(PD, 100, seed), ...walk5m(D, 100, seed + 100)];
      const r = replayCheck(bars);
      zones += r.zones;
      for (const v of r.seen.values()) { if (v.heldAt) held++; if (v.brokenAt) broken++; }
    }
    // the fixtures must actually exercise the machine
    expect(zones).toBeGreaterThan(5);
    expect(held).toBeGreaterThan(0);
    expect(broken).toBeGreaterThan(0);
  });

  it('end to end through the session clock: a snapshot at every minute keeps every zone it already showed, unchanged', () => {
    const bars: M1[] = [...walk1m(PD, 50, 11, 390, 0.003), ...walk1m(D, 50, 12, 390, 0.003)];
    const t = { symbol: 'XYZ', kind: 'stock' as const, etf: 'XLK', adv: 1, rank: 1 };
    const seen = new Map<string, any>();
    let maxZones = 0;
    for (let now = ET(D, 9, 30); now <= ET(D, 16, 5); now += M1_MS) {
      const s = flowSession(now);
      const a = analyze(t, { bars: bars.filter((b) => b.t + M1_MS <= now), ok: true }, s, undefined); // the feed only has bars that exist by then
      for (const z of a.zones) {
        expect(z.confirmedAt).toBeLessThanOrEqual(s.cut);
        const p = seen.get(z.id);
        if (p) { expect(ident(z)).toEqual(p.id); expect(RANK[z.state]).toBeGreaterThanOrEqual(p.rank); }
        seen.set(z.id, { id: ident(z), rank: RANK[z.state] });
      }
      maxZones = Math.max(maxZones, a.zones.length);
    }
    expect(maxZones).toBeGreaterThan(0);
  });
});

describe('forming bars never confirm or flip a zone', () => {
  // the BASE setup from flow.core.spec as 1m bars: each 5m bar = 5 identical-path minutes (o -> c), its high and low inside
  const BASE: [number, number, number, number][] = [
    [100, 101, 99.5, 100.5], [100.5, 102, 100.2, 101.5], [101.5, 103, 101, 102], [102, 102.5, 101, 101.2], [101.2, 101.8, 100.4, 100.8],
    [100.8, 101.0, 100.0, 100.2], [100.2, 101.8, 100.1, 101.6], [101.6, 103.6, 101.5, 103.4], [103.4, 103.5, 99.0, 99.5],
  ];
  const minutes = (rows: [number, number, number, number][]): M1[] =>
    rows.flatMap(([o, h, l, c], k) => {
      const t0 = rthOpenMs(D) + k * 300_000;
      const path = [o, h, l, (h + l) / 2, c];
      return path.slice(0, 5).map((p, i) => {
        const oo = i === 0 ? o : path[i - 1];
        return { t: t0 + i * M1_MS, o: oo, h: Math.max(oo, p, i === 1 ? h : -Infinity), l: Math.min(oo, p, i === 2 ? l : Infinity), c: p, v: 100 };
      });
    });
  const m = minutes(BASE);
  it('the 1m fixtures rebuild the 5m bars exactly', () => {
    expect(to5m(m, D).map((b) => [b.o, b.h, b.l, b.c])).toEqual(BASE);
  });
  it('mid-bar the confirming 5m bar is still forming: no zone; once it closes the zone appears with that close as confirmedAt', () => {
    const conf = rthOpenMs(D) + 8 * 300_000; // end of k7
    const midway = conf - 2 * M1_MS; // three minutes into k7, price already above the swing high
    const early = orderBlocks(to5m(rthBars(m, D, midway), D, midway)).zones;
    expect(early.filter((z) => z.side === 'bull')).toHaveLength(0);
    const after = orderBlocks(to5m(rthBars(m, D, conf), D, conf)).zones.filter((z) => z.side === 'bull');
    expect(after).toHaveLength(1);
    expect(after[0].confirmedAt).toBe(conf);
  });
  it('a forming bar trading through the zone does not break it; only its close (once closed) does', () => {
    const end8 = rthOpenMs(D) + 9 * 300_000;
    const forming = end8 - M1_MS; // 4 minutes into k8: its low (99.0) is already under the zone
    const z1 = orderBlocks(to5m(rthBars(m, D, forming), D, forming)).zones.find((z) => z.side === 'bull')!;
    expect(z1.state).toBe('untested');
    const z2 = orderBlocks(to5m(rthBars(m, D, end8), D, end8)).zones.find((z) => z.side === 'bull')!;
    expect(z2.state).toBe('broken');
  });
  it('wicks alone never break: a closed bar wicking far below the zone and closing inside it holds', () => {
    const rows = [...BASE.slice(0, 8), [103.4, 103.5, 95.0, 100.01]] as [number, number, number, number][];
    expect(orderBlocks(series(D, rows)).zones.find((z) => z.side === 'bull')!.state).toBe('held');
  });
});
