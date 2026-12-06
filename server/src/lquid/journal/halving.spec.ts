import { describe, expect, it } from 'vitest';
import { addDaysUtc, cyclePosition, estimate, journalHalving, PAST_HALVINGS, pastCycles, tagsFor } from './halving.core';
import { HalvingService } from './halving.service';

const T = (d: string) => Date.parse(d + 'T00:00:00Z') / 1000;

describe('halving tracker core (watch only)', () => {
  it('estimates block 1,050,000 from the tip and the average block time', () => {
    // 2016 blocks in exactly 14 days = 600 s; 1,050,000 − 1,048,000 = 2000 blocks = 13.89 days
    const e = estimate({ height: 1_048_000, time: T('2028-04-01') }, { height: 1_048_000 - 2016, time: T('2028-04-01') - 2016 * 600 });
    expect(e.avgBlockSec).toBe(600);
    expect(e.blocksLeft).toBe(2000);
    expect(e.date).toBe('2028-04-14');
    expect(e.entryDate).toBe(addDaysUtc('2028-04-14', -500));
    expect(e.exitDate).toBe(addDaysUtc('2028-04-14', 500));
    expect(() => estimate({ height: 5, time: 10 }, { height: 6, time: 1 })).toThrow();
  });
  it('places a day in the cycle', () => {
    const p = cyclePosition('2026-12-05', '2028-04-14');
    expect(p.last.date).toBe('2024-04-20');
    expect(p.sinceLast).toBe(959);
    expect(p.phase).toBe('in-500-before'); // 2028-04-14 − 500 d = 2026-12-01
    expect(p.daysToEntry).toBe(-4);
    expect(cyclePosition('2026-12-05', '2028-05-14').phase).toBe('before-window');
    expect(cyclePosition('2025-01-01', '2028-05-14').phase).toBe('after-halving-500');
  });
  it('past cycles: says when the data does not cover a mark instead of guessing', () => {
    const bars = [];
    for (let d = '2014-09-17'; d <= '2026-12-04'; d = addDaysUtc(d, 1)) bars.push({ d, c: 100 + bars.length });
    const r = pastCycles(bars, '2026-12-05');
    expect(r[0].entry).toBeNull();
    expect(r[0].why).toMatch(/not covered/);
    expect(r[1].entryDate).toBe('2015-02-25'); // 2016-07-09 − 500 d: inside Yahoo's history
    expect(r[1].entry?.d).toBe('2015-02-25');
    expect(r[1].entryToExit).toBeGreaterThan(0);
    expect(r[3].exitDate).toBe('2025-09-02');
    expect(r.map((x) => x.halving)).toEqual(PAST_HALVINGS.map((h) => h.date));
  });
  it('tags halving days and the ±500-day marks', () => {
    expect(tagsFor('2024-04-20', null)).toEqual(['halving']);
    expect(tagsFor('2025-09-02', null)).toEqual(['halving +500 d']);
    expect(tagsFor('2022-12-07', null)).toEqual(['halving −500 d']);
    expect(tagsFor(addDaysUtc('2028-04-14', -500), '2028-04-14')).toEqual(['halving −500 d (estimated)']);
    expect(tagsFor('2026-12-05', '2028-04-14')).toEqual([]);
    expect(journalHalving('2026-12-05', { date: '2028-04-14', entryDate: '2026-12-01', exitDate: '2029-08-27', tipHeight: 1, avgBlockSec: 600 }, '2026-12-06').watchOnly).toBe(true);
  });
});

describe('halving job sources', () => {
  it('falls back to blockstream when mempool.space fails, and stores one estimate per date', async () => {
    const sets: any[] = [];
    const model: any = { updateOne: async (q: any, u: any) => { sets.push([q, u]); return { matchedCount: 0, modifiedCount: 0 }; }, findOne: () => ({ lean: async () => null }), find: () => ({ lean: async () => [] }) };
    const s = new HalvingService(model, model);
    s.gapMs = 0;
    s.fetchBtc = async () => { throw new Error('offline in test'); };
    const hash = (h: number) => h.toString(16).padStart(64, '0');
    const time = (h: number) => 1_700_000_000 + (h - 978_000) * 600;
    s.get = async (url: string) => {
      if (url.startsWith('https://mempool.space')) throw Object.assign(new Error('x'), { response: { status: 503 } });
      if (url.endsWith('/blocks/tip/height')) return '980016';
      const m = url.match(/block-height\/(\d+)$/); if (m) return hash(+m[1]);
      const b = url.match(/block\/([0-9a-f]{64})$/); if (b) { const h = parseInt(b[1], 16); return JSON.stringify({ height: h, timestamp: PAST_HALVINGS.find((x) => x.height === h) ? T(PAST_HALVINGS.find((x) => x.height === h)!.date) + 600 : time(h) }); }
      throw new Error('unexpected ' + url);
    };
    const r = await s.run('2026-12-06');
    expect(r.summary.src).toBe('blockstream.info');
    expect(r.summary.srcErrors[0]).toMatch(/mempool.space: HTTP 503/);
    const est = sets.find(([q]) => q.key === 'estimate:2026-12-06');
    expect(est[1].$set.est.avgBlockSec).toBe(600);
    expect(est[1].$set.est.blocksLeft).toBe(1_050_000 - 980_016);
    const ver = sets.find(([q]) => q.key === 'verify');
    expect(ver[1].$set.verified.every((v: any) => v.ok)).toBe(true);
    expect(r.summary.btc).toMatch(/failed: offline/);
  });
});
