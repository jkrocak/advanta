import { describe, expect, it } from 'vitest'
import { arc, bands, buildBaro, frac, needleDeg, pick, sparkPts, trails, vixZone, FNG_BANDS } from './baro'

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

describe('barometer trails and the fear streak (display only, stored values)', () => {
  const trend = [
    { d: '2026-12-01', vix: 17.1, fng: 30 }, { d: '2026-12-02', vix: 18.0, fng: 22 }, { d: '2026-12-03', vix: 18.46, fng: null },
    { d: '2026-12-04', vix: 21.67, fng: 6 }, { d: '2026-12-05', vix: 21.67, fng: 9 }, { d: '2026-12-06', vix: 21.67, fng: 8 },
  ]
  it('VIX keeps market days only (no weekend copies); F&G one per stored day; gaps skipped, never filled', () => {
    const t = trails(trend)
    expect(t.vixTrail).toEqual([17.1, 18.0, 18.46, 21.67])
    expect(t.fngTrail).toEqual([30, 22, 6, 9, 8])
    expect(t.fearStreak).toBe(4) // Dec 6, 5, 4 and Dec 2 (Dec 3 has no value, skipped); Dec 1 is 30
  })
  it('streak is 0 when the newest reading is above 25, and trails cap at n', () => {
    expect(trails([...trend, { d: '2026-12-07', vix: 20, fng: 40 }]).fearStreak).toBe(0)
    expect(trails(trend, 2).fngTrail).toEqual([9, 8])
    expect(trails(undefined)).toEqual({ vixTrail: [], fngTrail: [], fearStreak: 0 })
  })
  it('spark points scale min..max into the box; fewer than 2 points draws nothing; flat sits mid-height', () => {
    expect(sparkPts([1])).toBe('')
    expect(sparkPts([0, 10], 100, 18, 2)).toBe('0.0,16.0 100.0,2.0')
    expect(sparkPts([5, 5], 100, 18)).toBe('0.0,9.0 100.0,9.0')
  })
  it('buildBaro carries the trails from the journal trend', () => {
    const b = buildBaro({ days: [{ date: '2026-12-06', fng: { v: 8, label: 'Extreme Fear' } }], trend })!
    expect(b.fearStreak).toBe(4)
    expect(b.fngTrail.at(-1)).toBe(8)
  })
})
