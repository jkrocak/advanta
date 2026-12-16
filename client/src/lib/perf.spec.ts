import { describe, expect, it } from 'vitest'
import { contributions, perfSeries, perfStats, verdictOf } from './perf'

const pf = {
  startingEquity: 10000, equity: 10300, session: '2026-12-14', returnPct: 0.03,
  equityCurve: [{ d: '2026-12-09', equity: 10000 }, { d: '2026-12-10', equity: 10400 }, { d: '2026-12-11', equity: 10200 }],
  benchCurve: { spy: [null, 500, 510], qqq: [400, 404, 396] },
  sleeves: [
    { id: 'a', name: 'Alpha', short: 'A', realized: 200, unrealized: 50, closed: 31, rTotal: 6.2, rCount: 31, avgR: 0.2, wins: 18 },
    { id: 'b', name: 'Beta', short: 'B', realized: -40, unrealized: 0, closed: 4, rTotal: -1, rCount: 4, avgR: -0.25, wins: 1 },
    { id: 'c', name: 'Idle', short: 'C', realized: 0, unrealized: 0, closed: 0, rCount: 0 },
  ],
}

describe('perf', () => {
  it('series: return since the start, each index from its first close, drawdown from the peak; today appended', () => {
    const s = perfSeries(pf)
    expect(s.map((p) => p.d)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14'])
    expect(s[1].port).toBeCloseTo(0.04)
    expect(s[0].spy).toBeNull(); expect(s[2].spy).toBeCloseTo(0.02)
    expect(s[2].qqq).toBeCloseTo(-0.01)
    expect(s[2].dd).toBeCloseTo(10200 / 10400 - 1)
    expect(s[3]).toMatchObject({ equity: 10300, spy: null, qqq: null })
    expect(perfSeries({})).toEqual([])
  })
  it('contributions: best first, idle desks dropped, the rest shown as other so the parts add up', () => {
    const { rows, other } = contributions(pf)
    expect(rows.map((r) => r.id)).toEqual(['a', 'b'])
    expect(rows[0].usd).toBe(250)
    expect(other).toBe(90) // 300 total - 250 - (-40)
  })
  it('verdict: too early under 30 trades, then the sign of the average R', () => {
    expect(verdictOf(4, 1).tone).toBe('muted')
    expect(verdictOf(30, 0.1)).toEqual({ text: 'positive so far · 30 trades', tone: 'up' })
    expect(verdictOf(40, -0.1).tone).toBe('down')
  })
  it('stats: last index values, worst drawdown, the closed-trade record', () => {
    const s = perfSeries(pf), st = perfStats(pf, s, contributions(pf).rows)
    expect(st.ret).toBeCloseTo(0.03); expect(st.spy).toBeCloseTo(0.02); expect(st.maxDd).toBeCloseTo(10200 / 10400 - 1)
    expect(st.closed).toBe(35); expect(st.winRate).toBeCloseTo(19 / 35); expect(st.avgR).toBeCloseTo(5.2 / 35)
  })
})

describe('perf: a strategy with no stop', () => {
  it('shows its closed cycles instead of a "too early in R" mark', () => {
    const { rows } = contributions({ startingEquity: 10000, equity: 10040, sleeves: [{ id: 'alab_channel', name: 'ALAB channel ladder', short: 'ALAB channel', realized: 40, unrealized: 0, closed: 1, rCount: 0, avgR: null, wins: 1, noStop: true }] })
    expect(rows[0].verdict).toEqual({ text: '1 cycle closed · no stop, so no R', tone: 'muted' })
  })
})
