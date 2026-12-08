import { describe, expect, it } from 'vitest';
import { skipTrail } from './skiptrail';

describe('skipTrail (what cap-skipped signals did afterwards, display only)', () => {
  const bars = new Map([
    ['AAPL', [{ d: '2026-12-04', o: 99, c: 100 }, { d: '2026-12-07', o: 100, c: 98 }, { d: '2026-12-08', o: 98, c: 102 }]],
    ['AON', [{ d: '2026-12-07', o: 50, c: 49 }, { d: '2026-12-08', o: 49, c: 45 }]],
    ['NOOPEN', [{ d: '2026-12-07', c: 20 }, { d: '2026-12-08', c: 21 }]],
  ]);
  it('measures from the skip day open to the latest close, cap skips in the window only', () => {
    const t = skipTrail([
      { day: '2026-12-07', symbol: 'AAPL', sleeve: 'pullback_rsi2', cap: 'open risk cap' },
      { day: '2026-12-07', symbol: 'AON', cap: 'open risk cap' },
      { day: '2026-12-07', symbol: 'NOOPEN', cap: 'sleeve full' },
      { day: '2026-12-07', symbol: 'MISSING', cap: 'open risk cap' },
      { day: '2026-12-07', symbol: 'AAPL', cap: null },
      { day: '2026-11-30', symbol: 'AAPL', cap: 'open risk cap' },
    ], bars, '2026-12-01');
    expect(t.n).toBe(3);
    expect(t.rows.map((r) => r.symbol)).toEqual(['NOOPEN', 'AAPL', 'AON']);
    expect(t.rows[1]).toMatchObject({ from: 100, last: 102, lastDay: '2026-12-08', sleeve: 'pullback_rsi2' });
    expect(t.rows[1].pct).toBeCloseTo(0.02);
    expect(t.rows[0].pct).toBeCloseTo(0.05); // no open stored: falls back to the close
    expect([t.up, t.down]).toEqual([2, 1]);
    expect(t.avgPct).toBeCloseTo((0.05 + 0.02 - 0.1) / 3);
  });
  it('is empty without a window or bars', () => {
    expect(skipTrail([{ day: '2026-12-07', symbol: 'AAPL', cap: 'open risk cap' }], bars, null)).toEqual({ n: 0, up: 0, down: 0, avgPct: null, rows: [] });
    expect(skipTrail([], new Map(), '2026-12-01').avgPct).toBeNull();
  });
});
