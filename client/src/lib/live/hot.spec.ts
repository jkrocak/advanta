import { describe, expect, it } from 'vitest'
import { hotHand, HOT_MIN_R } from './hot'

const c = (symbol: string, price: number, extra: Record<string, unknown> = {}) => ({ key: symbol, symbol, strats: [{}], entry: 100, stop: 90, target: null, price, ...extra })

describe('hotHand (Live flame, display only)', () => {
  it('is null without data or when nothing is +0.5R', () => {
    expect(hotHand(null)).toBeNull()
    expect(hotHand([])).toBeNull()
    expect(hotHand([c('AAA', 104), c('BBB', 95)])).toBeNull()
    expect(HOT_MIN_R).toBe(0.5)
  })
  it('picks the trade furthest along in R', () => {
    const h = hotHand([c('AAA', 106), c('BBB', 112), c('CCC', 99)])!
    expect(h.key).toBe('BBB')
    expect(h.label).toBe('+1.2R')
    expect(h.title).toContain('BBB')
  })
  it('skips pending, multi-strategy and stop-less cards', () => {
    expect(hotHand([c('AAA', 120, { pending: true }), c('BBB', 120, { strats: [{}, {}] }), c('CCC', 120, { stop: null })])).toBeNull()
  })
  it('breaks ties by symbol so it never flickers', () => {
    expect(hotHand([c('ZZZ', 110), c('AAA', 110)])!.key).toBe('AAA')
  })
})
