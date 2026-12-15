import { describe, expect, it } from 'vitest'
import { benchOnDays, rStats } from './perf'

describe('perf helpers', () => {
  it('benchOnDays takes the last close on or before each day (weekends, holidays, missing data)', () => {
    const bars = [{ d: '2026-11-19', c: 99 }, { d: '2026-11-20', c: 100 }, { d: '2026-11-23', c: 102 }, { d: '2026-11-24', c: 101 }]
    expect(benchOnDays(['2026-11-18', '2026-11-20', '2026-11-22', '2026-11-24', '2026-11-25'], bars)).toEqual([null, 100, 100, 101, 101])
    expect(benchOnDays(['2026-11-20'], undefined)).toEqual([null])
  })
  it('rStats sums R over trades that have it and counts wins by P&L', () => {
    expect(rStats([{ r: 1, pnl: 10 }, { r: -0.5, pnl: -5 }, { r: null, pnl: 3 }])).toEqual({ rTotal: 0.5, rCount: 2, avgR: 0.25, wins: 2 })
    expect(rStats([])).toEqual({ rTotal: 0, rCount: 0, avgR: null, wins: 0 })
  })
})
