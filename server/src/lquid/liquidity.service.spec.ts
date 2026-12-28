import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { LiquidityService } from './liquidity.service';
import { Bar } from './core/types';

/** in-memory stand-ins for the models the service uses */
function fakes(settingMode?: string) {
  const reads: any[] = [];
  const lean = (v: any) => ({ lean: async () => v });
  const readsModel: any = {
    findOne: (q: any) => lean(reads.find((r) => r.key === q.key) ?? null),
    create: async (doc: any) => { if (reads.some((r) => r.key === doc.key)) throw new Error('E11000 duplicate key'); reads.push(doc); return doc; },
  };
  const settings: any = { findOne: () => lean(settingMode ? { mode: settingMode } : null), updateOne: async () => ({}) };
  const bars: any = { find: () => ({ lean: async () => [] }) };
  const positions: any = {};
  const data: any = { getBars: async () => series(600) };
  return { reads, svc: new LiquidityService(readsModel, settings, bars, positions, data) };
}
function series(n: number): Bar[] {
  const out: Bar[] = [];
  let c = 100;
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.parse('2024-01-01T12:00:00Z') + i * 864e5).toISOString().slice(0, 10), o = c;
    c *= 1 + 0.01 * Math.sin(i * 0.7);
    out.push({ d, o, h: Math.max(o, c) * 1.005, l: Math.min(o, c) * 0.995, c, v: 1e6 });
  }
  return out;
}
const args = { account: 'portfolio', strategyId: 'trend_pullback', symbol: 'X', signalDate: '2025-08-01', refPrice: 100, asOfMs: Date.parse('2025-08-02') };

describe('LiquidityService (LQ-18)', () => {
  afterEach(() => { delete process.env.LQUID_LIQUIDITY; });

  it('shadow: records the reading once, marked not enforced', async () => {
    const { svc, reads } = fakes();
    const a = await svc.record({ ...args, daily: series(600) });
    expect(a?.mode).toBe('shadow');
    expect(a?.enforced).toBe(false);
    expect(['pass', 'caution', 'would_veto']).toContain(a?.verdict);
    const b = await svc.record({ ...args, daily: series(600) });
    expect(reads.length).toBe(1); // idempotent: a re-run gets the logged reading
    expect(b).toEqual(a);
  });

  it('off (in the app or the env) records nothing and returns null', async () => {
    expect(await fakes('off').svc.record(args)).toBeNull();
    process.env.LQUID_LIQUIDITY = 'off';
    const { svc, reads } = fakes('shadow'); // off wins over shadow
    expect(await svc.record(args)).toBeNull();
    expect(reads.length).toBe(0);
  });

  it('never throws: a failure comes back as a note', async () => {
    const { svc } = fakes();
    (svc as any).data = { getBars: async () => { throw new Error('no data'); } };
    const r = await svc.record(args);
    expect(r?.error).toBe('no data');
    expect(r?.enforced).toBe(false);
  });

  it('the callers only add it to the record-only context: no status, size or veto comes from it', () => {
    for (const f of ['paper.service.ts', 'intraday.service.ts']) {
      const code = readFileSync(`${__dirname}/${f}`, 'utf8');
      const uses = code.split('\n').filter((l) => /\bliq\b|liquidity\./.test(l) && !l.trim().startsWith('//'));
      expect(uses.length).toBeGreaterThan(0);
      for (const l of uses) expect(l).not.toMatch(/status|shares|veto|continue|statusReason|size/i);
    }
  });
});
