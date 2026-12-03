import { describe, it, expect } from 'vitest';
import { UNIVERSE, eligibleFrom, FOCUS_SYMBOL } from './lquid.config';
import { UNIVERSE_ADDED, UNIVERSE_BASE, UNIVERSE_SCREEN, UNIVERSE_VERSION } from './universe';

describe('universe_v1', () => {
  it('is 85 original + 165 added = 250 unique symbols, ALAB kept', () => {
    expect(UNIVERSE_BASE).toHaveLength(85);
    expect(UNIVERSE_ADDED).toHaveLength(165);
    expect(UNIVERSE).toHaveLength(250);
    expect(new Set(UNIVERSE).size).toBe(250);
    expect(UNIVERSE).toContain(FOCUS_SYMBOL);
    expect(UNIVERSE_VERSION).toBe('universe_v1');
  });
  it('every addition passed the locked screen (price, liquidity, no share-class tickers, no duplicate classes)', () => {
    for (const [s, , close, adv] of UNIVERSE_ADDED) {
      expect(close).toBeGreaterThanOrEqual(10);
      expect(adv).toBeGreaterThanOrEqual(50);
      expect(s).toMatch(/^[A-Z]+$/);
    }
    const added = UNIVERSE_ADDED.map((x) => x[0]);
    for (const dropped of ['GOOG', 'FOX', 'NWS', 'BRK.B', 'BF.B']) expect(UNIVERSE).not.toContain(dropped);
    expect(UNIVERSE_SCREEN.rules.length).toBeGreaterThan(5);
    expect(added).not.toContain('GOOGL');
  });
  it('additions are sorted by liquidity (size cap uses no performance data)', () => {
    const adv = UNIVERSE_ADDED.map((x) => x[3]);
    expect([...adv].sort((a, b) => b - a)).toEqual(adv);
  });
  it('additions never signal before their effective session; originals always can', () => {
    expect(eligibleFrom('ALAB')).toBe('0000-00-00');
    const s = UNIVERSE_ADDED[0][0];
    expect('2026-12-02' < eligibleFrom(s)).toBe(true);
    expect('2026-12-03' < eligibleFrom(s)).toBe(false);
  });
});
