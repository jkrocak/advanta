import { describe, expect, it } from 'vitest'
import { formOf, FORM_PIPS } from './form'

const c = (symbol: string, exitDate: string, pnl: number, r: number | null = null, exitReason = 'stop') => ({ _id: symbol + exitDate, symbol, sleeveName: 'Double 7', exitDate, pnl, r, exitReason })

describe('formOf (Live form guide chip, display only)', () => {
  it('is empty with no closed trades', () => {
    expect(formOf(null).has).toBe(false)
    expect(formOf({ closed: [] }).has).toBe(false)
    expect(formOf({ closed: [{ symbol: 'X', pnl: null }] }).has).toBe(false)
  })
  it('shows the last five, newest on the right, with the won-lost count and streak', () => {
    const closed = [
      c('ABT', '2026-12-09', 16.34, 0.49, 'signal'), c('AAPL', '2026-12-09', 3.53, 0.13, 'signal'), c('TGT', '2026-12-09', -12.73, -0.44, 'signal'),
      c('OKTA', '2026-12-07', -37.23, -1), c('UBER', '2026-12-07', -10.05, -1), c('CRDO', '2026-12-07 09:30', -29.92, -1), c('COIN', '2026-12-04 09:30', -19.46, -1),
    ]
    const f = formOf({ closed, closedTotal: 7 })
    expect(f.has).toBe(true)
    expect(f.pips).toHaveLength(FORM_PIPS)
    // same-day exits break by symbol: AAPL, ABT, TGT newest first -> on screen ... TGT, ABT, AAPL
    expect(f.pips.map((p) => p.symbol)).toEqual(['OKTA', 'CRDO', 'TGT', 'ABT', 'AAPL'])
    expect(f.pips.map((p) => p.tone)).toEqual(['l', 'l', 'l', 'w', 'w'])
    expect(f.won).toBe(2)
    expect(f.lost).toBe(5)
    expect(f.text).toBe('2–5')
    expect(f.streak).toEqual({ tone: 'w', n: 2 })
    expect(f.hot).toBe(false)
    expect(f.title).toContain('ABT · Double 7 · +$16.34 (+0.49R) · signal exit Dec 9')
    expect(f.title).toContain('Closed (all): 2 won, 5 lost, net −$89.52. Streak: 2 wins.')
    expect(f.title).toContain('Display only.')
  })
  it('lights up from three wins in a row and handles even trades', () => {
    const f = formOf({ closed: [c('A', '2026-12-10', 1), c('B', '2026-12-09', 2), c('C', '2026-12-08', 3), c('D', '2026-12-07', 0)] })
    expect(f.hot).toBe(true)
    expect(f.streak).toEqual({ tone: 'w', n: 3 })
    expect(f.pips.map((p) => p.tone)).toEqual(['e', 'w', 'w', 'w'])
    expect(f.text).toBe('3–0')
    const g = formOf({ closed: [c('A', '2026-12-10', -1)] })
    expect(g.hot).toBe(false)
    expect(g.title).toContain('Streak: 1 loss.')
  })
  it('notes when only part of the history is in the payload', () => {
    const f = formOf({ closed: [c('A', '2026-12-10', 5)], closedTotal: 120 })
    expect(f.title).toContain('Closed (last 1 of 120)')
  })
  it('keeps the key steady between polls and changes it on a new close', () => {
    const a = formOf({ closed: [c('A', '2026-12-09', 1)] }).key
    expect(formOf({ closed: [c('A', '2026-12-09', 1)] }).key).toBe(a)
    expect(formOf({ closed: [c('B', '2026-12-10', 1), c('A', '2026-12-09', 1)] }).key).not.toBe(a)
  })
})
