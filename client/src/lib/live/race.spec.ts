import { describe, expect, it } from 'vitest'
import { raceOf } from './race'

const pf = (ret: number, spy: number, qqq: number) => ({
  returnPct: ret, startedOn: '2026-12-02',
  benchmarks: [{ symbol: 'SPY', returnPct: spy, from: '2026-12-02', to: '2026-12-07' }, { symbol: 'QQQ', returnPct: qqq, from: '2026-12-02', to: '2026-12-07' }],
})

describe('raceOf (Live race chip, display only)', () => {
  it('is empty without a return or benchmarks', () => {
    expect(raceOf(null).has).toBe(false)
    expect(raceOf({ returnPct: 0.01 }).has).toBe(false)
    expect(raceOf({ returnPct: null, benchmarks: pf(0, 0, 0).benchmarks }).has).toBe(false)
  })
  it('compares with the best index and places runners on the track', () => {
    const r = raceOf(pf(-0.0155, -0.022, -0.035))
    expect(r.has).toBe(true)
    expect(r.leads).toBe(true)
    expect(r.vs).toBe('S&P')
    expect(r.text).toBe('Ahead of S&P +0.6 pp')
    const [lq, spy, qqq] = r.runners
    expect(lq.lead && lq.self).toBe(true)
    expect(lq.x).toBeCloseTo(92)
    expect(qqq.x).toBeCloseTo(8)
    expect(spy.x).toBeGreaterThan(8)
    expect(spy.x).toBeLessThan(92)
    expect(r.title).toContain('1. lquid (paper) −1.55%')
    expect(r.title).toContain('(Dec 2 to Dec 7)')
  })
  it('says behind when an index leads, and centres a dead heat', () => {
    const r = raceOf(pf(-0.03, -0.01, -0.02))
    expect(r.leads).toBe(false)
    expect(r.text).toBe('Behind S&P −2.0 pp')
    expect(r.runners[1].lead).toBe(true)
    expect(raceOf(pf(0, 0, 0)).runners.every((x) => x.x === 50)).toBe(true)
  })
  it('ignores unknown or broken benchmark rows', () => {
    const r = raceOf({ returnPct: 0.01, benchmarks: [{ symbol: 'IWM', returnPct: 0.5 }, { symbol: 'QQQ', returnPct: NaN }, { symbol: 'SPY', returnPct: 0.02 }] })
    expect(r.runners.map((x) => x.key)).toEqual(['LQ', 'SPY'])
    expect(r.text).toBe('Behind S&P −1.0 pp')
  })
})
