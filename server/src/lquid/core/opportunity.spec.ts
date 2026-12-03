import { describe, it, expect } from 'vitest';
import { computeIndicators } from './indicators';
import { CIPHER_V1_1, DOUBLE7_V1, HIGH52_V1, PULLBACK_RSI2_V1, evaluate, exitSignalAt, makeContext, signalAt, CheckItem } from './strategies';
import { byClosest, closestOf, countConditions, Read } from './closeness';
import { historyGate, HISTORY_GATE, PORTFOLIO_ALLOC_V1 } from './portfolio';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const series = (closes: number[]): Bar[] => closes.map((c, i) => ({ d: day(i), o: c, h: c * 1.01, l: c * 0.99, c, v: 1e6 }));
const ctxOf = (bars: Bar[], up = true) => makeContext('X', bars, computeIndicators(bars), () => up);

describe('screener conditions (t2335u)', () => {
  it('scored and n/a rows are not conditions', () => {
    const items: CheckItem[] = [
      { rule: 'monthly', pass: true, value: 'n/a', na: true },
      { rule: 'a', pass: true, value: '' },
      { rule: 'b', pass: false, value: 'x' },
      { rule: 'shelf', pass: true, value: '', scored: true },
    ];
    expect(countConditions(items)).toEqual({ met: 1, of: 2, missing: [{ rule: 'b', value: 'x' }] });
  });
  it('closest = highest fraction, ties by sleeve order, low-confidence reads never picked', () => {
    const r = (met: number, of: number, lowConfidence = false): Read => ({ met, of, missing: [], signal: false, ...(lowConfidence ? { lowConfidence } : {}) });
    const order = PORTFOLIO_ALLOC_V1.sleeveOrder;
    expect(closestOf({ pullback_rsi2: r(2, 3), base_breakout: r(5, 6) }, order)?.id).toBe('base_breakout');
    // 4/5 vs 8/10: tie → earlier sleeve (pullback_rsi2 before pead)
    expect(closestOf({ pead: r(4, 5), pullback_rsi2: r(8, 10) }, order)?.id).toBe('pullback_rsi2');
    expect(closestOf({ cipher_confluence_v1_1: r(8, 8, true), pead: r(1, 5) }, order)?.id).toBe('pead');
    expect(closestOf({}, order)).toBeNull();
  });
  it('fixed order: in a trade, then fraction, then strategy order, then A–Z; never input order', () => {
    const rows = [
      { symbol: 'ZZZ', closest: { id: 'pead', frac: 0.8 } },
      { symbol: 'BBB', closest: { id: 'pullback_rsi2', frac: 0.8 } },
      { symbol: 'AAA', closest: { id: 'pullback_rsi2', frac: 0.8 } },
      { symbol: 'MMM', closest: { id: 'pead', frac: 0.2 }, inTrade: { sleeves: ['pead'] } },
      { symbol: 'NNN', closest: null },
    ];
    const a = [...rows].sort(byClosest(PORTFOLIO_ALLOC_V1.sleeveOrder)).map((x) => x.symbol);
    expect(a).toEqual(['MMM', 'AAA', 'BBB', 'ZZZ', 'NNN']);
    expect([...rows].reverse().sort(byClosest(PORTFOLIO_ALLOC_V1.sleeveOrder)).map((x) => x.symbol)).toEqual(a);
  });
});

describe('history_gate@1.0.0', () => {
  it('Cipher family under 2 years is low confidence; other strategies and older stocks are not gated', () => {
    expect(HISTORY_GATE.minYears).toBe(2);
    expect(historyGate('cipher_confluence', '2025-03-28', '2026-12-02')).toMatch(/low confidence: 1\.7 years/);
    expect(historyGate('cipher_confluence', '2024-03-21', '2026-12-02')).toBeNull();
    expect(historyGate('pullback_rsi2', '2026-01-02', '2026-12-02')).toBeNull();
    expect(CIPHER_V1_1.kind).toBe('cipher_confluence');
  });
});

describe('double7_pullback@1.0.0 (Connors & Alvarez, Double 7s)', () => {
  // 260 rising sessions, then 3 down closes: above the 200-day, a 7-day closing low
  const up = Array.from({ length: 260 }, (_, i) => 50 + i * 0.2);
  const bars = series([...up, 101, 100.5, 100]);
  const i = bars.length - 1;
  it('fires on a 7-day closing low above the 200-day average', () => {
    const ev = evaluate(ctxOf(bars), i, DOUBLE7_V1);
    expect(ev.items.map((x) => x.pass)).toEqual([true, true, true]);
    expect(signalAt(ctxOf(bars), i, DOUBLE7_V1)?.strategy).toBe('double7_pullback@1.0.0');
  });
  it('no signal when the close is not the 7-day low, or below the 200-day', () => {
    const b2 = series([...up, 101, 100, 100.5]);
    expect(signalAt(ctxOf(b2), b2.length - 1, DOUBLE7_V1)).toBeNull();
    const down = series(Array.from({ length: 263 }, (_, k) => 200 - k * 0.3));
    expect(evaluate(ctxOf(down), 262, DOUBLE7_V1).items[0].pass).toBe(false);
  });
  it('exit: a close at the 7-day high; the locked pullback config is not affected by the new flag', () => {
    const b3 = series([...up, 101, 100, 99, 98, 99, 100, 103]);
    const k = b3.length - 1;
    expect(exitSignalAt(ctxOf(b3), k, DOUBLE7_V1)).toBe(true);
    expect(exitSignalAt(ctxOf(b3), k - 1, DOUBLE7_V1)).toBe(false);
    expect((PULLBACK_RSI2_V1.exit as any).exitOnCloseNHigh).toBeUndefined();
    expect(Object.isFrozen(DOUBLE7_V1.rules)).toBe(true);
  });
});

describe('high52_momentum@1.0.0 (George & Hwang)', () => {
  const flat = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i / 5));
  it('fires on a new 52-week closing high in a market uptrend', () => {
    const bars = series([...flat, 105]);
    const i = bars.length - 1;
    expect(signalAt(ctxOf(bars), i, HIGH52_V1)?.strategy).toBe('high52_momentum@1.0.0');
    expect(signalAt(ctxOf(bars, false), i, HIGH52_V1)).toBeNull();
  });
  it('no signal below the prior high, or with under 252 sessions of history', () => {
    const bars = series([...flat, 100.5]);
    expect(signalAt(ctxOf(bars), bars.length - 1, HIGH52_V1)).toBeNull();
    const young = series([...flat.slice(0, 200), 120]);
    const ev = evaluate(ctxOf(young), 200, HIGH52_V1);
    expect(ev.setup).toBeNull();
    expect(ev.items[1].value).toMatch(/needs 252/);
  });
  it('exits only by the 126-session time stop and the 8% stop', () => {
    expect(HIGH52_V1.exit.timeStopBars).toBe(126);
    expect(HIGH52_V1.exit.stopLossPct).toBe(0.08);
    const bars = series([...flat, 105]);
    expect(exitSignalAt(ctxOf(bars), bars.length - 1, HIGH52_V1)).toBe(false);
  });
});
