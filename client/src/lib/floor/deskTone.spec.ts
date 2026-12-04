import { describe, expect, it } from 'vitest'
import { deskPnl, deskTone, deskHealth, healthGlow, DESK_HEALTH } from './deskTone'

describe('deskTone', () => {
  it('positive is up, negative is down', () => {
    expect(deskTone(12.5)).toBe('up')
    expect(deskTone(0.01)).toBe('up')
    expect(deskTone(-3)).toBe('down')
    expect(deskTone(-0.01)).toBe('down')
  })
  it('zero, missing and NaN are flat', () => {
    for (const v of [0, -0, null, undefined, NaN, Infinity, -Infinity]) expect(deskTone(v as number | null | undefined)).toBe('flat')
  })
  it('under half a cent counts as zero', () => {
    expect(deskTone(0.004)).toBe('flat')
    expect(deskTone(-0.0049)).toBe('flat')
    expect(deskTone(0.005)).toBe('up')
  })
})

describe('deskPnl', () => {
  it("sums each strategy's unrealized dollars; strategies with nothing open are absent", () => {
    const m = deskPnl([
      { strategyId: 'a', unrealized: 5, unrealizedPct: 0.01 },
      { strategyId: 'a', unrealized: -2, unrealizedPct: -0.004 },
      { strategyId: 'b', unrealized: -1.5 },
      { strategyId: null, unrealized: 99 },
    ])
    expect(m).toEqual({ a: 3, b: -1.5 })
    expect(deskTone(m.a)).toBe('up'); expect(deskTone(m.b)).toBe('down'); expect(deskTone(m.c)).toBe('flat')
  })
  it('falls back to unrealizedPct (percent points) when no dollar figure is there; dollars win when any exist', () => {
    expect(deskPnl([{ strategyId: 'x', unrealizedPct: -0.02 }])).toEqual({ x: -2 })
    expect(deskPnl([{ strategyId: 'y', unrealized: 1 }, { strategyId: 'y', unrealizedPct: -0.5 }])).toEqual({ y: 1 })
  })
  it('handles an empty or missing list', () => {
    expect(deskPnl(undefined)).toEqual({})
    expect(deskPnl([])).toEqual({})
  })
})

describe('deskHealth (v5 underglow)', () => {
  it('net open P&L over what the strategy has in its open trades', () => {
    const h = deskHealth([
      { strategyId: 'a', unrealized: 50, entry: 100, shares: 10 }, // +5% on 1000
      { strategyId: 'a', unrealized: -10, entry: 50, shares: 20 }, // -1% on 1000
      { strategyId: 'b', unrealized: -30, entry: 100, shares: 10 },
    ])
    expect(h.a).toBeCloseTo(40 / 2000); expect(h.b).toBeCloseTo(-0.03); expect(h.c).toBeUndefined()
  })
  it('five small winners and one big loser read by the net amount', () => {
    const open = [...Array(5)].map(() => ({ strategyId: 's', unrealized: 5, entry: 100, shares: 1 })).concat({ strategyId: 's', unrealized: -60, entry: 100, shares: 1 })
    expect(deskHealth(open).s).toBeLessThan(0)
  })
  it('falls back to the mean unrealizedPct without cost; empty -> {}', () => {
    expect(deskHealth([{ strategyId: 'x', unrealizedPct: -0.02 }, { strategyId: 'x', unrealizedPct: 0.01 }]).x).toBeCloseTo(-0.005)
    expect(deskHealth(undefined)).toEqual({})
  })
})

describe('healthGlow', () => {
  it('nothing open is a dim flat; tiny is flat at low; brightness grows with the amount and caps', () => {
    expect(healthGlow(undefined)).toEqual({ tone: 'flat', k: DESK_HEALTH.none })
    expect(healthGlow(0.0001).tone).toBe('flat')
    const a = healthGlow(0.005), b = healthGlow(0.02), c = healthGlow(0.2)
    expect(a.tone).toBe('up'); expect(b.k).toBeGreaterThan(a.k); expect(c.k).toBeCloseTo(DESK_HEALTH.high)
    expect(healthGlow(-0.01).tone).toBe('down')
  })
})
