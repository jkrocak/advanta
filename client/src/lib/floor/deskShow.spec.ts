import { describe, expect, it } from 'vitest'
import { DESK_SHOW, deskShowAt, deskShowPhase, deskShowStocks, deskShowTone, deskTier, deskUpCount } from './deskShow'

const S = deskShowStocks([{ symbol: 'AAA' }, { symbol: 'BBB' }, { symbol: 'CCC' }], (s) => ({ AAA: 0.012, BBB: -0.03, CCC: 0.00004 } as Record<string, number>)[s])
// the rotation mechanics are tested at fixed values; the live defaults are checked once below
const D = 6000, F = 300
const show = (s: typeof S, t: number, o: Parameters<typeof deskShowAt>[2] = {}) => deskShowAt(s, t, { dwellMs: D, fadeMs: F, ...o })

describe('deskShowStocks', () => {
  it('keeps the ranked order, each symbol once, with its day change (null when unknown)', () => {
    expect(deskShowStocks([{ symbol: 'X' }, { symbol: 'Y' }, { symbol: 'X' }, { symbol: '' }], (s) => (s === 'X' ? 0.01 : NaN))).toEqual([{ symbol: 'X', day: 0.01 }, { symbol: 'Y', day: null }])
    expect(deskShowStocks(undefined)).toEqual([])
    expect(deskShowStocks([{ symbol: 'Z' }])).toEqual([{ symbol: 'Z', day: null }])
  })
})

describe('deskShowAt', () => {
  it('rotates through the list every dwell, most important first', () => {
    expect(DESK_SHOW).toEqual({ dwellMs: 20_000, fadeMs: 0 })
    expect(show(S, 1000).stock?.symbol).toBe('AAA')
    expect(show(S, D + 1000).stock?.symbol).toBe('BBB')
    expect(show(S, 2 * D + 1000).stock?.symbol).toBe('CCC')
    expect(show(S, 3 * D + 1000).stock?.symbol).toBe('AAA')
  })
  it('cross-fades from the previous stock for fadeMs after each switch, then settles', () => {
    const a = show(S, D + F / 2)
    expect(a.index).toBe(1); expect(a.prevIndex).toBe(0); expect(a.prev?.symbol).toBe('AAA'); expect(a.fade).toBeCloseTo(0.5)
    expect(show(S, D).fade).toBe(0) // the first instant of the fade: the incoming stock has no weight yet
    expect(show(S, D).prev?.symbol).toBe('AAA')
    const b = show(S, D + F)
    expect(b).toMatchObject({ index: 1, prev: null, prevIndex: -1, fade: 0 })
    expect(show(S, 3 * D + 10).prev?.symbol).toBe('CCC') // wraps round
  })
  it('the tone follows the stock shown, switching to the incoming one when its fade starts', () => {
    expect(show(S, 1000).tone).toBe('up')
    expect(show(S, D - 1).tone).toBe('up')
    expect(show(S, D + 1).tone).toBe('down') // fading in BBB: already BBB's tone
    expect(show(S, D + 1000).tone).toBe('down')
    expect(show(S, 2 * D + 1000).tone).toBe('flat') // CCC: 0.00% once rounded
  })
  it('reduced motion: the first stock, no rotation, no fade, its tone', () => {
    for (const t of [0, D + 10, 2 * D + 1000, 123456789]) expect(show(S, t, { reduced: true, phaseMs: 2500 })).toEqual({ index: 0, stock: S[0], prevIndex: -1, prev: null, fade: 0, tone: 'up' })
  })
  it('a per-desk phase offset moves the switch, so desks do not change together', () => {
    const n = 4, ph = [0, 1, 2, 3].map((i) => deskShowPhase(i, n, D))
    expect(ph).toEqual([0, D / 4, D / 2, (3 * D) / 4])
    const at = (t: number) => ph.map((p) => show(S, t, { phaseMs: p }).index)
    expect(at(1000)).toEqual([0, 0, 0, 0])
    expect(at(5000)).toEqual([0, 1, 1, 1]) // the desks switch one after another
    // at any moment at most one of the four desks is in its fade
    for (let t = 0; t < 2 * D; t += 50) expect(ph.filter((p) => show(S, t, { phaseMs: p }).prev).length).toBeLessThanOrEqual(1)
    expect(deskShowPhase(0, 0)).toBe(0)
  })
  it('one stock stays on, no fade; the dwell and fade can be set', () => {
    expect(show(S.slice(0, 1), D + 10)).toMatchObject({ index: 0, prev: null, fade: 0, tone: 'up' })
    expect(deskShowAt(S, 7000 + 100, { dwellMs: 7000, fadeMs: 0 })).toMatchObject({ index: 1, prev: null, fade: 0 })
    expect(deskShowAt(S, 1000 + 250, { dwellMs: 1000, fadeMs: 500 }).fade).toBeCloseTo(0.5)
  })
  it('the open P&L is the colour only when there is nothing to show', () => {
    expect(deskShowAt([], 1000, { fallbackPnl: -12 })).toEqual({ index: -1, stock: null, prevIndex: -1, prev: null, fade: 0, tone: 'down' })
    expect(deskShowAt([], 1000)).toMatchObject({ tone: 'flat' })
    expect(deskShowAt(S, 1000, { fallbackPnl: -12 }).tone).toBe('up') // a stock on screen wins over the P&L
    expect(deskShowAt([{ symbol: 'Q', day: null }], 1000, { fallbackPnl: 5 }).tone).toBe('up') // no day value: the P&L
  })
})

describe('deskShowTone', () => {
  it('up/down/flat from the day change, 0.00% once rounded is flat', () => {
    expect(deskShowTone(0.0001)).toBe('up')
    expect(deskShowTone(-0.0001)).toBe('down')
    expect(deskShowTone(0.000049)).toBe('flat')
    expect(deskShowTone(0, 50)).toBe('flat') // a real 0.00% is the stock's tone, not the P&L's
  })
  it('falls back to the open P&L only without a day value', () => {
    expect(deskShowTone(null, -3)).toBe('down')
    expect(deskShowTone(undefined, 3)).toBe('up')
    expect(deskShowTone(NaN, 0.001)).toBe('flat')
    expect(deskShowTone(null)).toBe('flat')
  })
})

describe('deskUpCount', () => {
  it('counts the desk list, not the rotation', () => {
    expect(deskUpCount(S)).toEqual({ up: 1, held: 3 })
    expect(deskUpCount([{ day: 0.02 }, { day: 0.01 }, { day: null }, {}])).toEqual({ up: 2, held: 4 })
    expect(deskUpCount([])).toEqual({ up: 0, held: 0 })
    expect(deskUpCount(undefined)).toEqual({ up: 0, held: 0 })
  })
})

describe('deskTier', () => {
  it('follows the scene layout: the front row fills first', () => {
    expect([0, 1, 2].map((i) => deskTier(i, 3))).toEqual(['front', 'front', 'front'])
    expect([0, 1, 2, 3, 4].map((i) => deskTier(i, 5))).toEqual(['front', 'front', 'back', 'back', 'back'])
    // 10 desks: 3 front, 3 mid, 4 back (the extra one nearest the wall)
    expect(Array.from({ length: 10 }, (_, i) => deskTier(i, 10))).toEqual(['front', 'front', 'front', 'mid', 'mid', 'mid', 'back', 'back', 'back', 'back'])
  })
})
