import { describe, expect, it } from 'vitest'
import { deskPnl, deskTone } from './deskTone'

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
