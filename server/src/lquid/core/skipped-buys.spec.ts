import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare, judge, measure, Outcome, reasonOf, SKIPPED_BUYS_RULES, skipSession, statOf } from './skipped-buys';
import { stopOf } from '../skipped-buys.service';
import { skipText } from './portfolio';
import { Bar } from './types';

const days = (n: number, start = '2026-12-01') => { const out: string[] = []; const t = new Date(start + 'T12:00:00Z'); while (out.length < n) { const wd = t.getUTCDay(); if (wd && wd !== 6) out.push(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() + 1); } return out; };
/** rows: [open, high, low, close] per session */
const mk = (rows: number[][]): Bar[] => days(rows.length).map((d, i) => ({ d, o: rows[i][0], h: rows[i][1], l: rows[i][2], c: rows[i][3], v: 1e6 }));
const flat = (n: number, p = 100) => Array.from({ length: n }, () => [p, p + 1, p - 1, p]);
/** a rising series: open/close step up by 1 each session */
const rising = (n: number, p = 100) => Array.from({ length: n }, (_, i) => [p + i, p + i + 1, p + i - 0.5, p + i + 1]);

describe('skipped buys: one buy', () => {
  it('enters at the open of the skip session plus cost and reads the close 1, 5 and 10 sessions later', () => {
    const bars = mk(rising(14));
    const m = measure({ id: 'a', strategyId: 's', symbol: 'X', day: bars[1].d, entry: null, stop: { pct: 0.05 } }, bars, 0.001);
    expect(m.entry).toBeCloseTo(101 * 1.001, 9);
    expect(m.price[1]).toBe(bars[2].c);
    expect(m.price[5]).toBe(bars[6].c);
    expect(m.price[10]).toBe(bars[11].c);
    expect(m.ret[5]).toBeCloseTo(bars[6].c / (101 * 1.001) - 1, 9);
    expect(m.stop).toBeCloseTo(101 * 1.001 * 0.95, 9);
    expect(m.stopState).toBe('clear'); // 10 sessions and no low under the stop
  });

  it('a real fill price is used as the entry; a plan stop touched by a low is hit on that day', () => {
    const rows = [...flat(3), [100, 101, 99, 100], [99, 100, 93, 95], ...flat(8, 95)];
    const bars = mk(rows);
    const m = measure({ id: 'b', strategyId: 's', symbol: 'X', day: bars[3].d, entry: 100.2, stop: { price: 94 } }, bars);
    expect(m.entry).toBe(100.2);
    expect(m.stopState).toBe('hit');
    expect(m.stopDay).toBe(bars[4].d);
  });

  it('not enough sessions yet: later horizons are null and an untouched stop stays open', () => {
    const bars = mk(flat(4));
    const m = measure({ id: 'c', strategyId: 's', symbol: 'X', day: bars[1].d, entry: null, stop: { pct: 0.1 } }, bars);
    expect(m.ret[1]).toBeCloseTo(0, 9);
    expect(m.ret[5]).toBeNull();
    expect(m.ret[10]).toBeNull();
    expect(m.stopState).toBe('open');
  });

  it('a skip day with no bar yet measures nothing; no stop is reported as none', () => {
    const bars = mk(flat(4));
    const m = measure({ id: 'd', strategyId: 's', symbol: 'X', day: '2027-01-04', entry: null, stop: null }, bars);
    expect(m.entry).toBeNull();
    expect(m.ret[1]).toBeNull();
    expect(m.stopState).toBe('pending'); // not measured yet, so it counts in no stop figure
    const n = measure({ id: 'd2', strategyId: 's', symbol: 'X', day: bars[1].d, entry: null, stop: null }, bars);
    expect(n.stopState).toBe('none');
  });

  it('intraday buys enter at the signal price plus cost, not the open', () => {
    const bars = mk(flat(8));
    const m = measure({ id: 'e', strategyId: 'range_1h', symbol: 'X', day: bars[2].d, entry: null, intradayPrice: 98, stop: { price: 96 } }, bars, 0.001);
    expect(m.entry).toBeCloseTo(98 * 1.001, 9);
  });

  it('the cipher rail caps a wide plan stop from the entry', () => {
    const bars = mk(flat(14));
    const m = measure({ id: 'f', strategyId: 'cipher', symbol: 'X', day: bars[1].d, entry: 100, stop: { price: 80, railPct: 0.08 } }, bars);
    expect(m.stop).toBeCloseTo(92, 9);
  });

  it('look-ahead: more bars never change a result already measured', () => {
    const short = mk(rising(8));
    const long = mk(rising(16));
    const a = measure({ id: 'g', strategyId: 's', symbol: 'X', day: short[1].d, entry: null, stop: { pct: 0.05 } }, short);
    const b = measure({ id: 'g', strategyId: 's', symbol: 'X', day: short[1].d, entry: null, stop: { pct: 0.05 } }, long);
    expect(b.ret[1]).toBe(a.ret[1]);
    expect(b.ret[5]).toBe(a.ret[5]);
  });
});

describe('skipped buys: reasons and skip session', () => {
  it('maps every stored cap wording to its group', () => {
    expect(reasonOf(skipText('sleeve full'))).toBe('sleeve');
    expect(reasonOf(skipText('open risk cap'))).toBe('risk');
    expect(reasonOf(skipText('cash floor'))).toBe('cash');
    expect(reasonOf(skipText('stock cap'))).toBe('stock');
    expect(reasonOf(skipText('intraday cap'))).toBe('intraday');
    expect(reasonOf(skipText('portfolio paused'))).toBe('paused');
    expect(reasonOf('portfolio paused (drawdown rule)')).toBe('paused');
    expect(reasonOf(skipText('position cap'))).toBe('other');
    expect(reasonOf('selection tilt: score 0.40 is under the 0.55 ...')).toBe('other');
    expect(reasonOf(undefined)).toBe('other');
  });

  it('the skip session is the fill date, else the settled ET date, never before the signal', () => {
    expect(skipSession({ fillDate: '2026-12-08', signalDate: '2026-12-05' }, '2026-12-09')).toBe('2026-12-08');
    expect(skipSession({ signalDate: '2026-12-05' }, '2026-12-08')).toBe('2026-12-08');
    expect(skipSession({ signalDate: '2026-12-08 10:30' }, '2026-12-08')).toBe('2026-12-08');
    expect(skipSession({ signalDate: '2026-12-08' }, null)).toBe('2026-12-08');
  });

  it('the stop comes from the plan, else the strategy fixed stop, else none', () => {
    expect(stopOf({ strategyId: 'double7_pullback', plan: { stop: 90 } })).toEqual({ price: 90 });
    expect(stopOf({ strategyId: 'nope' })).toBeNull();
  });
});

describe('skipped buys: roll-up and the too-few rule', () => {
  const out = (id: string, day: string, r5: number | null, stopState: Outcome['stopState'] = 'clear'): Outcome =>
    ({ id, strategyId: 's', symbol: id, day, reason: '', entry: 100, stop: 95, price: {}, ret: { 1: r5, 5: r5, 10: null }, stopState, stopDay: null });

  it('counts, means, share up and stop rate (hit so far of every buy measured with a stop)', () => {
    const s = statOf([out('a', 'd1', 0.02, 'hit'), out('b', 'd1', -0.01), out('c', 'd2', null, 'open'), out('d', 'd3', null, 'pending'), out('e', 'd3', null, 'none')]);
    expect(s.n).toBe(5);
    expect(s.perH[5].n).toBe(2);
    expect(s.perH[5].mean).toBeCloseTo(0.005, 9);
    expect(s.perH[5].up).toBe(0.5);
    expect(s.stops).toMatchObject({ measured: 3, hit: 1, clear: 1, open: 1, none: 1 });
    expect(s.stops.rate).toBeCloseTo(1 / 3, 9);
  });

  it('compares only with the buys that filled on the days the group skipped on', () => {
    const c = compare([out('a', 'd1', 0.03), out('b', 'd2', 0.01)], [out('f1', 'd1', 0.01), out('f2', 'd2', 0.03), out('f3', 'd9', 0.5)]);
    expect(c.days).toBe(2);
    expect(c.filled.n).toBe(2); // d9 is not one of the skip days
    expect(c.diff[5]).toBeCloseTo(0, 9);
  });

  it('says plainly when there are too few, and only reads once both sides have enough', () => {
    const need = SKIPPED_BUYS_RULES.minSample;
    const many = (n: number, r: number, p: string) => Array.from({ length: n }, (_, i) => out(`${p}${i}`, 'd1', r));
    const few = compare(many(need - 1, 0.02, 's'), many(need, 0.01, 'f'));
    expect(few.judgement.enough).toBe(false);
    expect(few.judgement.text).toMatch(/^Too few to judge: 19 of the 20 skipped buys/);
    const fewFilled = compare(many(need, 0.02, 's'), many(3, 0.01, 'f'));
    expect(fewFilled.judgement.enough).toBe(false);
    expect(fewFilled.judgement.text).toMatch(/only 3 of the 20 filled buys/);
    const ok = compare(many(need, 0.02, 's'), many(need, 0.01, 'f'));
    expect(ok.judgement).toMatchObject({ enough: true });
    expect(ok.judgement.text).toBe('Enough to read: after 5 sessions the skipped buys averaged +2.00% and the buys that filled on the same days +1.00%.');
    expect(judge(statOf([]), statOf([])).enough).toBe(false);
  });
});

describe('skipped buys: read-only and isolated', () => {
  const dir = join(__dirname, '..');
  it('no write calls and no trading-engine imports', () => {
    const files = ['core/skipped-buys.ts', 'skipped-buys.service.ts', 'skipped-buys.controller.ts'].map((f) => readFileSync(join(dir, f), 'utf8'));
    const src = files.join('\n');
    expect(src).not.toMatch(/\.(create|save|updateOne|updateMany|deleteOne|deleteMany|insertMany|findOneAndUpdate|findByIdAndUpdate|replaceOne|bulkWrite)\(/);
    expect(src).not.toMatch(/from '[^']*(paper\.service|intraday\.service|ladder-engine|open-fill|openfill\.service|session\.service|alab-channel)'/);
    expect(src).not.toMatch(/@(Post|Put|Patch|Delete)\(/);
    expect(files[1]).toContain('@Inject(LquidDataService)');
  });
});
