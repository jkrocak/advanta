import { describe, expect, it } from 'vitest'
import { cardCycle, dropDims, filmPath, CARD_T } from './film'

const base = { W: 44, mx: 30, th: 1.9, amp: 0.5, t: 1, taper: 0, s: 0, n: 0, R1: 5.2, Lr: 17 / 5.2 }
describe('clinging water', () => {
  it('a flat layer is one outline touching the edge, never negative', () => {
    const d = filmPath(base)
    expect(d.match(/Z/g)!.length).toBe(1)
    const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => +m[2])
    expect(Math.min(...ys)).toBe(0)
    expect(Math.max(...ys)).toBeLessThan(4)
  })
  it('the drop and a merging neighbour join the same outline; at s = 1 it is the final teardrop', () => {
    expect(filmPath({ ...base, s: 0.5, n: 0.5, taper: 0.4 }).match(/Z/g)!.length).toBe(3)
    const f = dropDims({ ...base, s: 1 })
    expect(f.R).toBeCloseTo(5.2); expect(f.L).toBeCloseTo(17); expect(f.m).toBeCloseTo(1.7)
  })
  it('importance sets how far it grows; big news falls then re-forms and repeats', () => {
    expect(cardCycle(1, 999).s).toBeCloseTo(0.3)
    expect(cardCycle(2, 999).s).toBeCloseTo(0.62)
    expect(cardCycle(3, CARD_T.grow + 1).phase).toBe('ripe')
    expect(cardCycle(3, CARD_T.grow + CARD_T.ripe + 0.3).phase).toBe('fall')
    const r = cardCycle(3, CARD_T.grow + CARD_T.ripe + CARD_T.fall + 15)
    expect(r.phase).toBe('reform'); expect(r.s).toBe(0)
    const cyc = CARD_T.grow + CARD_T.ripe + CARD_T.fall + CARD_T.reform
    expect(cardCycle(3, cyc + 5).phase).toBe('grow')
  })
})
