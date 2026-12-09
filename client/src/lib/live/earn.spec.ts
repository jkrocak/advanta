import { describe, expect, it } from 'vitest'
import { earnMap } from './earn'

// Tue Dec 8, 2026 11:00 PM ET = Dec 9 04:00Z
const NIGHT = Date.parse('2026-12-09T04:00:00Z')
const rows = [
  { symbol: 'LULU', date: '2026-12-08', time: 'after-hours' },
  { symbol: 'AVGO', date: '2026-12-09', time: 'after-hours' },
  { symbol: 'CHWY', date: '2026-12-09', time: 'pre-market' },
  { symbol: 'COST', date: '2026-12-10', time: 'after-hours' },
  { symbol: 'ORCL', date: '2026-12-14', time: 'after-hours' },
  { symbol: 'MU', date: '2026-12-17', time: 'after-hours' },
  { symbol: 'CCL', date: '2026-12-18', time: 'not-supplied' },
]

describe('earnMap (Live earnings flag, display only)', () => {
  it('is empty without data', () => {
    expect(earnMap(null, NIGHT).size).toBe(0)
    expect(earnMap([], NIGHT).size).toBe(0)
  })
  it('counts calendar days in ET and drops past reports and ones beyond the window', () => {
    const m = earnMap(rows, NIGHT)
    expect(m.has('LULU')).toBe(false) // 11 PM ET Dec 8: today's after-hours report is out
    expect(m.get('AVGO')!.label).toBe('E tmrw')
    expect(m.get('COST')!.label).toBe('E 2d')
    expect(m.get('ORCL')!.label).toBe('E 6d')
    expect(m.has('MU')).toBe(false)
    expect(m.get('AVGO')!.title).toBe('Earnings Wed, Dec 9, after the close (Nasdaq calendar). Display only, no rule change.')
  })
  it('shows a pre-market report today only until the 9:30 ET open', () => {
    const before = Date.parse('2026-12-09T14:00:00Z') // 9:00 AM ET
    const after = Date.parse('2026-12-09T15:00:00Z') // 10:00 AM ET
    expect(earnMap(rows, before).get('CHWY')!.label).toBe('E today')
    expect(earnMap(rows, after).has('CHWY')).toBe(false)
    expect(earnMap(rows, after).get('AVGO')!.label).toBe('E today')
    expect(earnMap(rows, after).get('AVGO')!.soon).toBe(true)
  })
  it('shows an after-hours report today until 8 PM ET', () => {
    expect(earnMap(rows, Date.parse('2026-12-09T00:30:00Z')).get('LULU')!.label).toBe('E today') // 7:30 PM ET Dec 8
  })
  it('keeps the earliest report per stock and names an unknown time plainly', () => {
    const m = earnMap([{ symbol: 'X', date: '2026-12-11', time: 'not-supplied' }, { symbol: 'X', date: '2026-12-10', time: null }], NIGHT)
    expect(m.get('X')!.label).toBe('E 2d')
    expect(m.get('X')!.title).toContain('time not given')
  })
})
