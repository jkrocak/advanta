import { describe, it, expect } from 'vitest';
import { BenchTrade, BENCH_EQUITY, fillBench, stepBench } from './bench';
import { IBS_REVERSION_V1, TURTLE_V1 } from './strategies';
import { Bar } from './types';

const COST = 0.0005;
const bar = (d: string, o: number, h: number, l: number, c: number): Bar => ({ d, o, h, l, c, v: 1e6 });

describe('bench ledger mechanics', () => {
  it('sizes by the strategy risk rule on its own $10,000 book (0.5% risk, 5% cap), ignoring any portfolio', () => {
    const dec = fillBench({ symbol: 'X' }, IBS_REVERSION_V1, 100, COST);
    expect(dec.kind).toBe('fill');
    if (dec.kind !== 'fill') return;
    // risk $50 over an ~8% stop = 6 shares; 5% cap = $500 = 4 shares: the cap binds
    expect(dec.shares).toBe(4);
    expect(dec.shares * dec.entry).toBeLessThanOrEqual(BENCH_EQUITY * 0.05 + 1e-6);
  });
  it('a stop out closes at -1R (plus costs) and records R and P&L', () => {
    const dec = fillBench({ symbol: 'X' }, IBS_REVERSION_V1, 100, COST);
    if (dec.kind !== 'fill') throw new Error('fill');
    const t: BenchTrade = { status: 'open', strategyId: 'ibs_reversion', entry: dec.entry, shares: dec.shares, state: dec.st, partials: [], entryDate: '2026-12-10' };
    expect(stepBench(t, bar('2026-12-10', 100, 101, 99, 100), false, IBS_REVERSION_V1, '2026-12-10', COST, true)).toBe(false);
    expect(stepBench(t, bar('2026-12-11', 99, 99.5, 90, 91), false, IBS_REVERSION_V1, '2026-12-11', COST)).toBe(true);
    expect(t.status).toBe('closed');
    expect(t.exitReason).toBe('stop');
    expect(t.r!).toBeLessThan(-0.9);
    expect(t.pnl!).toBeLessThan(0);
  });
  it('a signal exit fills at the next open', () => {
    const dec = fillBench({ symbol: 'X' }, IBS_REVERSION_V1, 100, COST);
    if (dec.kind !== 'fill') throw new Error('fill');
    const t: BenchTrade = { status: 'open', strategyId: 'ibs_reversion', entry: dec.entry, shares: dec.shares, state: dec.st, partials: [], entryDate: '2026-12-10' };
    expect(stepBench(t, bar('2026-12-10', 100, 103, 100, 102.9), true, IBS_REVERSION_V1, '2026-12-10', COST, true)).toBe(false);
    expect(stepBench(t, bar('2026-12-11', 104, 105, 103, 104), false, IBS_REVERSION_V1, '2026-12-11', COST)).toBe(true);
    expect(t.exitReason).toBe('signal');
    expect(t.r!).toBeGreaterThan(0);
  });
  it('a managed (turtle) trade carries its 2N stop and closes on a stop with R against the initial risk', () => {
    const o = { symbol: 'X', plan: { stop: 96, target: NaN, atr: 2, rewardRisk: NaN } };
    const dec = fillBench(o, TURTLE_V1, 100, COST);
    if (dec.kind !== 'fill') throw new Error('fill');
    const t: BenchTrade = { status: 'open', strategyId: 'turtle_breakout', entry: dec.entry, shares: dec.shares, state: dec.st, partials: [], entryDate: '2026-12-10' };
    stepBench(t, bar('2026-12-10', 100, 101, 99, 100), false, TURTLE_V1, '2026-12-10', COST, true);
    expect(stepBench(t, bar('2026-12-11', 98, 98.5, 94, 95), false, TURTLE_V1, '2026-12-11', COST)).toBe(true);
    expect(t.exitReason).toBe('stop');
    expect(t.r!).toBeLessThan(-0.9);
    expect(t.r!).toBeGreaterThan(-1.3);
  });
  it('drops a managed signal with no stop plan and one that opens through the stop', () => {
    expect(fillBench({ symbol: 'X' }, TURTLE_V1, 100, COST).kind).toBe('drop');
    expect(fillBench({ symbol: 'X', plan: { stop: 101, target: NaN, atr: 2, rewardRisk: NaN } }, TURTLE_V1, 100, COST).kind).toBe('drop');
  });
});
