import { describe, expect, it } from 'vitest'
import { clampWin, fullWin, isZoomed, MIN_BARS, panBy, wheelFactor, winRange, zoomAt } from './chartZoom'

describe('chart zoom window (LQ-10)', () => {
  it('starts at the normal view and is not zoomed', () => {
    const w = fullWin(64)
    expect(w).toEqual({ s: 0, n: 64 })
    expect(isZoomed(w, 64)).toBe(false)
    expect(winRange(w, 64)).toEqual([0, 64])
  })

  it('zooms in keeping the bar under the cursor in place', () => {
    const w = zoomAt(fullWin(64), 64, 0.5, 0.25) // cursor a quarter of the way across: bar 16
    expect(w.n).toBe(32)
    expect(w.s + 0.25 * w.n).toBeCloseTo(16)
    expect(isZoomed(w, 64)).toBe(true)
  })

  it('zooming at the right edge keeps the latest bar on screen', () => {
    const w = zoomAt(fullWin(100), 100, 0.3, 1)
    expect(winRange(w, 100)[1]).toBe(100)
  })

  it('never zooms out wider than the normal view', () => {
    let w = zoomAt(fullWin(40), 40, 0.5, 0.5)
    for (let i = 0; i < 20; i++) w = zoomAt(w, 40, 1.5, 0.1)
    expect(w).toEqual({ s: 0, n: 40 })
    expect(isZoomed(w, 40)).toBe(false)
  })

  it('stops zooming in at the minimum number of bars', () => {
    let w = fullWin(64)
    for (let i = 0; i < 30; i++) w = zoomAt(w, 64, 0.5, 0.5)
    expect(w.n).toBe(MIN_BARS)
    expect(clampWin({ s: 0, n: 3 }, 6)).toEqual({ s: 0, n: 6 }) // fewer bars than the minimum: all of them
  })

  it('pans within the normal view and never past its edges', () => {
    const w = zoomAt(fullWin(64), 64, 0.25, 0.5) // 16 bars around the middle
    expect(panBy(w, 64, -1000)).toEqual({ s: 0, n: 16 })
    expect(panBy(w, 64, 1000)).toEqual({ s: 48, n: 16 })
    expect(panBy(w, 64, 3).s).toBeCloseTo(w.s + 3)
    expect(panBy(fullWin(64), 64, 5)).toEqual({ s: 0, n: 64 }) // not zoomed: nothing to pan
  })

  it('draws whole bars inside the view', () => {
    expect(winRange({ s: 10.4, n: 20.6 }, 64)).toEqual([10, 31])
    expect(winRange({ s: 63, n: 10 }, 64)).toEqual([54, 64])
  })

  it('turns wheel steps into a zoom factor', () => {
    expect(wheelFactor(100, 0, false)).toBeGreaterThan(1) // scroll down: zoom out
    expect(wheelFactor(-100, 0, false)).toBeLessThan(1) // scroll up: zoom in
    expect(wheelFactor(-3, 1, false)).toBeCloseTo(wheelFactor(-48, 0, false))
    expect(wheelFactor(-10000, 0, false)).toBeCloseTo(Math.exp(-1)) // one huge step is capped
  })
})
