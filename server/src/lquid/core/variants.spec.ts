import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeArms, pairsAt, statFor, VARIANTS_RULES, Arms } from './variants';
import { Bar } from './types';

const days = (n: number, start = '2026-11-02') => { const out: string[] = []; const t = new Date(start + 'T12:00:00Z'); while (out.length < n) { const wd = t.getUTCDay(); if (wd && wd !== 6) out.push(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() + 1); } return out; };
/** closes: array of [open, high, low, close] per session */
const mk = (rows: number[][]): Bar[] => days(rows.length).map((d, i) => ({ d, o: rows[i][0], h: rows[i][1], l: rows[i][2], c: rows[i][3], v: 1e6 }));
const flat = (n: number, p = 100) => Array.from({ length: n }, () => [p, p + 1, p - 1, p]);

describe('variants_v1: arms', () => {
  it('daily: take buys at the next open and every arm is measured to the same end date', () => {
    const rows = [...flat(5), [100, 101, 99, 100] /*signal day idx5*/, [100, 103, 99, 102] /*idx6: entry at open 100*/, [102, 104, 101, 104], [104, 105, 103, 105], [105, 106, 104, 106], [106, 107, 105, 107]];
    const bars = mk(rows);
    const a = computeArms({ kind: 'daily', signalDate: bars[5].d, refPrice: 100, mult: 0.5, bars, cleared: [] });
    expect(a.take.status).toBe('in');
    expect(a.take.entryDate).toBe(bars[6].d);
    expect(a.take.entryPrice).toBe(100);
    expect(a.take.ret[1]).toBeCloseTo(0.02, 6); // close of the entry day
    expect(a.take.ret[3]).toBeCloseTo(0.05, 6);
    expect(a.take.ret[5]).toBeCloseTo(0.07, 6);
    expect(a.take.ret[10]).toBeNull(); // not matured
    expect(a.skeptic.ret[5]).toBeCloseTo(0.035, 6); // x0.5
    // wait: idx6 closes 102 > prior high 101 -> price trigger at idx6, buys idx7 open 102
    expect(a.wait).toMatchObject({ status: 'entered', trigger: 'price', entryDate: bars[7].d, entryPrice: 102 });
    expect(a.wait.ret[1]).toBe(0); // not in the market yet at the end of take's session 1
    expect(a.wait.ret[3]).toBeCloseTo(105 / 102 - 1, 6);
  });

  it('a veto scores 0 on the skeptic arm; a real fill price beats the bar open', () => {
    const bars = mk([...flat(5), ...flat(8)]);
    const a = computeArms({ kind: 'daily', signalDate: bars[4].d, refPrice: 100, mult: 0, fillPrice: 99, fillDate: bars[5].d, bars, cleared: [] });
    expect(a.take.entryPrice).toBe(99);
    expect(a.skeptic.ret[1]).toBe(0);
  });

  it('wait: no trigger inside the window = expired, nothing bought, scores 0', () => {
    // falling every day after the signal: never closes above the prior high
    const falling = Array.from({ length: 8 }, (_, i) => [99 - i, 99 - i, 97 - i, 98 - i]);
    const bars = mk([...flat(5), ...falling]);
    const a = computeArms({ kind: 'daily', signalDate: bars[4].d, refPrice: 100, mult: 1, bars, cleared: [false, false, false, false, false] });
    expect(a.wait.status).toBe('expired');
    expect(a.wait.entryPrice).toBeNull();
    expect(a.wait.ret[3]).toBe(0);
    expect(a.take.ret[3]!).toBeLessThan(0);
  });

  it('wait: the skeptic re-run clearing triggers it; still waiting inside the window; triggered with no entry bar yet', () => {
    const falling = Array.from({ length: 3 }, (_, i) => [99 - i, 99 - i, 97 - i, 98 - i]);
    let bars = mk([...flat(5), ...falling]);
    let a = computeArms({ kind: 'daily', signalDate: bars[4].d, refPrice: 100, mult: 1, bars, cleared: [false, false, false, null, null] });
    expect(a.wait.status).toBe('waiting');
    expect(a.wait.sessionsLeft).toBe(2);
    a = computeArms({ kind: 'daily', signalDate: bars[4].d, refPrice: 100, mult: 1, bars, cleared: [false, false, true, null, null] });
    expect(a.wait).toMatchObject({ status: 'buy_next_open', trigger: 'cleared' });
  });

  it('intraday: the signal day is the first live session, the decision session is the day before', () => {
    const bars = mk([...flat(6), [100, 102, 99, 101], [101, 103, 100, 102], [102, 103, 101, 103]]);
    const a = computeArms({ kind: 'intraday', signalDate: bars[6].d, refPrice: 100.5, mult: 1, bars, cleared: [] });
    expect(a.take.entryDate).toBe(bars[6].d);
    expect(a.take.entryPrice).toBe(100.5);
    expect(a.take.ret[1]).toBeCloseTo(101 / 100.5 - 1, 6);
  });

  it("intraday orders carry 'YYYY-MM-DD HH:MM' as the signal date: the same arms", () => {
    const bars = mk([...flat(6), [100, 102, 99, 101], [101, 103, 100, 102], [102, 103, 101, 103]]);
    const a = computeArms({ kind: 'intraday', signalDate: `${bars[6].d} 09:30`, refPrice: 100.5, fillDate: bars[6].d, fillPrice: 100.5, mult: 1, bars, cleared: [] });
    expect(a.take.status).toBe('in');
    expect(a.take.ret[1]).toBeCloseTo(101 / 100.5 - 1, 6);
  });

  it('look-ahead: adding later bars never changes the arms already decided', () => {
    const rows = [...flat(5), [100, 101, 99, 100], [100, 103, 99, 102], [102, 104, 101, 104], [104, 105, 103, 105], [105, 106, 104, 106]];
    const short = mk(rows);
    const long = mk([...rows, [106, 107, 105, 107], [107, 108, 106, 108], [108, 109, 107, 109]]);
    const A = computeArms({ kind: 'daily', signalDate: short[5].d, refPrice: 100, mult: 1, bars: short, cleared: [] });
    const B = computeArms({ kind: 'daily', signalDate: short[5].d, refPrice: 100, mult: 1, bars: long, cleared: [] });
    expect(B.take.ret[1]).toBe(A.take.ret[1]);
    expect(B.take.ret[3]).toBe(A.take.ret[3]);
    expect(B.wait).toMatchObject({ trigger: A.wait.trigger, entryDate: A.wait.entryDate, entryPrice: A.wait.entryPrice });
  });
});

describe('variants_v1: evidence rule', () => {
  const rows = (n: number, edge: number): { arms: Arms }[] => Array.from({ length: n }, (_, i) => {
    const t = Math.sin(i * 1.3) * 0.03;
    const ret = (x: number) => ({ 1: x, 3: x, 5: x, 10: x }) as any;
    return { arms: { take: { status: 'in', entryDate: 'x', entryPrice: 1, ret: ret(t), last: t }, wait: { status: 'entered', trigger: 'price', triggerDate: 'x', entryDate: 'x', entryPrice: 1, sessionsLeft: 0, ret: ret(t + edge + Math.cos(i) * 0.002) }, skeptic: { ret: ret(t * 0.5) } } as Arms };
  });
  it('collecting until the sample is big enough; then candidate / worse / no clear edge', () => {
    expect(statFor(pairsAt(rows(10, 0.02), 'wait', 5)).status).toBe('collecting');
    expect(statFor(pairsAt(rows(VARIANTS_RULES.minSample, 0.02), 'wait', 5)).status).toBe('candidate');
    expect(statFor(pairsAt(rows(VARIANTS_RULES.minSample, -0.02), 'wait', 5)).status).toBe('worse');
    expect(statFor(pairsAt(rows(VARIANTS_RULES.minSample, 0), 'wait', 5)).status).toBe('no clear edge');
    expect(statFor(pairsAt(rows(VARIANTS_RULES.minSample, 0.02), 'wait', 3), 3).status).toBe('collecting'); // only the primary horizon decides
  });
});

describe('variants: read-only and isolated', () => {
  const dir = join(__dirname, '..');
  it('no write calls, no trading-engine imports, explicit Nest tokens', () => {
    const files = ['core/variants.ts', 'variants.service.ts', 'variants.controller.ts'].map((f) => readFileSync(join(dir, f), 'utf8'));
    const src = files.join('\n');
    expect(src).not.toMatch(/\.(create|save|updateOne|updateMany|deleteOne|deleteMany|insertMany|findOneAndUpdate|bulkWrite)\(/);
    expect(src).not.toMatch(/from '[^']*(paper\.service|intraday\.service|ladder-engine|open-fill|\/portfolio|\/strategies|openfill\.service)'/);
    expect(files[1]).toContain('@Inject(SkepticService)');
    expect(files[1]).toContain('@Inject(LquidDataService)');
  });
});
