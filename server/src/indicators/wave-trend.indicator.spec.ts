import { describe, it, expect } from 'vitest'
import { computeWaveTrend } from './wave-trend.indicator'
import type { OHLCV } from '../market-data/market-data.types'

function makeCandles(n: number, priceFunc: (i: number) => number): OHLCV[] {
  return Array.from({ length: n }, (_, i) => {
    const close = priceFunc(i)
    return { time: i, open: close, high: close * 1.001, low: close * 0.999, close, volume: 1000 }
  })
}

describe('computeWaveTrend', () => {
  it('wt1 and wt2 length match candle count', () => {
    const candles = makeCandles(60, i => 100 + Math.sin(i) * 5)
    const { wt1, wt2 } = computeWaveTrend(candles)
    expect(wt1).toHaveLength(60)
    expect(wt2).toHaveLength(60)
  })

  it('crosses array contains only up/down directions', () => {
    const candles = makeCandles(60, i => 100 + Math.sin(i * 0.4) * 10)
    const { crosses } = computeWaveTrend(candles)
    expect(Array.isArray(crosses)).toBe(true)
    for (const cross of crosses) {
      expect(['up', 'down']).toContain(cross.direction)
      expect(cross.index).toBeGreaterThan(0)
      expect(cross.index).toBeLessThan(60)
    }
  })

  it('returns empty crosses for perfectly flat prices', () => {
    const candles = makeCandles(60, () => 100)
    const { crosses } = computeWaveTrend(candles)
    // Flat price → no signal crosses
    expect(crosses).toHaveLength(0)
  })

  it('wt1 tracks price trend direction', () => {
    const rising = makeCandles(60, i => 50 + i)
    const falling = makeCandles(60, i => 110 - i)
    const { wt1: wt1Up } = computeWaveTrend(rising)
    const { wt1: wt1Down } = computeWaveTrend(falling)
    // Rising prices → WT1 positive territory
    expect(wt1Up[59]).toBeGreaterThan(0)
    // Falling prices → WT1 negative territory
    expect(wt1Down[59]).toBeLessThan(0)
  })

  it('accepts custom channelLength and avgLength', () => {
    const candles = makeCandles(60, i => 100 + Math.sin(i) * 5)
    const { wt1, wt2 } = computeWaveTrend(candles, 9, 14)
    expect(wt1).toHaveLength(60)
    expect(wt2).toHaveLength(60)
  })
})
