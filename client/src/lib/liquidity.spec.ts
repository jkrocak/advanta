import { describe, expect, it } from 'vitest'
import { heatAt, heatColor, heatLevels, heatRuns, liquidityHeat, liquidityMap, miniHeat, LIQ_HELP, orderBlocks, swings, vwapSeries, profileRows, zonesAt, type LiqBar } from './liquidity'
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

  it('heatmap: a level runs from the bar after it formed until price trades through it', () => {
    // bar 1 makes a high of 110; bars 2-3 stay under it; bar 4 trades through it
    const b = [bar(100, 104, 99, 103), bar(103, 110, 102, 104), bar(104, 106, 101, 102), bar(102, 105, 100, 104), bar(104, 112, 103, 111)]
    const L = heatLevels(b).find((l) => l.lo === 110 && l.hi === 110)!
    expect(L.from).toBe(1); expect(L.to).toBe(4)
    const h = liquidityHeat(b, 95, 115, 20)!, r = Math.floor((110 - 95) / 1)
    expect(heatAt(h, r, 1)).toBe(0) // not before it formed
    expect(heatAt(h, r, 2)).toBeGreaterThan(0); expect(heatAt(h, r, 3)).toBeGreaterThan(0)
    // the new high of 112 is never taken, so it runs to the last bar; nothing is drawn at bar 4 for the 110 level beyond its neighbours
    expect(heatLevels(b).find((l) => l.lo === 112)!.to).toBe(b.length)
  })

  it('heatmap: heavier volume weighs more, strengths stay 0..1, the scale runs purple to yellow', () => {
    const base = Array.from({ length: 12 }, (_, i) => bar(100, 101 + (i % 3), 99 - (i % 2), 100.5, 100))
    const heavy = base.map((x, i) => (i === 4 ? { ...x, h: 108, v: 400 } : x)), light = base.map((x, i) => (i === 4 ? { ...x, h: 108, v: 100 } : x))
    const w = (bs: typeof base) => heatLevels(bs).find((l) => l.lo === 108)!.w
    expect(w(heavy)).toBeGreaterThan(w(light))
    const h = liquidityHeat(zig, 85, 115, 30)!
    for (const v of h.cells) expect(Number.isFinite(v)).toBe(true)
    for (const u of heatRuns(h, 24)) { expect(u.t).toBeGreaterThan(0); expect(u.t).toBeLessThanOrEqual(1); expect(u.z).toBeGreaterThan(u.a) }
    expect(heatColor(0)).toBe('rgba(68,1,84,1)'); expect(heatColor(1)).toBe('rgba(253,231,37,1)')
    for (const m of miniHeat(zig, 200, 60, 85, 115)) { expect(m.x).toBeGreaterThanOrEqual(0); expect(m.x + m.w).toBeLessThanOrEqual(200.001); expect(m.y).toBeGreaterThanOrEqual(0) }
    expect(liquidityHeat([bar(1, 2, 0.5, 1.5)], 0, 3, 10)).toBeNull()
  })
  it('the chart help says the heatmap is estimated, not Level 2 depth', () => {
    const t = LIQ_HELP.join(' ')
    expect(t).toMatch(/estimated from price and volume/)
    expect(t).toMatch(/not live Level 2/)
  })
})
