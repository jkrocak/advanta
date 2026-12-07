import { describe, expect, it } from 'vitest'
import { bellOf, extOf, isSessionDay } from './bell'

const at = (iso: string) => Date.parse(iso)

describe('bellOf (display only)', () => {
  it('Sunday night counts down to Monday 9:30 ET', () => {
    const b = bellOf(at('2026-12-07T05:20:00Z')) // Sun 12:20 AM ET → Mon 9:30 ET = 9h 10m
    expect(b.state).toBe('closed')
    expect(b.left).toBe('9h 10m')
    expect(b.at).toBe(at('2026-12-07T14:30:00Z'))
    expect(b.title).toContain('today 9:30 AM ET')
    expect(b.frac).toBeGreaterThan(0.8) // since Fri 4 PM close
    expect(b.frac).toBeLessThan(1)
  })
  it('Saturday names the day and the weekend', () => {
    const b = bellOf(at('2026-12-05T17:00:00Z'))
    expect(b.title).toBe('Weekend · opening bell Monday 9:30 AM ET')
    expect(b.left).toBe('1d 21h')
  })
  it('last 10 minutes show m:ss and soon', () => {
    const b = bellOf(at('2026-12-07T14:25:28Z'))
    expect(b.left).toBe('4:32')
    expect(b.soon).toBe(true)
  })
  it('open: counts to the close, rings for the first minute', () => {
    const b = bellOf(at('2026-12-07T14:30:20Z'))
    expect(b.state).toBe('open')
    expect(b.rang).toBe('open')
    expect(b.left).toBe('6h 30m')
    const m = bellOf(at('2026-12-07T17:45:00Z'))
    expect(m.rang).toBe(null)
    expect(m.frac).toBeCloseTo(0.5, 5)
  })
  it('close rings for a minute after 4 PM, then counts to tomorrow', () => {
    const b = bellOf(at('2026-12-07T21:00:30Z'))
    expect(b.state).toBe('closed')
    expect(b.rang).toBe('close')
    expect(b.title).toContain('tomorrow')
  })
  it('skips Christmas and uses the 1 PM early close on Christmas Eve', () => {
    expect(isSessionDay('2026-12-25')).toBe(false)
    const eve = bellOf(at('2026-12-24T17:00:00Z')) // Thu noon ET
    expect(eve.state).toBe('open')
    expect(eve.left).toBe('1h 00m')
    expect(eve.title).toContain('early close')
    const after = bellOf(at('2026-12-24T19:00:00Z')) // 2 PM ET, closed
    expect(after.state).toBe('closed')
    expect(after.title.startsWith('Market closed · opening bell Monday 9:30 AM ET')).toBe(true)
    const xmas = bellOf(at('2026-12-25T15:00:00Z'))
    expect(xmas.title.startsWith('Market holiday')).toBe(true)
  })
  it('DST change: March 2027 open stays 9:30 ET', () => {
    const b = bellOf(at('2027-03-15T13:00:00Z')) // Mon 9:00 EDT
    expect(b.at).toBe(at('2027-03-15T13:30:00Z'))
    expect(b.left).toBe('30m')
  })
  it('extended sessions (23/5): overnight, pre-market, after-hours, none on weekends and holidays', () => {
    expect(extOf(at('2026-12-07T05:20:00Z'))).toBe('overnight') // Mon 12:20 AM ET
    expect(extOf(at('2026-12-07T02:30:00Z'))).toBe('overnight') // Sun 9:30 PM ET, Monday trades
    expect(extOf(at('2026-12-07T13:20:00Z'))).toBe('pre') // Mon 8:20 AM ET
    expect(extOf(at('2026-12-07T15:00:00Z'))).toBe(null) // regular hours
    expect(bellOf(at('2026-12-07T15:00:00Z')).ext).toBe(null)
    expect(extOf(at('2026-12-07T22:00:00Z'))).toBe('after') // Mon 5 PM ET
    expect(extOf(at('2026-12-08T01:30:00Z'))).toBe('pause') // Mon 8:30 PM ET daily pause
    expect(extOf(at('2026-12-05T17:00:00Z'))).toBe(null) // Saturday
    expect(extOf(at('2026-12-06T01:30:00Z'))).toBe(null) // Sat 8:30 PM ET
    expect(extOf(at('2026-12-05T01:30:00Z'))).toBe('pause') // Fri Dec 4 8:30 PM ET daily pause
    expect(extOf(at('2026-12-05T02:30:00Z'))).toBe(null) // Fri Dec 4 9:30 PM ET, week over
    expect(extOf(at('2026-12-25T15:00:00Z'))).toBe(null) // Christmas
    expect(extOf(at('2026-12-24T19:00:00Z'))).toBe('after') // early close 1 PM, 2 PM ET
    const b = bellOf(at('2026-12-07T13:20:00Z'))
    expect(b.ext).toBe('pre')
    expect(b.title).toBe('Market closed · opening bell today 9:30 AM ET · Pre-market session (4:00 to 9:30 AM ET)')
  })
})
