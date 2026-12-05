import { describe, expect, it } from 'vitest';
import { PaperService, CONTROL_IDS } from './paper.service';

/* minimal in-memory mongoose stand-in for PaperService.portfolio() */
const get = (d: any, k: string) => k.split('.').reduce((a, p) => a?.[p], d);
const matchVal = (x: any, v: any) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).every(([op, w]: [string, any]) => (op === '$in' ? w.includes(x) : op === '$ne' ? x !== w : false)) : x === v);
const matches = (d: any, q: any = {}) => Object.entries(q).every(([k, v]) => matchVal(get(d, k), v));
function model(docs: any[] = []) {
  const chain = (arr: any[], single: boolean): any => ({
    sort: () => chain(arr, single),
    limit: (n: number) => chain(arr.slice(0, n), single),
    lean: async () => structuredClone(single ? arr[0] ?? null : arr),
  });
  return { docs, find: (q: any) => chain(docs.filter((d) => matches(d, q)), false), findOne: (q: any) => chain(docs.filter((d) => matches(d, q)), true), aggregate: async () => [], countDocuments: async () => 0 };
}

const CTRL = CONTROL_IDS.includes('random_4h') ? 'random_4h' : CONTROL_IDS[0];
function paperWith(controls: boolean) {
  const accounts = model([
    { name: 'portfolio', cash: 9000, hwm: 10500, startingEquity: 10000, startedOn: '2026-11-01', lastProcessedDate: '2026-12-03' },
    { name: CTRL, cash: 900, hwm: 1000, startingEquity: 1000, startedOn: '2026-11-01' },
  ]);
  const positions = model([
    { account: 'portfolio', symbol: 'AAA', strategyId: 'trend', status: 'open', entryDate: '2026-12-01', entry: 100, shares: 10, lastClose: 104, mark: 106, markAt: '2026-12-04', markAtTs: new Date('2026-12-04T17:24:56Z'), state: { stop: 92 } },
    ...(controls ? [{ account: CTRL, symbol: 'ADP', strategyId: CTRL, status: 'open', entryDate: '2026-12-02 13:30', entry: 300, shares: 3, lastClose: 305, mark: 310, markAt: '2026-12-04', markAtTs: new Date('2026-12-04T17:24:56Z'), state: { stop: 276 } }] : []),
  ]);
  const orders = model([{ account: 'portfolio', status: 'pending', symbol: 'BBB', strategyId: 'trend', reserved: { cost: 500 } }]);
  const analysis: any = { contextSeries: async () => null };
  return new PaperService(analysis, {} as any, {} as any, accounts as any, positions as any, orders as any, model() as any, model() as any);
}

describe('PaperService.portfolio(): the retired random controls never appear as trades', () => {
  it('controlOpen stays empty even when frozen control positions exist; they are not in open or the totals', async () => {
    const pf: any = await paperWith(true).portfolio();
    expect(pf.open.map((p: any) => p.symbol)).toEqual(['AAA']);
    expect(pf.controlOpen).toEqual([]);
    expect(pf.controls.every((c: any) => c.retired === true)).toBe(true);
  });

  it('portfolio equity, cash, invested, reserved, openRisk, today and sleeves are unchanged by control opens', async () => {
    const a: any = await paperWith(false).portfolio();
    const b: any = await paperWith(true).portfolio();
    expect(a.controlOpen).toEqual([]);
    for (const k of ['equity', 'cash', 'invested', 'cashPct', 'reserved', 'returnPct', 'hwm', 'drawdown', 'openRisk', 'openRiskPct', 'today', 'sleeves', 'open', 'session']) expect(b[k]).toEqual(a[k]);
  });
});
