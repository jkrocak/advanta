import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { alignmentOf, LIQ_READ_RULES, liquidityVerdict, LiqTfRead, readLiquidity, readTimeframe } from './liquidity-read';
import { Bar } from './types';

/** a deterministic daily series: a steady trend with a small wiggle, from 2020-01-02 */
function series(n: number, drift: number, start = 100): Bar[] {
  const out: Bar[] = [];
  let c = start;
  const t0 = Date.parse('2020-01-02T12:00:00Z');
  for (let i = 0, k = 0; out.length < n; k++) {
    const d = new Date(t0 + k * 864e5);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const o = c;
    c = c * (1 + drift + 0.012 * Math.sin(i * 0.9));
    out.push({ d: d.toISOString().slice(0, 10), o, h: Math.max(o, c) * 1.006, l: Math.min(o, c) * 0.994, c, v: 1e6 * (1 + 0.3 * Math.cos(i)) });
    i++;
  }
  return out;
}
const ok = (direction: 'up' | 'down' | 'flat'): LiqTfRead => ({ tf: 'day', status: 'ok', bars: 100, direction });

describe('liquidity_read@1.0.0 (LQ-18)', () => {
  it('reads every daily-based timeframe separately, monthly and weekly from completed periods only', () => {
    const r = readLiquidity({ symbol: 'X', asOfMs: Date.parse('2030-01-01'), daily: series(1400, 0.0008) });
    expect(r.v).toBe(LIQ_READ_RULES.version);
    for (const tf of ['month', 'week', 'day'] as const) expect(r.tfs[tf]?.status).toBe('ok');
    expect(r.tfs['4h']).toBeUndefined(); // no 1h bars: no intraday timeframes
    expect(r.tfs.week!.bars).toBe(LIQ_READ_RULES.window.week);
    expect(['pass', 'caution', 'would_veto']).toContain(r.verdict);
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it('is deterministic: the same bars give the same reading', () => {
    const d = series(900, -0.001);
    const a = readLiquidity({ symbol: 'X', asOfMs: 1e13, daily: d }), b = readLiquidity({ symbol: 'X', asOfMs: 1e13, daily: d.map((x) => ({ ...x })) });
    expect(b).toEqual(a);
  });

  it('each rule scores on its own: VWAP below in a fall, above in a rise; the untaken highs of a fall draw up', () => {
    const dn = readTimeframe('day', series(300, -0.004)), up = readTimeframe('day', series(300, 0.004));
    expect(dn.parts!.vwap).toBe(-1);
    expect(up.parts!.vwap).toBe(1);
    expect(dn.above!).toBeGreaterThan(dn.below!); // a falling stock leaves its highs untaken above it
    expect(dn.score).toBe(dn.parts!.pull + dn.parts!.vwap + dn.parts!.ob);
  });

  it('reads 1h and 4h only from bars that ended before the decision', () => {
    const h1: any[] = [];
    let c = 50;
    for (let day = 0; day < 40; day++) {
      const s = new Date(Date.parse('2026-11-02T00:00:00Z') + day * 864e5).toISOString().slice(0, 10);
      ['09:30', '10:30', '11:30', '12:30', '13:30', '14:30', '15:30'].forEach((hm, k) => {
        const t = Date.parse(`${s}T${hm}:00-05:00`), o = c; c *= 1 + 0.002 * Math.sin(day * 7 + k);
        h1.push({ t, d: `${s} ${hm}`, s, o, h: Math.max(o, c) * 1.002, l: Math.min(o, c) * 0.998, c, v: 1000 + k });
      });
    }
    const asOf = h1[150].t; // mid-run: bars from 150 on have not ended
    const r = readLiquidity({ symbol: 'X', asOfMs: asOf, daily: series(300, 0), h1 });
    expect(r.tfs['1h']?.status).toBe('ok');
    expect(r.tfs['1h']!.last).toBe(h1[149].d);
    expect(r.tfs['4h']?.status).toBe('ok');
    expect(r.tfs['4h']!.last! < h1[150].d).toBe(true);
  });

  it('too few bars is said, not guessed', () => {
    expect(readTimeframe('month', series(5, 0)).status).toBe('not enough bars');
    expect(readTimeframe('month', []).status).toBe('no bars');
    const v = liquidityVerdict({ day: ok('up') });
    expect(v.verdict).toBe('caution'); // one readable timeframe is not enough to judge
  });

  it('the verdict: both groups down is would-veto, one group down is caution, otherwise pass', () => {
    const m = (h: 'up' | 'down' | 'flat', l: 'up' | 'down' | 'flat') => liquidityVerdict({ month: { ...ok(h), tf: 'month' }, week: { ...ok(h), tf: 'week' }, day: ok(l) });
    expect(m('down', 'down').verdict).toBe('would_veto');
    expect(m('down', 'up').verdict).toBe('caution');
    expect(m('up', 'down').verdict).toBe('caution');
    expect(m('up', 'up').verdict).toBe('pass');
    expect(m('flat', 'up').verdict).toBe('pass');
    expect(m('down', 'down').alignment).toBe('aligned_down');
    expect(alignmentOf('up', 'down')).toBe('conflict');
    expect(alignmentOf('flat', 'up')).toBe('mixed');
    expect(alignmentOf(null, 'up')).toBe('unknown');
  });

  it('is measurement only: no randomness, no I/O, nothing about orders, shares or the Flow view', () => {
    const code = readFileSync(__dirname + '/liquidity-read.ts', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/Math\.random|hash01|Date\.now|shares|capShares|flow|mongoose|fetch\(/i);
  });
});
