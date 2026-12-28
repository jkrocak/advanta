import { describe, expect, it } from 'vitest'
import { liquidityMap, miniLiquidity, nearestZones, orderBlocks, swings, vwapSeries, profileRows, zonesAt, type LiqBar } from './liquidity'
// the parity check against the Flow view's own order-block code is in server/src/lquid/flow/flow.liquidity-parity.spec.ts

/** a swing high, a down candle, then a strong leg up that breaks it */
export const OB_BARS: LiqBar[] = [
  { o: 100, h: 101, l: 99, c: 100.5, v: 100 }, { o: 100.5, h: 103, l: 100, c: 102.5, v: 100 }, { o: 102.5, h: 105, l: 102, c: 104, v: 100 },
  { o: 104, h: 104.5, l: 101, c: 101.5, v: 100 }, { o: 101.5, h: 102, l: 100, c: 101, v: 100 }, { o: 101, h: 101.5, l: 99.5, c: 100, v: 100 },
  { o: 100, h: 106, l: 100, c: 105.8, v: 100 }, { o: 105.8, h: 108, l: 105, c: 107.5, v: 100 }, { o: 107.5, h: 109, l: 106, c: 108, v: 100 },
  { o: 108, h: 109.5, l: 107, c: 109, v: 100 },
]
const bar = (o: number, h: number, l: number, c: number, v = 100): LiqBar => ({ o, h, l, c, v })
/** a gentle zig-zag with two equal highs at 110 and an untested swing low at 90 */
const zig: LiqBar[] = [
  bar(100, 101, 99, 100), bar(100, 104, 99, 103), bar(103, 110, 102, 108), bar(108, 107, 100, 101), bar(101, 103, 90, 95),
  bar(95, 100, 94, 99), bar(99, 105, 98, 104), bar(104, 110, 103, 106), bar(106, 107, 100, 101), bar(101, 104, 97, 98),
  bar(98, 103, 96, 102), bar(102, 104, 98, 100),
]

describe('liquidity map (LQ-17)', () => {
  it('finds Flow-rule swings: 2 bars each side, strictly', () => {
    const s = swings(zig)
    expect(s.highs.map((x) => x.price)).toEqual([110, 110])
    expect(s.lows.map((x) => x.price)).toContain(90)
  })

  it('marks equal highs once (not as two swings) and an untested swing low', () => {
    const m = liquidityMap(zig)
    const eqh = m.zones.filter((z) => z.kind === 'eqh')
    expect(eqh).toHaveLength(1)
    expect(eqh[0]).toMatchObject({ lo: 110, hi: 110, side: 'above' })
    expect(m.zones.some((z) => z.kind === 'swh')).toBe(false)
    expect(m.zones.find((z) => z.kind === 'swl' && z.lo === 90)?.side).toBe('below')
  })

  it('drops a swing that a later bar traded through', () => {
    const taken = [...zig, bar(100, 112, 99, 111)]
    expect(liquidityMap(taken).zones.some((z) => z.kind === 'eqh')).toBe(false)
  })

  it('VWAP is sum(TP x V) / sum(V), anchored at the first bar', () => {
    const v = vwapSeries([bar(10, 12, 8, 10, 100), bar(10, 15, 9, 12, 300)])
    expect(v[0]).toBeCloseTo(10)
    expect(v[1]).toBeCloseTo((10 * 100 + 12 * 300) / 400)
    expect(vwapSeries([bar(1, 1, 1, 1, 0)])[0]).toBeNull()
  })

  it('volume profile spreads each bar over the rows it touches; the busiest row is the POC', () => {
    const p = profileRows([bar(10, 20, 10, 15, 280), bar(15, 12, 11, 12, 1000)])!
    expect(p.rows.reduce((a, b) => a + b, 0)).toBeCloseTo(1280)
    expect(p.lo + (p.poc + 0.5) * p.step).toBeGreaterThan(11)
    expect(p.lo + (p.poc + 0.5) * p.step).toBeLessThan(12.5)
  })

  it('order blocks: a down candle before a leg up that breaks the last swing high', () => {
    const z = orderBlocks(OB_BARS)
    expect(z).toEqual([{ side: 'bull', low: 99.5, high: 101.5, k: 5, state: 'untested' }])
  })

  it('keeps at most 3 zones each side, nearest first, and finds zones at a price', () => {
    const m = liquidityMap(zig)
    for (const s of ['above', 'below'] as const) {
      const d = m.zones.filter((z) => z.side === s).map((z) => z.dist)
      expect(d.length).toBeLessThanOrEqual(3)
      expect([...d].sort((a, c) => a - c)).toEqual(d)
    }
    expect(zonesAt(m, 109.5, 110.5).some((z) => z.kind === 'eqh')).toBe(true)
  })

  it('too few bars or junk gives an empty map, never NaN', () => {
    expect(liquidityMap([bar(1, 2, 0.5, 1.5)]).zones).toEqual([])
    expect(liquidityMap([{ o: NaN, h: 1, l: 1, c: 1, v: 1 }]).price).toBeNull()
  })

  it('small charts get the nearest zone each side, inside the chart', () => {
    const near = nearestZones(liquidityMap(zig))
    expect(near.filter((z) => z.side === 'above').length).toBeLessThanOrEqual(1)
    expect(near.filter((z) => z.side === 'below').length).toBeLessThanOrEqual(1)
    const marks = miniLiquidity(zig, 200, (v) => 60 - ((v - 85) / 30) * 60)
    expect(marks.length).toBe(near.length)
    for (const m of marks) { expect(m.x).toBeGreaterThanOrEqual(0); expect(m.x).toBeLessThan(200); expect(Number.isFinite(m.y)).toBe(true) }
  })
})
