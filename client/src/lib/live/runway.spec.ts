import { describe, it, expect } from 'vitest'
import { runway } from './runway'

describe('runway (R track on In Trades cards)', () => {
  it('places price between stop and target', () => {
    const w = runway({ entry: 100, price: 105, stop: 95, target: 110, symbol: 'AAA' })!
    expect(w.hasTarget).toBe(true)
    expect(w.r).toBeCloseTo(1)
    expect(w.e).toBeCloseTo(1 / 3)
    expect(w.p).toBeCloseTo(2 / 3)
    expect(w.tone).toBe('up')
    expect(w.title).toContain('target $110.00 (+2.0R)')
    expect(w.title).toContain('Display only')
  })
  it('uses +1R as the right end when there is no target', () => {
    const w = runway({ entry: 100, price: 98, stop: 92, target: null })!
    expect(w.hasTarget).toBe(false)
    expect(w.e).toBeCloseTo(0.5)
    expect(w.r).toBeCloseTo(-0.25)
    expect(w.p).toBeCloseTo(0.375)
    expect(w.tone).toBe('down')
    expect(w.title).toContain('no fixed target')
  })
  it('clamps beyond the ends', () => {
    expect(runway({ entry: 100, price: 80, stop: 95, target: 110 })!.p).toBe(0)
    expect(runway({ entry: 100, price: 130, stop: 95, target: 110 })!.p).toBe(1)
    expect(runway({ entry: 100, price: 130, stop: 95, target: 110 })!.title).toContain('past the target')
  })
  it('is flat near the entry', () => {
    expect(runway({ entry: 100, price: 100.1, stop: 95 })!.tone).toBe('flat')
  })
  it('returns null for pending or bad data', () => {
    expect(runway({ entry: 100, price: 101, stop: 95, pending: true })).toBeNull()
    expect(runway({ entry: 100, price: 101, stop: null })).toBeNull()
    expect(runway({ entry: 100, price: 101, stop: 100 })).toBeNull()
    expect(runway({ entry: 0, price: 1, stop: -1 })).toBeNull()
    expect(runway({ entry: 100, price: 101, stop: 95, target: 90 })!.hasTarget).toBe(false)
  })
})
