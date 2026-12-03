import { describe, it, expect } from 'vitest';
import { RULES, applyDayRules, pillars, qualifies, simulate, type Bar } from './momentum';

const mk = (rows: [number, number, number, number, number][], m0 = 7 * 60 + 30): Bar[] => rows.map(([o, h, l, c, v], i) => ({ t: 1_000_000 + i * 60_000, o, h, l, c, v, m: m0 + i }));

describe('lab momentum_first_pullback@1.0.0 (frozen rules)', () => {
  it('rules are frozen', () => { expect(Object.isFrozen(RULES)).toBe(true); });
  it('unknown pillars never count as passed', () => {
    const p = pillars({ price: 5, changePct: 40, volume: 6e6, avgVolume: 1e6, float: null, news: true, topGainer: false });
    expect(p.float.pass).toBeNull(); expect(qualifies(p)).toBe(false);
    expect(qualifies(pillars({ price: 5, changePct: 40, volume: 6e6, avgVolume: 1e6, float: 5e6, news: true, topGainer: false }))).toBe(true);
    expect(qualifies(pillars({ price: 5, changePct: 40, volume: 6e6, avgVolume: 1e6, float: 5e6, news: false, topGainer: true }))).toBe(true); // #1 gainer replaces news
    expect(qualifies(pillars({ price: 25, changePct: 40, volume: 6e6, avgVolume: 1e6, float: 5e6, news: true, topGainer: false }))).toBe(false);
  });
  // flat base, surge to 6.0 on volume, two light red pullback candles, then a candle breaking the prior high
  const base: [number, number, number, number, number][] = Array.from({ length: 12 }, () => [5, 5.02, 4.98, 5, 1000]);
  const surge: [number, number, number, number, number][] = [[5, 5.3, 5, 5.3, 9000], [5.3, 5.7, 5.3, 5.7, 12000], [5.7, 6.0, 5.65, 5.95, 15000]];
  const pull: [number, number, number, number, number][] = [[5.95, 5.96, 5.8, 5.82, 3000], [5.82, 5.84, 5.75, 5.78, 2500]];
  it('enters on the first new-high candle after a shallow pullback, next-bar fill with slippage, stop = pullback low', () => {
    const bars = mk([...base, ...surge, ...pull, [5.78, 5.9, 5.77, 5.88, 6000], [5.9, 6.1, 5.89, 6.05, 7000], [6.05, 6.6, 6.0, 6.55, 9000], [6.55, 6.9, 6.5, 6.85, 9000]]);
    const t = simulate('TEST', bars, 0)!;
    expect(t).not.toBeNull();
    expect(t.stop).toBeCloseTo(5.75);
    expect(t.entry).toBeCloseTo(Math.max(5.9, 5.84) * (1 + RULES.slippage));
    expect(t.target).toBeCloseTo(t.entry + 2 * (t.entry - 5.75));
    expect(t.reason).toBe('target'); expect(t.r).toBeCloseTo(2);
  });
  it('no entry before the stock qualified; deep pullbacks are skipped', () => {
    const bars = mk([...base, ...surge, ...pull, [5.78, 5.9, 5.77, 5.88, 6000], [5.9, 6.1, 5.89, 6.05, 7000]]);
    expect(simulate('TEST', bars, bars[bars.length - 1].t + 1)).toBeNull();
    const deep = mk([...base, ...surge, [5.95, 5.96, 5.3, 5.35, 3000], [5.35, 5.4, 5.2, 5.25, 2500], [5.25, 5.5, 5.24, 5.45, 6000], [5.45, 5.6, 5.4, 5.55, 6000]]);
    expect(simulate('TEST', deep, 0)).toBeNull();
  });
  it('stop before target when a bar touches both; day rules stop after two losses', () => {
    const bars = mk([...base, ...surge, ...pull, [5.78, 5.9, 5.77, 5.88, 6000], [5.9, 7.0, 5.5, 6.0, 7000]]);
    expect(simulate('TEST', bars, 0)!.reason).toBe('stop');
    const d = applyDayRules([{ entryAt: 1, r: -1, open: false }, { entryAt: 2, r: -1, open: false }, { entryAt: 3, r: 2, open: false }]);
    expect(d.kept.length).toBe(2); expect(d.stoppedBy).toBe('max_daily_loss');
  });
});
