import { describe, it, expect } from 'vitest';
import { contextSnapshot, marketSnapshot, stockSnapshot, upTo, CONTEXT_SNAPSHOT_VERSION } from './context-snapshot';
import { computeIndicators } from './indicators';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2022, 0, 3) + i * 864e5).toISOString().slice(0, 10);
const mk = (closes: number[]): Bar[] => closes.map((c, k) => ({ d: day(k), o: c, h: c * 1.01, l: c * 0.99, c, v: 1000 + (k % 7) * 100 }));

describe('ctx_v1 context snapshot (record only)', () => {
  const up = mk(Array.from({ length: 320 }, (_, k) => 50 + k * 0.3 + 2 * Math.sin(k / 4)));
  const ind = computeIndicators(up);

  it('stock part: phase, checks, shelf and channel as of bar i', () => {
    const s = stockSnapshot(up, ind, up.length - 1)!;
    expect(s.date).toBe(up[up.length - 1].d);
    expect(s.phase).toBe('UPTREND');
    expect(s.checks.stack).toBe(true);
    expect(s.shelf).not.toBeNull();
    expect(typeof s.shelf!.confident).toBe('boolean');
    expect(stockSnapshot(up, ind, 9999)).toBeNull();
  });

  it('no look-ahead: a snapshot at i is identical whether or not later bars exist', () => {
    const i = 280;
    const cut = up.slice(0, i + 1);
    expect(stockSnapshot(cut, computeIndicators(cut), i)).toEqual(stockSnapshot(up, ind, i));
    expect(upTo(up, up[i].d)).toHaveLength(i + 1);
    expect(upTo(up, '1999-01-01')).toHaveLength(0);
  });

  it('market part: arrows as of d, breadth from rows, alignment verdict', () => {
    const vix = mk(Array.from({ length: 320 }, () => 15));
    const rows = [
      { aboveSma200: true, stage: 'UPTREND' },
      { aboveSma200: true, stage: 'UPTREND' },
      { aboveSma200: false, stage: 'DOWNTREND' },
      { aboveSma200: null, stage: null },
    ];
    const m = marketSnapshot(up[up.length - 1].d, up, up, vix, rows);
    expect(m.arrows.spy).toBe('up');
    expect(m.arrows.vix).toBe('up');
    expect(m.above200).toBeCloseTo(66.67, 1);
    expect(m.phaseMix).toEqual({ UPTREND: 2, DOWNTREND: 1 });
    expect(['steady breeze up', 'leaning up']).toContain(m.alignment);
    // an early date only sees bars up to that date
    expect(marketSnapshot(up[100].d, up, up, vix, []).arrows.spy).toBe('n/a');
  });

  it('wraps with a version tag and extra fields', () => {
    const c = contextSnapshot(null, null, { event: 'signal' });
    expect(c).toEqual({ v: CONTEXT_SNAPSHOT_VERSION, stock: null, market: null, event: 'signal' });
  });
});
