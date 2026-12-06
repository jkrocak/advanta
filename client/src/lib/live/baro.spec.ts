import { describe, expect, it } from 'vitest'
import { arc, bands, buildBaro, frac, needleDeg, pick, vixZone, FNG_BANDS } from './baro'

// shaped like GET /api/lquid/journal (Sat Dec 5 2026: stocks closed, so the weekend entry has no day change)
const days = [
  { date: '2026-12-05', m: { VIX: { v: 21.67, chg: null, asOf: '2026-12-04' }, SPX: { v: 7297.07, chg: null, asOf: '2026-12-04' }, BTC: { v: 43027.3, chg: -0.0514, prev: 45358.3, asOf: '2026-12-05' } }, fng: { v: 9, label: 'Extreme Fear', asOf: '2026-12-05' }, halving: { daysToNext: 503, daysToEntry: 3, phase: 'before-window' } },
  { date: '2026-12-04', m: { VIX: { v: 21.67, chg: 0.1739, prev: 18.46, asOf: '2026-12-04' }, SPX: { v: 7297.07, chg: -0.0147, prev: 7405.98, asOf: '2026-12-04' }, TNX: { v: 5.022, chg: -0.0106, prev: 5.076, asOf: '2026-12-04' } }, fng: { v: 6, label: 'Extreme Fear' } },
]

describe('market barometer (display only)', () => {
  it('takes the newest day that has a day change, so a weekend shows Friday\'s move', () => {
    expect(pick(days, 'SPX')).toEqual({ v: 7297.07, chg: -0.0147, prev: 7405.98, asOf: '2026-12-04' })
    expect(pick(days, 'BTC')!.asOf).toBe('2026-12-05')
    expect(pick(days, 'NDX')).toBeNull()
  })
  it('builds the panel from stored values only and leaves missing ones out', () => {
    const b = buildBaro({ days, extremes: [{ id: 'btc_hi', v: 124752.53, d: '2025-10-06' }] })!
    expect(b.key).toBe('2026-12-05')
    expect(b.vix).toMatchObject({ v: 21.67, chg: 0.1739, zone: 'Elevated' })
    expect(b.fng).toEqual({ v: 9, label: 'Extreme Fear', asOf: '2026-12-05' })
    expect(b.ndx).toBeNull()
    expect(b.btc!.fromHigh).toBeCloseTo(43027.3 / 124752.53 - 1, 6)
    expect(b.halving).toEqual({ daysToNext: 503, daysToEntry: 3 })
    expect(b.stocksAsOf).toBe('2026-12-04')
    expect(b.cryptoAsOf).toBe('2026-12-05')
  })
  it('no journal, no panel', () => {
    expect(buildBaro(null)).toBeNull()
    expect(buildBaro({ days: [] })).toBeNull()
    expect(buildBaro({ days: [{ date: '2026-12-05', m: {} }] })).toBeNull()
  })
  it('a passed halving mark is not shown as a countdown', () => {
    expect(buildBaro({ days: [{ ...days[0], halving: { daysToNext: 400, daysToEntry: -100 } }] })!.halving).toEqual({ daysToNext: 400, daysToEntry: null })
  })
  it('VIX bands and gauge geometry', () => {
    expect([12, 17, 21.67, 35].map(vixZone)).toEqual(['Calm', 'Normal', 'Elevated', 'High stress'])
    expect(frac(5, 10, 45)).toBe(0); expect(frac(99, 10, 45)).toBe(1)
    expect(needleDeg(0)).toBe(-90); expect(needleDeg(0.5)).toBe(0); expect(needleDeg(1)).toBe(90)
    expect(arc(0, 1)).toBe('M12.00 60.00 A48 48 0 0 1 108.00 60.00')
    expect(bands(FNG_BANDS, 0, 100)).toHaveLength(5)
  })
})
