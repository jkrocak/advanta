import { describe, it, expect } from 'vitest'
import { weekly, monthly, volumeProfile, pfPeriods, type Bar } from './wallPanels'
import { pfCandles } from './wallPanels'

const bar = (d: string, o: number, h: number, l: number, c: number, v = 100): Bar => ({ d, o, h, l, c, v })

describe('weekly', () => {
  it('groups Monday to Friday into one bar', () => {
    const w = weekly([bar('2026-12-07', 10, 11, 9, 10.5), bar('2026-12-08', 10.5, 12, 10, 11.5), bar('2026-12-11', 11.5, 11.8, 8, 9), bar('2026-12-14', 9, 10, 8.5, 9.8)])
    expect(w).toHaveLength(2)
    expect(w[0]).toEqual({ d: '2026-12-07', o: 10, h: 12, l: 8, c: 9, v: 300 })
    expect(w[1].d).toBe('2026-12-14')
  })
})

describe('monthly', () => {
  it('groups by calendar month', () => {
    const m = monthly([bar('2026-11-27', 10, 11, 9, 10.5), bar('2026-11-30', 10.5, 12, 10, 11), bar('2026-12-01', 11, 13, 10.8, 12.5)])
    expect(m).toEqual([{ d: '2026-11-01', o: 10, h: 12, l: 9, c: 11, v: 200 }, { d: '2026-12-01', o: 11, h: 13, l: 10.8, c: 12.5, v: 100 }])
  })
})

describe('volumeProfile', () => {
  it('spreads volume over the rows a bar covers and finds the busiest row', () => {
    const p = volumeProfile([bar('a', 0, 10, 0, 5, 100), bar('b', 4, 4, 0, 1, 50)], 2)
    expect(p.rows).toHaveLength(2)
    expect(p.rows[0].up).toBeCloseTo(50); expect(p.rows[1].up).toBeCloseTo(50)
    expect(p.rows[0].down).toBeCloseTo(50) // bar b (0..4) sits in the low half only
    expect(p.poc).toBe(0)
  })
  it('is empty without volume', () => { expect(volumeProfile([bar('a', 1, 2, 0, 1, 0)]).rows).toEqual([]) })
})

describe('pfPeriods', () => {
  const now = Date.parse('2026-12-12T18:00:00Z')
  const curve = [{ d: '2026-11-24', equity: 10000 }, { d: '2026-12-04', equity: 10100 }, { d: '2026-12-11', equity: 10200 }]
  const p = pfPeriods(curve, 10250, { change: 50, pct: 0.0049 }, '2026-11-24', 0.025, now)
  it('has the five periods in order', () => expect(p.map((x) => x.k)).toEqual(['D', 'W', 'M', 'Y', 'All']))
  it('day uses the portfolio day change', () => expect(p[0].change).toBe(50))
  it('week starts at the last point a week back', () => { expect(p[1].change).toBe(150); expect(p[1].since).toBeNull(); expect(p[1].curve).toEqual([10100, 10200, 10250]) })
  it('longer than the history → since start', () => { expect(p[2].label).toBe('This month · since start'); expect(p[2].since).toBe('Nov 24'); expect(p[2].change).toBe(250) })
  it('total uses the portfolio return', () => { expect(p[4].pct).toBe(0.025); expect(p[4].label).toBe('Since start') })
})

describe('pfCandles', () => {
  it('one candle a day: opens at the previous value, closes at its own, no wick', () => {
    expect(pfCandles([100, 102, 101])).toEqual([{ o: 100, h: 102, l: 100, c: 102 }, { o: 102, h: 102, l: 101, c: 101 }])
  })
  it('groups days past the limit; wicks from the values inside the group', () => {
    const c = pfCandles([100, 105, 98, 101, 103], 2)
    expect(c).toEqual([{ o: 100, h: 105, l: 98, c: 98 }, { o: 98, h: 103, l: 98, c: 103 }])
  })
  it('needs two values', () => { expect(pfCandles([100])).toEqual([]); expect(pfCandles([])).toEqual([]) })
})
