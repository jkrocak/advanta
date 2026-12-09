import { describe, expect, it } from 'vitest'
import { p3Of, sessionClock } from './p3'

const at = (iso: string) => Date.parse(iso) // UTC; CT is UTC-6 in December

describe('p3 (Power of Three chip)', () => {
  it('maps the clock to the session day: 18:00 CT starts the next day', () => {
    expect(sessionClock(at('2026-12-09T13:25:00Z'))).toEqual({ date: '2026-12-09', min: 7 * 60 + 25 })
    expect(sessionClock(at('2026-12-09T00:30:00Z'))).toEqual({ date: '2026-12-09', min: -330 }) // Tue 18:30 CT
    expect(sessionClock(at('2026-12-12T15:00:00Z'))).toBeNull() // Saturday
    expect(sessionClock(at('2026-12-14T00:30:00Z'))?.date).toBe('2026-12-14') // Sunday 18:30 CT → Monday's Asia
  })
  it('pre-open with no reads: London live, both pips waiting', () => {
    const p = p3Of({ days: [], instruments: ['ES=F', 'NQ=F'] }, at('2026-12-09T13:25:00Z'))
    expect(p.has).toBe(true)
    expect(p.phase).toBe('london')
    expect(p.segs.map((s) => s.fill)).toEqual([1, (445 - 60) / 450, 0])
    expect(p.pips.map((x) => [x.short, x.tone])).toEqual([['ES', 'wait'], ['NQ', 'wait']])
    expect(p.text).toBe('London 86%')
    expect(p.title).toContain('first read after 08:30 CT')
  })
  it('reads stored days for today only', () => {
    const days = [
      { date: '2026-12-09', symbol: 'ES=F', status: 'watching', sweep: 'low' },
      { date: '2026-12-09', symbol: 'NQ=F', status: 'signal', side: 'long', traded: true, tradeNote: 'entered 1.2 units at 26600.00 (risk)' },
      { date: '2026-12-08', symbol: 'ES=F', status: 'signal', traded: true },
    ]
    const p = p3Of({ days, instruments: ['ES=F', 'NQ=F'] }, at('2026-12-09T15:00:00Z'))
    expect(p.phase).toBe('ny')
    expect(p.pips.map((x) => x.tone)).toEqual(['watch', 'in'])
    expect(p.title).toContain('ES=F: London swept the Asia low; swept, watching')
    expect(p.title).toContain('NQ=F: long entered (entered 1.2 units')
  })
  it('short signal is observed only; no-sweep is quiet; after 15:00 CT it is done', () => {
    const days = [
      { date: '2026-12-09', symbol: 'ES=F', status: 'signal', side: 'short', decided: true },
      { date: '2026-12-09', symbol: 'NQ=F', status: 'no-sweep', sweep: 'none' },
    ]
    const p = p3Of({ days }, at('2026-12-09T22:00:00Z')) // 16:00 CT
    expect(p.phase).toBe('done')
    expect(p.text).toBe('Done')
    expect(p.segs.every((s) => s.fill === 1)).toBe(true)
    expect(p.pips.map((x) => x.tone)).toEqual(['obs', 'none'])
  })
  it('weekend: hidden', () => {
    expect(p3Of({ days: [] }, at('2026-12-12T18:00:00Z')).has).toBe(false)
  })
})
