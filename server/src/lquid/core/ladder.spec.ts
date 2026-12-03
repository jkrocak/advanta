import { describe, it, expect } from 'vitest';
import { derive4h, dueKey, hourBarEnd, IBar, ladderShares, parseYahooHourly, hash01 } from './intraday';
import { controlOrders, LAccount, LadderRules, stepAccount } from './ladder-engine';

// 2026-12-01 is a Tuesday; 09:30 ET = 14:30 UTC (EST)
const T0 = Date.UTC(2026, 11, 1, 14, 30);
const H = 3600e3;
const starts = [0, 1, 2, 3, 4, 5, 6].map((k) => T0 + k * H); // 09:30 … 15:30
const hb = (t: number, o: number, h: number, l: number, c: number, s = '2026-12-01'): IBar => {
  const et = new Date(t - 5 * H);
  return { d: `${s} ${String(et.getUTCHours()).padStart(2, '0')}:${String(et.getUTCMinutes()).padStart(2, '0')}`, s, t, o, h, l, c, v: 100 };
};
const R: LadderRules = { startingEquity: 10000, riskPerTrade: 0.0025, maxPositionPct: 0.15, minCashReserve: 0.2, maxOpenRisk: 0.04, maxEntriesPerDay: 10, maxEntriesPerStockPerDay: 2, drawdownPause: 0.1, costPerSide: 0.0005, staleMs: 4 * 24 * H };
const plan = { partialFrac: 0.5, trailAtrMult: 3, timeStopBars: 15, maxBars: 40 };
const acct = (): LAccount => ({ name: 't', cash: 10000, hwm: 10000, paused: false, lastT: 0, lastDate: '', positions: [], orders: [], entries: {}, ledger: [], equity: {}, log: [] });
const one = (s: string, bar: IBar) => new Map([[s, { bar, i: 0 }]]);

describe('intraday bars', () => {
  it('1h bars end on the hour, the 15:30 bar at 16:00', () => {
    expect(hourBarEnd(starts[0]) - starts[0]).toBe(H);
    expect(hourBarEnd(starts[6]) - starts[6]).toBe(H / 2);
  });
  it('parses Yahoo 60m data, keeps the regular session, drops the bar still forming', () => {
    const ts = [T0 - H, ...starts].map((t) => t / 1000); // 08:30 pre-market + 7 session bars
    const q = { open: ts.map(() => 10), high: ts.map(() => 11), low: ts.map(() => 9), close: ts.map(() => 10.5), volume: ts.map(() => 5) };
    const json = { chart: { result: [{ timestamp: ts, indicators: { quote: [q] } }] } };
    const now = starts[3] + H + 60e3; // 13:31: the 12:30 bar ended 1 min ago (< 2 min delay)
    const bars = parseYahooHourly(json, now);
    expect(bars.map((b) => b.d.slice(11))).toEqual(['09:30', '10:30', '11:30']);
    expect(parseYahooHourly(json, starts[6] + H).length).toBe(7);
  });
  it('4h bars: 09:30–13:30 and 13:30–16:00, only when complete', () => {
    const h1 = starts.map((t, k) => hb(t, 10 + k, 11 + k, 9 + k, 10.5 + k));
    const h4 = derive4h(h1);
    expect(h4.map((b) => b.d.slice(11))).toEqual(['09:30', '13:30']);
    expect(h4[0]).toMatchObject({ o: 10, h: 14, l: 9, c: 13.5, v: 400 });
    expect(h4[1]).toMatchObject({ o: 14, h: 17, l: 13, c: 16.5, v: 300 });
    expect(derive4h(h1.slice(0, 6)).length).toBe(1); // afternoon block still open
  });
});

describe('market-hours loop', () => {
  it('is due 2 minutes after each 1h bar end, keyed by that boundary; idle before 10:32 ET and at weekends', () => {
    expect(dueKey(new Date(Date.UTC(2026, 11, 1, 15, 31)))).toBeNull(); // 10:31 ET
    expect(dueKey(new Date(Date.UTC(2026, 11, 1, 15, 32)))).toBe('2026-12-01 10:30');
    expect(dueKey(new Date(Date.UTC(2026, 11, 1, 21, 1)))).toBe('2026-12-01 15:30'); // 16:01 ET: the 16:00 end is not 2 min old yet
    expect(dueKey(new Date(Date.UTC(2026, 11, 1, 21, 2)))).toBe('2026-12-01 16:00');
    expect(dueKey(new Date(Date.UTC(2026, 11, 5, 16, 0)))).toBeNull(); // Saturday
  });
});

describe('ladder sizing (§2)', () => {
  it('risk budget, 15% cap, cash reserve and total open risk; the smallest wins', () => {
    expect(ladderShares({ equity: 10000, cash: 10000, entry: 100, stop: 98, riskPerTrade: 0.0025, maxPositionPct: 0.15, minCashReserve: 0.2, openRisk: 0, maxOpenRisk: 0.04 })).toEqual({ shares: 12, binding: 'risk per trade' });
    expect(ladderShares({ equity: 10000, cash: 10000, entry: 100, stop: 99.8, riskPerTrade: 0.0025, maxPositionPct: 0.15, minCashReserve: 0.2, openRisk: 0, maxOpenRisk: 0.04 }).binding).toBe('15% per stock');
    expect(ladderShares({ equity: 10000, cash: 2500, entry: 100, stop: 98, riskPerTrade: 0.0025, maxPositionPct: 0.15, minCashReserve: 0.2, openRisk: 0, maxOpenRisk: 0.04 })).toEqual({ shares: 5, binding: 'cash reserve' });
    expect(ladderShares({ equity: 10000, cash: 10000, entry: 100, stop: 98, riskPerTrade: 0.0025, maxPositionPct: 0.15, minCashReserve: 0.2, openRisk: 390, maxOpenRisk: 0.04 })).toEqual({ shares: 5, binding: 'total open risk' });
  });
});

describe('ladder fill model', () => {
  const sig = (stop = 95, target: number | null = 110) => (s: string, bar: IBar) => ({ symbol: s, signalDate: bar.d, signalT: bar.t, refPrice: bar.c, maxEntry: null, score: 1, plan: { stop, target, atr: 2, rewardRisk: 2 }, notes: [] });
  it('a signal on bar T never fills on T; it fills at the next bar open + cost', () => {
    const a = acct();
    const b0 = hb(starts[0], 100, 101, 99, 100);
    const orders = stepAccount(a, b0.t, one('X', b0), R, plan, sig());
    expect(orders).toHaveLength(1);
    a.orders.push(...orders.map((o) => ({ ...o, status: 'pending' as const })));
    expect(a.positions).toHaveLength(0);
    const b1 = hb(starts[1], 101, 102, 100, 101);
    stepAccount(a, b1.t, one('X', b1), R, plan, null);
    expect(a.positions[0].entry).toBeCloseTo(101 * 1.0005, 9);
    expect(a.positions[0].entryDate).toBe(b1.d);
  });
  it('stop wins when one bar touches both stop and target; a gap below the stop fills at the open', () => {
    const a = acct();
    a.orders.push({ symbol: 'X', signalDate: 'x', signalT: starts[0], refPrice: 100, maxEntry: null, score: 1, plan: { stop: 95, target: 110, atr: 2, rewardRisk: 2 }, notes: [], status: 'pending' });
    stepAccount(a, starts[1], one('X', hb(starts[1], 100, 100.5, 99.5, 100)), R, plan, null);
    stepAccount(a, starts[2], one('X', hb(starts[2], 100, 112, 94, 100)), R, plan, null);
    expect(a.positions[0]).toMatchObject({ status: 'closed', exitReason: 'stop' });
    expect(a.positions[0].finalExit).toBeCloseTo(95 * 0.9995, 9);
    const g = acct();
    g.orders.push({ symbol: 'X', signalDate: 'x', signalT: starts[0], refPrice: 100, maxEntry: null, score: 1, plan: { stop: 95, target: 110, atr: 2, rewardRisk: 2 }, notes: [], status: 'pending' });
    stepAccount(g, starts[1], one('X', hb(starts[1], 100, 100.5, 99.5, 100)), R, plan, null);
    stepAccount(g, starts[2], one('X', hb(starts[2], 90, 91, 89, 90)), R, plan, null);
    expect(g.positions[0].finalExit).toBeCloseTo(90 * 0.9995, 9);
  });
  it('cancels stale orders and enforces the daily entry cap', () => {
    const a = acct();
    a.orders.push({ symbol: 'X', signalDate: 'x', signalT: starts[0] - 5 * 24 * H, refPrice: 100, maxEntry: null, score: 1, plan: { stop: 95, target: 110, atr: 2, rewardRisk: 2 }, notes: [], status: 'pending' });
    stepAccount(a, starts[1], one('X', hb(starts[1], 100, 101, 99, 100)), R, plan, null);
    expect(a.orders[0]).toMatchObject({ status: 'cancelled' });
    const c = acct();
    c.entries['2026-12-01'] = { total: 10, bySym: {} };
    c.orders.push({ symbol: 'Y', signalDate: 'x', signalT: starts[0], refPrice: 100, maxEntry: null, score: 1, plan: { stop: 95, target: 110, atr: 2, rewardRisk: 2 }, notes: [], status: 'pending' });
    stepAccount(c, starts[1], one('Y', hb(starts[1], 100, 101, 99, 100)), R, plan, null);
    expect(c.orders[0].statusReason).toContain('daily entry cap');
  });
});

describe('random-entry control', () => {
  it('is deterministic, matches the leader geometry, and never repeats a stock at one timestamp', () => {
    const bars = new Map(['A', 'B', 'C', 'D'].map((s, k) => [s, { bar: hb(starts[2], 50 + k, 51 + k, 49 + k, 50 + k), i: 100 }]));
    const leader = [
      { symbol: 'A', signalDate: 'a', signalT: starts[2], refPrice: 100, maxEntry: 103, score: 2, plan: { stop: 96, target: 108, atr: 2, rewardRisk: 2 }, notes: [] },
      { symbol: 'B', signalDate: 'b', signalT: starts[2], refPrice: 100, maxEntry: null, score: 1, plan: { stop: 98, target: null, atr: 2, rewardRisk: 2 }, notes: [] },
    ];
    const x = controlOrders('ctl', starts[2], leader, bars, () => 1.5);
    expect(controlOrders('ctl', starts[2], leader, bars, () => 1.5)).toEqual(x);
    expect(new Set(x.map((o) => o.symbol)).size).toBe(2);
    const c = x[0].refPrice;
    expect(x[0].plan.stop / c).toBeCloseTo(0.96, 9);
    expect(x[0].plan.target! / c).toBeCloseTo(1.08, 9);
    expect(x[0].maxEntry! / c).toBeCloseTo(1.03, 9);
    expect(x[1].plan.target).toBeNull();
    expect(hash01('a')).not.toBe(hash01('b'));
  });
  it('shared portfolio hook: the portfolio sizes the entry; no room is recorded as skipped with its reason', () => {
    const order = () => ({ symbol: 'X', signalDate: 'x', signalT: starts[0], refPrice: 100, maxEntry: null, score: 1, plan: { stop: 95, target: 110, atr: 2, rewardRisk: 2 }, notes: [], status: 'pending' as const });
    const a = acct();
    a.orders.push(order());
    stepAccount(a, starts[1], one('X', hb(starts[1], 100, 101, 99, 100)), R, plan, null, { size: () => ({ shares: 3, binding: 'position cap' }) });
    expect(a.positions[0].shares).toBe(3);
    expect(a.cash).toBeCloseTo(10000 - 3 * 100 * 1.0005, 6);
    expect(a.equity).toEqual({}); // no per-sleeve equity or drawdown rule: the portfolio does that
    const b = acct();
    b.orders.push(order());
    stepAccount(b, starts[1], one('X', hb(starts[1], 100, 101, 99, 100)), R, plan, null, { size: () => ({ shares: 0, binding: 'intraday cap', skip: 'intraday cap (15% for all 1h / 4h sleeves)' }) });
    expect(b.orders[0]).toMatchObject({ status: 'skipped', statusReason: 'intraday cap (15% for all 1h / 4h sleeves)' });
    expect(b.positions).toHaveLength(0);
  });
});
