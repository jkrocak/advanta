import { describe, it, expect } from 'vitest';
import { phaseModel, swingPivots, trendChannel, alignment, breadthArrow, phaseMixArrow, trendArrow, vixArrow } from './phase-model';
import { computeIndicators } from './indicators';
import { Bar } from './types';

const day = (i: number) => new Date(Date.UTC(2023, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const mk = (closes: number[], vol = (_k: number) => 1000): Bar[] => closes.map((c, k) => ({ d: day(k), o: c, h: c * 1.01, l: c * 0.99, c, v: vol(k) }));
const wig = (k: number, a: number) => a * Math.sin((k * 2 * Math.PI) / 10);

describe('swing pivots and channel', () => {
  it('finds confirmed pivots only (needs `side` bars after)', () => {
    const b = mk(Array.from({ length: 60 }, (_, k) => 100 + wig(k, 5)));
    const pv = swingPivots(b, 59, 3, 60);
    expect(pv.highs.length).toBeGreaterThan(3);
    expect(pv.lows.length).toBeGreaterThan(3);
    expect(pv.highs.every((x) => x.i <= 56)).toBe(true);
    const ch = trendChannel(b, 59, pv, 2);
    expect(ch).not.toBeNull();
    expect(ch!.slope).toBe('flat');
    expect(ch!.upper.atI).toBeGreaterThan(ch!.lower.atI);
  });
  it('a rising wave gives a rising channel', () => {
    const b = mk(Array.from({ length: 80 }, (_, k) => 100 + k + wig(k, 4)));
    const ch = trendChannel(b, 79, swingPivots(b, 79, 3, 80), 0.5);
    expect(ch!.slope).toBe('rising');
  });
});

describe('phase model', () => {
  it('UPTREND: steady advance with rising swings', () => {
    const b = mk(Array.from({ length: 320 }, (_, k) => 100 + k * 0.5 + wig(k, 3)));
    expect(phaseModel(b, computeIndicators(b)).phase).toBe('UPTREND');
  });
  it('DOWNTREND: big advance then a steady decline', () => {
    const up = Array.from({ length: 260 }, (_, k) => 100 + k);
    const down = Array.from({ length: 70 }, (_, k) => 359 - k * 2 + wig(k, 3));
    const b = mk([...up, ...down]);
    const r = phaseModel(b, computeIndicators(b));
    expect(r.phase).toBe('DOWNTREND');
    expect(r.checks.declined.pass).toBe(true);
  });
  it('BASING_ON_SHELF: advance, decline, then sideways on heavy volume', () => {
    const up = Array.from({ length: 200 }, (_, k) => 100 + k);
    const down = Array.from({ length: 60 }, (_, k) => 299 - k * 2.5);
    const side = Array.from({ length: 40 }, (_, k) => 150 + wig(k, 8));
    const b = mk([...up, ...down, ...side], (k) => (k >= 260 ? 5000 : 1000));
    const r = phaseModel(b, computeIndicators(b));
    expect(r.checks.sideways.pass).toBe(true);
    expect(r.checks.shelf.pass).toBe(true);
    expect(r.phase).toBe('BASING_ON_SHELF');
  });
  it('never reads past bar i', () => {
    const b = mk(Array.from({ length: 320 }, (_, k) => 100 + k * 0.5 + wig(k, 3)));
    const ext = [...b, ...mk([5, 5000, 1], () => 1e9).map((x, k) => ({ ...x, d: day(400 + k) }))];
    const a1 = phaseModel(b, computeIndicators(b), 300), a2 = phaseModel(ext, computeIndicators(ext), 300);
    expect(JSON.stringify(a2)).toBe(JSON.stringify(a1));
  });
});

describe('market arrows', () => {
  it('trend, vix, breadth, phase mix and alignment', () => {
    const up = mk(Array.from({ length: 260 }, (_, k) => 100 + k));
    expect(trendArrow(up).arrow).toBe('up');
    expect(trendArrow(up.slice(0, 50)).arrow).toBe('n/a');
    expect(vixArrow(mk(Array.from({ length: 60 }, () => 15))).arrow).toBe('up');
    expect(vixArrow(mk(Array.from({ length: 60 }, (_, k) => (k < 59 ? 18 : 35)))).arrow).toBe('down');
    expect(breadthArrow([{ aboveSma200: true }, { aboveSma200: true }, { aboveSma200: false }]).arrow).toBe('up');
    expect(breadthArrow([]).arrow).toBe('n/a');
    expect(phaseMixArrow([{ stage: 'DOWNTREND' }, { stage: 'DOWNTREND' }, { stage: 'UPTREND' }]).arrow).toBe('down');
    expect(alignment(['up', 'up', 'up', 'up', 'neutral']).verdict).toBe('steady breeze up');
    expect(alignment(['up', 'up', 'up', 'down', 'neutral']).verdict).toBe('leaning up');
    expect(alignment(['up', 'down', 'neutral', 'up', 'down']).verdict).toBe('swirling');
    expect(alignment(['n/a', 'n/a']).verdict).toBe('n/a');
  });
});
