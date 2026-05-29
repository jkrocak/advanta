import { describe, it, expect } from 'vitest'
import { computeRsi } from './rsi.indicator'

function risingPrices(n: number, start = 100): number[] {
  return Array.from({ length: n }, (_, i) => start + i)
}

function fallingPrices(n: number, start = 100): number[] {
  return Array.from({ length: n }, (_, i) => start - i)
}

describe('computeRsi', () => {
  it('output length matches input length', () => {
    const closes = risingPrices(50)
    const { rsi } = computeRsi(closes)
    expect(rsi).toHaveLength(50)
  })

  it('returns 100 for flat prices (avgLoss=0 guard returns max)', () => {
    // When all prices are identical, avgLoss=0 triggers the zero-division guard → RSI=100
    const flat = Array(30).fill(100)
    const { rsi } = computeRsi(flat)
    expect(rsi[rsi.length - 1]).toBe(100)
  })

  it('approaches 100 for consistently rising prices', () => {
    const { rsi } = computeRsi(risingPrices(30))
    expect(rsi[rsi.length - 1]).toBeGreaterThan(99)
  })

  it('approaches 0 for consistently falling prices', () => {
    const { rsi } = computeRsi(fallingPrices(30))
    expect(rsi[rsi.length - 1]).toBeLessThan(1)
  })

  it('flags overbought when RSI > 70', () => {
    const { overbought } = computeRsi(risingPrices(30))
    expect(overbought).toBe(true)
  })

  it('flags oversold when RSI < 30', () => {
    const { oversold } = computeRsi(fallingPrices(30))
    expect(oversold).toBe(true)
  })

  it('marks overbought for flat prices (RSI=100 from avgLoss=0 guard)', () => {
    const { overbought, oversold } = computeRsi(Array(30).fill(100))
    expect(overbought).toBe(true)
    expect(oversold).toBe(false)
  })

  it('respects custom period', () => {
    const closes = risingPrices(50)
    const { rsi: rsi14 } = computeRsi(closes, 14)
    const { rsi: rsi7 } = computeRsi(closes, 7)
    // Both should have 50 entries
    expect(rsi14).toHaveLength(50)
    expect(rsi7).toHaveLength(50)
  })
})
