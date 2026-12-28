/**
 * LQ-17: the charts' liquidity map (client/src/lib/liquidity.ts, display only) uses the Flow view's order-block and swing
 * rules on daily, weekly and monthly bars. This proves the two give the same zones on the same bars. Test only: the
 * server build excludes spec files, and nothing in trading imports either module.
 */
import { describe, expect, it } from 'vitest';
import { orderBlocks, type B5 } from './flow.core';
import { orderBlocks as chartOrderBlocks } from '../../../../client/src/lib/liquidity';

const bars = [
  [100, 101, 99, 100.5], [100.5, 103, 100, 102.5], [102.5, 105, 102, 104], [104, 104.5, 101, 101.5], [101.5, 102, 100, 101],
  [101, 101.5, 99.5, 100], [100, 106, 100, 105.8], [105.8, 108, 105, 107.5], [107.5, 109, 106, 108], [108, 109.5, 107, 109],
  [109, 109.2, 104, 104.5], [104.5, 105, 99, 99.2], [99.2, 100, 96, 96.5], [96.5, 98, 95.5, 97.8], [97.8, 103, 97.5, 102.6],
].map(([o, h, l, c]) => ({ o, h, l, c, v: 1000 }));

describe('liquidity map parity with the Flow view (LQ-17)', () => {
  it('finds the same order blocks, sides, edges and states', () => {
    const b5: B5[] = bars.map((x, i) => ({ t: i * 300_000, end: (i + 1) * 300_000, ...x, n: 5, s: 'one' }));
    const flow = orderBlocks(b5).zones.map((z) => [z.side, z.low, z.high, z.state]);
    const chart = chartOrderBlocks(bars).map((z) => [z.side, z.low, z.high, z.state]);
    expect(flow.length).toBeGreaterThan(0);
    expect(chart).toEqual(flow);
  });
});
