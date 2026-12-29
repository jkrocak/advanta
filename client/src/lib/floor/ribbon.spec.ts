import { describe, expect, it } from 'vitest'
import { ribbonPiece, ribbonWords } from './ribbon'

/** LQ-14: the news ribbon is placed on the curved glass word by word */
describe('ribbon pieces (LQ-14)', () => {
  it('splits a headline into its words', () => {
    expect(ribbonWords('  Carnival (NYSE:CCL),   Norwegian  ')).toEqual(['Carnival', '(NYSE:CCL),', 'Norwegian'])
    expect(ribbonWords('')).toEqual([])
  })

  it('keeps the gaps between words as the list scrolls (no overlaps, no gaps opening)', () => {
    const L = 2000, W = 800
    const pieces = [{ x: 100, w: 60 }, { x: 166, w: 40 }, { x: 212, w: 90 }]
    for (const scroll of [0, 13.37, 30.5, 45.01]) {
      const at = pieces.map((pc) => ribbonPiece(pc.x, pc.w, scroll, L, W, 48, false))
      expect(at.every(Boolean)).toBe(true)
      // each piece moves by exactly the scroll, so the distance between neighbours never changes
      expect(at[1]!.p - at[0]!.p).toBeCloseTo(66)
      expect(at[2]!.p - at[1]!.p).toBeCloseTo(46)
      expect(at[0]!.p).toBeCloseTo(100 - scroll)
    }
  })

  it('fades each piece at both ends of the window and hides it outside', () => {
    const L = 2000, W = 800, F = 48
    expect(ribbonPiece(400, 50, 0, L, W, F, false)!.a).toBe(1)
    const left = ribbonPiece(20, 50, 0, L, W, F, false)!, right = ribbonPiece(W - 70, 50, 0, L, W, F, false)!
    expect(left.a).toBeGreaterThan(0); expect(left.a).toBeLessThan(1)
    expect(right.a).toBeGreaterThan(0); expect(right.a).toBeLessThan(1)
    expect(ribbonPiece(0, 50, 0, L, W, F, false)).toBeNull() // at the left edge: gone
    expect(ribbonPiece(W - 30, 50, 0, L, W, F, false)).toBeNull() // still behind the right edge
    expect(ribbonPiece(1200, 50, 0, L, W, F, false)).toBeNull() // past the window
  })

  it('wraps each piece by itself: a word leaving on the left comes round at the end of the loop', () => {
    const L = 2000, W = 800
    const p = ribbonPiece(10, 50, 30, L, W, 48, false) // 20 px left of the window edge
    expect(p).toBeNull()
    const neighbour = ribbonPiece(120, 50, 30, L, W, 48, false)! // the next word, still on show
    expect(neighbour.p).toBeCloseTo(90)
    expect(ribbonPiece(10, 50, 30 + L, L, W, 48, false)).toBeNull()
  })

  it('a list that fits stands still at full strength', () => {
    expect(ribbonPiece(5, 50, 999, 1000, 800, 48, true)).toEqual({ p: 5, a: 1 })
    expect(ribbonPiece(900, 50, 0, 1000, 800, 48, true)).toBeNull()
  })
})
