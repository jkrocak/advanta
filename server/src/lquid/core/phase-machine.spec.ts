import { describe, it, expect } from 'vitest';
import { ALLOWED, htfLabel, initialState, runTimeframe, stepMachine, TF_SPECS, RawRead } from './phase-machine';
import { computeIndicators } from './indicators';
import { StockPhase } from './phase-model';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2022, 0, 3) + i * 864e5).toISOString().slice(0, 10);
const bars = (n: number): Bar[] => Array.from({ length: n }, (_, k) => ({ d: day(k), o: 100 + k, h: 101 + k, l: 99 + k, c: 100 + k, v: 1000 }));
const reads = (seq: StockPhase[], b: Bar[], from = 0): RawRead[] => seq.map((p, k) => ({ d: b[from + k].d, phase: p, shelf: p === 'BASING_ON_SHELF' }));
const rep = (p: StockPhase, n: number) => Array<StockPhase>(n).fill(p);

describe('phase state machine (phase_sm@1.0.0)', () => {
  const b = bars(120);
  const ind = computeIndicators(b);

  it('needs `dwell` consecutive reads before switching (hysteresis); short flips are ignored', () => {
    const seq = [...rep('UPTREND', 10), ...rep('TOPPING', 2), ...rep('UPTREND', 5), ...rep('TOPPING', 6)];
    const r = stepMachine(initialState(), reads(seq, b), b, 0, ind, 'day', 5);
    expect(r.completed.map((x) => x.phase)).toEqual(['UNCLEAR', 'UPTREND']);
    expect(r.state.phase).toBe('TOPPING');
    // the new phase starts where its confirming run began
    expect(r.state.since).toBe(b[17].d);
  });

  it('a disallowed jump goes through UNCLEAR first', () => {
    expect(ALLOWED.DOWNTREND).not.toContain('UPTREND');
    const seq = [...rep('DOWNTREND', 8), ...rep('UPTREND', 7)];
    const r = stepMachine(initialState(), reads(seq, b), b, 0, ind, 'day', 5);
    const phases = [...r.completed.map((x) => `${x.phase}->${x.next}`)];
    expect(phases).toContain('DOWNTREND->UNCLEAR');
    expect(phases).toContain('UNCLEAR->UPTREND');
    expect(r.state.phase).toBe('UPTREND');
  });

  it('blocks carry dates, size, change and the next phase; the open block has next = null', () => {
    const seq = [...rep('DOWNTREND', 10), ...rep('BASING_ON_SHELF', 12)];
    const r = stepMachine(initialState(), reads(seq, b), b, 0, ind, 'day', 5);
    const down = r.completed.find((x) => x.phase === 'DOWNTREND')!;
    expect(down.next).toBe('BASING_ON_SHELF');
    expect(down.completed).toBe(true);
    expect(down.bars).toBeGreaterThan(0);
    expect(down.changePct).toBeCloseTo(b.find((x) => x.d === down.end)!.c / b.find((x) => x.d === down.start)!.c - 1, 9);
    expect(r.open!.phase).toBe('BASING_ON_SHELF');
    expect(r.open!.next).toBeNull();
    expect(r.open!.shelfShare).toBeGreaterThan(0.5);
  });

  it('is incremental and idempotent: two runs equal one run; re-feeding old reads changes nothing', () => {
    const seq = [...rep('UPTREND', 20), ...rep('TOPPING', 9), ...rep('DOWNTREND', 15), ...rep('BASING_ON_SHELF', 20)];
    const all = reads(seq, b);
    const one = stepMachine(initialState(), all, b, 0, ind, 'day', 5);
    const p1 = stepMachine(initialState(), all.slice(0, 30), b, 0, ind, 'day', 5);
    const p2 = stepMachine(p1.state, all.slice(30), b, 30, ind, 'day', 5);
    expect(p2.state).toEqual(one.state);
    expect([...p1.completed, ...p2.completed].map((x) => x.start)).toEqual(one.completed.map((x) => x.start));
    const again = stepMachine(one.state, all, b, 0, ind, 'day', 5);
    expect(again.completed).toHaveLength(0);
    expect(again.state).toEqual(one.state);
  });

  it('timeframes: monthly needs 36 completed months (young stocks are n/a); weekly/monthly averages per spec', () => {
    expect(TF_SPECS.week.maFast).toBe(10);
    expect(TF_SPECS.week.maSlow).toBe(40);
    expect(TF_SPECS.month.minBars).toBe(36);
    expect(TF_SPECS.day.dwell).toBe(5);
    expect(TF_SPECS.week.dwell).toBe(3);
    expect(TF_SPECS.month.dwell).toBe(2);
    const young = bars(600); // about 20 months of daily bars
    const m = runTimeframe(young, 'month');
    expect(m.available).toBe(false);
  });

  it('no look-ahead: blocks completed on a prefix of history are identical when more bars arrive', () => {
    let seed = 7, px = 50;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const walk: Bar[] = Array.from({ length: 700 }, (_, k) => {
      const o = px; px = Math.max(5, px * (1 + (rnd() - 0.49) * 0.05));
      return { d: day(k), o, h: Math.max(o, px) * 1.01, l: Math.min(o, px) * 0.99, c: px, v: 1000 + Math.floor(rnd() * 900) };
    });
    const short = runTimeframe(walk.slice(0, 560), 'day', 300);
    const long = runTimeframe(walk, 'day', 440);
    expect(short.available && long.available).toBe(true);
    if (!short.available || !long.available) return;
    const key = (x: any) => `${x.phase}|${x.start}|${x.end}|${x.next}`;
    const longKeys = new Set(long.completed.map(key));
    for (const blk of short.completed.filter((x) => x.start >= walk[300].d)) expect(longKeys.has(key(blk))).toBe(true);
  });

  it('higher-timeframe labels', () => {
    expect(htfLabel('UPTREND', 'DOWNTREND')).toBe('counter-trend rally');
    expect(htfLabel('DOWNTREND', 'UPTREND')).toBe('pullback inside a higher-timeframe uptrend');
    expect(htfLabel('EARLY_RECOVERY', 'BASING_ON_SHELF')).toBe('inside a higher-timeframe base');
    expect(htfLabel('UPTREND', null)).toBeNull();
  });
});
