import { describe, it, expect } from 'vitest';
import { computeIndicators } from './indicators';
import { evaluate, makeContext, StrategyConfig, SignalContext, VALUE_RETURN_V1, VALUE_RETURN_SHORT_V1, TWO_SHELF_SHORT_V1, TWO_SHELF_LONG_V1, TURTLE_V1, HIGH52_V1 } from './strategies';
import { frozenBefore, guardStep, isArmed, isLive, liveEvaluate, postFillBar, LIVE } from './live';
import { fillBench, stepBench, BenchTrade } from './bench';
import { LIVE_CANDIDATES, ALL_DAILY } from '../lquid.config';
import { walk } from './golden/bench-long-trace';
import { IBar } from './intraday';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const bar = (i: number, c: number, v: number, lo = c - 0.5, hi = c + 0.5): Bar => ({ d: day(i), o: c, h: hi, l: lo, c, v });
const liveFor = (parentId: string) => LIVE_CANDIDATES.find((c) => c.parent === parentId)!;

/** 1.0.0 on the real bars up to i, with ATR at i replaced by ATR at i-1 (the one stated rule change). */
function parentPriorAtr(cfg: StrategyConfig, bars: Bar[], i: number) {
  const use = bars.slice(0, i + 1);
  const ind = computeIndicators(use);
  ind.atr14[i] = ind.atr14[i - 1];
  return evaluate(makeContext('X', use, ind, () => true), i, cfg);
}
const full = (bars: Bar[]): SignalContext => makeContext('X', bars, computeIndicators(bars), () => true);
const strip = (s: any) => (s ? { ...s, strategy: undefined } : null);

/** fixtures where each moved parent fires at i = 67 (copied from the parents' own specs) */
function vrLong(): Bar[] {
  const b: Bar[] = [];
  for (let i = 0; i < 4; i++) b.push(bar(i, 96, 1e5));
  for (let i = 4; i < 32; i++) b.push(bar(i, 101, 1e6));
  for (let i = 32; i < 64; i++) b.push(bar(i, 110, 1e6));
  for (let i = 64; i < 67; i++) b.push(bar(i, 99, 1e6, 98.5));
  b.push({ ...bar(67, 101.5, 1e6), h: 104, l: 97 }); // the real session has a wide range: 1.0.0's ATR(67) would see it
  return b;
}
function vrShort(): Bar[] {
  const b: Bar[] = [];
  for (let i = 0; i < 32; i++) b.push(bar(i, 90, 1e6));
  for (let i = 32; i < 60; i++) b.push(bar(i, 99, 1e6));
  for (let i = 60; i < 64; i++) b.push(bar(i, 104, 1e5));
  for (let i = 64; i < 67; i++) b.push(bar(i, 101, 1e6, 100.5, 101.5));
  b.push({ ...bar(67, 98.5, 1e6), h: 102, l: 97 });
  return b;
}
function shelfBase(): Bar[] {
  const b: Bar[] = [];
  let i = 0;
  for (let k = 0; k < 20; k++) b.push(bar(i++, 96, 1e6));
  for (let k = 0; k < 4; k++) b.push(bar(i++, 101 + k * 2, 5e4));
  for (let k = 0; k < 20; k++) b.push(bar(i++, 110, 1e6));
  for (let k = 0; k < 10; k++) b.push(bar(i++, 116, 1e5));
  for (let k = 0; k < 10; k++) b.push(bar(i++, 112, 1e5));
  return b;
}
const tsShort = () => [...shelfBase(), bar(64, 110, 1e6), bar(65, 110.2, 1e6), bar(66, 110, 1e6), bar(67, 104, 1e6)];
const tsLong = () => [...shelfBase(), bar(64, 96.2, 1e6), bar(65, 96, 1e6), bar(66, 96.1, 1e6), bar(67, 99, 1e6)];

describe('live versions (live_trigger@1.0.0)', () => {
  it('six live families, rules identical to the parent except id, version, name and the trigger note', () => {
    expect(LIVE_CANDIDATES.map((c) => c.id)).toEqual(['value_return_live', 'value_return_short_live', 'two_shelf_short_live', 'two_shelf_long_live', 'turtle_breakout_live', 'high52_live']);
    for (const c of LIVE_CANDIDATES) {
      const p = ALL_DAILY.find((x) => (x.family ?? x.id) === c.parent && !isLive(x))!;
      expect(isLive(c)).toBe(true);
      expect(c.version).toBe('1.0.0');
      expect(c.kind).toBe(p.kind);
      expect(c.rules).toEqual(p.rules);
      expect(c.exit).toEqual(p.exit);
      expect(c.risk).toEqual(p.risk);
      expect(c.side).toBe(p.side);
      expect(Object.isFrozen(c)).toBe(true);
    }
  });

  it('equivalence: when the only quote of the day is the close, each live version decides exactly as its parent with the prior day ATR', () => {
    const cases: [StrategyConfig, Bar[], number][] = [[VALUE_RETURN_V1, vrLong(), 67], [VALUE_RETURN_SHORT_V1, vrShort(), 67], [TWO_SHELF_SHORT_V1, tsShort(), 67], [TWO_SHELF_LONG_V1, tsLong(), 67]];
    for (const [p, bars, i] of cases) {
      const a = parentPriorAtr(p, bars, i);
      const b = liveEvaluate(liveFor(p.id), frozenBefore(full(bars), bars[i].d), bars[i].d, bars[i].c)!;
      expect(a.allPass).toBe(true);
      expect(b.allPass).toBe(true);
      expect(strip(b.setup)).toEqual(strip(a.setup));
    }
    // turtle and the 52-week high on synthetic walks: every session where either fires must agree
    for (const p of [TURTLE_V1, HIGH52_V1]) {
      let fired = 0;
      for (const seed of [3, 17, 29]) {
        const bars = walk(seed, 700, 0.0006);
        const F = full(bars);
        for (let i = 300; i < bars.length; i++) {
          const a = parentPriorAtr(p, bars, i);
          const b = liveEvaluate(liveFor(p.id), frozenBefore(F, bars[i].d), bars[i].d, bars[i].c)!;
          expect(b.allPass).toBe(a.allPass);
          expect(strip(b.setup)).toEqual(strip(a.setup));
          if (a.allPass) fired++;
        }
      }
      expect(fired).toBeGreaterThan(0);
    }
  });

  it('the stated change: the live stop uses the prior session ATR, not the full session (a wide real session does not move it)', () => {
    const bars = vrLong();
    const real = evaluate(full(bars), 67, VALUE_RETURN_V1); // 1.0.0 with ATR(67), which sees the wide real bar
    const live = liveEvaluate(liveFor('value_return'), frozenBefore(full(bars), bars[67].d), bars[67].d, bars[67].c)!;
    expect(live.setup!.plan!.atr).toBeCloseTo(computeIndicators(bars).atr14[66], 12);
    expect(real.setup!.plan!.atr).not.toBeCloseTo(live.setup!.plan!.atr, 6);
  });

  it('no look-ahead: a decision at a quote depends only on the frozen context and that quote; later bars change nothing', () => {
    const bars = vrLong();
    const d = bars[67].d;
    const withFuture = [...bars, bar(68, 300, 9e9), bar(69, 1, 9e9)];
    const a = liveEvaluate(liveFor('value_return'), frozenBefore(full(bars), d), d, 101.5)!;
    const b = liveEvaluate(liveFor('value_return'), frozenBefore(full(withFuture), d), d, 101.5)!;
    expect(b).toEqual(a);
    // and the session's own (real) bar is never seen: changing it changes nothing
    const other = [...bars.slice(0, 67), { ...bars[67], h: 500, l: 1, v: 9e9 }];
    expect(liveEvaluate(liveFor('value_return'), frozenBefore(full(other), d), d, 101.5)).toEqual(a);
  });

  it('arming: a stock near its trigger is armed, one far from it is not', () => {
    const bars = vrLong();
    const f = frozenBefore(full(bars), bars[67].d);
    const atr = computeIndicators(bars).atr14[66];
    const val = liveEvaluate(liveFor('value_return'), f, bars[67].d, 101.5)!.extra.profile.val;
    expect(isArmed(liveFor('value_return'), f, bars[67].d, val - 0.5 * atr)).toBe(true); // trigger within 1 ATR above
    expect(isArmed(liveFor('value_return'), f, bars[67].d, val - 3 * atr)).toBe(false); // too far below to reach it
    expect(isArmed(liveFor('value_return'), f, bars[67].d, 60)).toBe(false);
  });

  it('guard: one sweep never confirms; two consecutive sweeps do; a missed sweep or a lapse resets', () => {
    const t0 = Date.UTC(2026, 11, 14, 15, 0);
    let g = guardStep(null, true, t0, 100, 10);
    expect(g.confirm).toBe(false);
    g = guardStep(g.next, true, t0 + 5 * 60e3, 101, 10.1);
    expect(g.confirm).toBe(true);
    expect(g.firstAt).toBe(t0);
    const skip = guardStep({ at: t0, slot: 100, price: 10 }, true, t0 + 10 * 60e3, 102, 10);
    expect(skip.confirm).toBe(false);
    const lapse = guardStep({ at: t0, slot: 100, price: 10 }, false, t0 + 5 * 60e3, 101, 10);
    expect(lapse).toEqual({ next: null, confirm: false, firstAt: null });
  });
});

describe('entry-day leak (change 1): stops and targets on the entry day use only data after the fill', () => {
  const D = '2026-12-14';
  const t = (h: number, m = 30) => Date.UTC(2026, 11, 14, h + 5, m); // ET -> UTC (EST)
  const hour = (h: number, o: number, hi: number, lo: number, c: number): IBar => ({ t: t(h), s: 'X', d: `${D} ${String(h).padStart(2, '0')}:30`, o, h: hi, l: lo, c, v: 1e5 });

  it('a daily low below the stop that printed BEFORE the fill does not stop the trade out', () => {
    // long filled at 11:45 at 100, stop 97; the 9:30 hour dipped to 95 (before the fill); later hours stay above 98
    const hours = [hour(9, 99, 100, 95, 98), hour(10, 98, 101, 97.5, 100), hour(11, 100, 100.5, 99.5, 100), hour(12, 100, 101, 99, 100.5)];
    const b = postFillBar({ side: 'long', fillT: t(11, 45), fill: 100, stop: 97, day: D, dayClose: 100.5 }, hours)!;
    expect(b.l).toBeGreaterThan(97);
    const plan = { stop: 97, target: 110, atr: 1, rewardRisk: 3 };
    const dec: any = fillBench({ symbol: 'X', maxEntry: null, plan }, VALUE_RETURN_V1, 100, 0);
    const tr: BenchTrade = { status: 'open', strategyId: 'value_return_live', entry: dec.entry, shares: dec.shares, state: dec.st, partials: [] };
    expect(stepBench(tr, b, false, VALUE_RETURN_V1, D, 0, true)).toBe(false);
    expect(tr.status).toBe('open');
    // the full daily bar (low 95) WOULD have stopped it: that is the leak this prevents
    const tr2: BenchTrade = { status: 'open', strategyId: 'value_return', entry: dec.entry, shares: dec.shares, state: JSON.parse(JSON.stringify(dec.st)), partials: [] };
    expect(stepBench(tr2, { d: D, o: 99, h: 101, l: 95, c: 100.5, v: 1e6 }, false, VALUE_RETURN_V1, D, 0, true)).toBe(true);
  });

  it('the hour holding the fill counts only against the trade (stop wins), never for the target', () => {
    const hours = [hour(10, 100, 112, 96, 100), hour(11, 100, 101, 99, 100)];
    const long = postFillBar({ side: 'long', fillT: t(10, 50), fill: 100, stop: 97, day: D }, hours)!;
    expect(long.l).toBeLessThanOrEqual(97); // ambiguous hour reached the stop: counted
    expect(long.h).toBeLessThan(110); // its 112 high is not counted for a target
    const short = postFillBar({ side: 'short', fillT: t(10, 50), fill: 100, stop: 111, day: D }, hours)!;
    expect(short.h).toBeGreaterThanOrEqual(111);
    expect(short.l).toBeGreaterThan(96);
  });

  it('quotes after the fill count; with nothing after the fill there is no bar', () => {
    const b = postFillBar({ side: 'long', fillT: t(15, 50), fill: 100, stop: 97, day: D, postHigh: 103, postLow: 99 }, [])!;
    expect([b.h, b.l]).toEqual([103, 99]);
    expect(postFillBar({ side: 'long', fillT: t(15, 50), fill: 100, stop: 97, day: D }, [])).toBeNull();
    expect(LIVE.slippage).toBe(0.0005);
  });
});
