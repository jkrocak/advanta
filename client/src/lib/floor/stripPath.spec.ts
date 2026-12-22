import { describe, expect, it } from 'vitest'
import { middleOf, pathTable, poseAt } from './stripPath'
import { ribbonItems } from './ribbon'
import { TICKER_CLOSED } from './ticker'

// a rounded-square plan like the v11 wall: left wing coming toward the viewer, flat centre at z = -7.6, right wing
const plan: [number, number][] = [[-5.5, -6.0], [-3.8, -7.4], [-3.0, -7.6], [0, -7.6], [3.0, -7.6], [3.8, -7.4], [5.5, -6.0]]

describe('strip path (v11)', () => {
  const t = pathTable(plan)
  it('measures the path and finds the middle straight ahead', () => {
    expect(t.len).toBeGreaterThan(11)
    expect(poseAt(t, middleOf(t)).x).toBeCloseTo(0, 9)
  })
  it('lays a card flat on each face: no turn in the centre; the wings turn toward the room', () => {
    const mid = poseAt(t, middleOf(t))
    expect(mid.rot).toBeCloseTo(0, 9)
    expect(mid.z).toBeCloseTo(-7.6, 9)
    const right = poseAt(t, t.len - 0.2), left = poseAt(t, 0.2)
    // right wing runs toward the viewer (z grows): CSS rotateY negative, the face turned left toward the middle
    expect(right.rot).toBeLessThan(-0.3)
    expect(left.rot).toBeGreaterThan(0.3)
    expect(right.rot).toBeCloseTo(-left.rot, 9)
  })
  it('the CSS turn maps the card x axis onto the path direction', () => {
    const s = t.len - 0.5, p = poseAt(t, s), q = poseAt(t, s + 0.01)
    const d = [(q.x - p.x) / 0.01, (q.z - p.z) / 0.01]
    expect(Math.cos(p.rot)).toBeCloseTo(d[0], 6)
    expect(-Math.sin(p.rot)).toBeCloseTo(d[1], 6)
  })
  it('clamps outside the path', () => {
    expect(poseAt(t, -3)).toEqual(poseAt(t, 0))
    expect(poseAt(t, t.len + 3)).toEqual(poseAt(t, t.len))
  })
})

describe('ribbon items (v11)', () => {
  it('one line: LAST CLOSE first and once, the two faces interleaved, each in its own order, no repeats', () => {
    const up = [TICKER_CLOSED, { id: 'a', text: 'A', tone: 'up' as const }, { id: 'b', text: 'B', tone: 'flat' as const }, { id: 'c', text: 'C', tone: 'up' as const }, { id: 'd', text: 'D', tone: 'up' as const }]
    const down = [TICKER_CLOSED, { id: 'x', text: 'X', tone: 'down' as const }, { id: 'y', text: 'Y', tone: 'down' as const }, { id: 'a', text: 'A', tone: 'up' as const }]
    const r = ribbonItems({ up, down }).map((i) => i.id ?? i.text)
    expect(r[0]).toBe('LAST CLOSE')
    expect(r.filter((k) => k === 'LAST CLOSE')).toHaveLength(1)
    expect(new Set(r).size).toBe(r.length)
    expect(r.filter((k) => ['a', 'b', 'c', 'd'].includes(k))).toEqual(['a', 'b', 'c', 'd'])
    expect(r.filter((k) => ['x', 'y'].includes(k))).toEqual(['x', 'y'])
    expect(r.indexOf('x')).toBeLessThan(r.indexOf('d')) // red items are spread through, not bunched at the end
  })
  it('no closed tag while the market is open', () => {
    expect(ribbonItems({ up: [{ text: 'S&P 500 +1.00%', tone: 'up' }], down: [] }).map((i) => i.text)).toEqual(['S&P 500 +1.00%'])
  })
})

import { edgeAlpha, smoothstep } from './stripPath'
describe('strip edge fades (v11b)', () => {
  const f = { u0: 0.104, u1: 0.896, w: 0.07, l: -1, r: 1 }
  const at = (u: number) => ({ x: (-1 + 2 * u) * 10, z: -10, rot: 0 }) // a frontal card at image position u, 10 m out
  it('full in the middle, zero once an outer edge reaches the glass end, smooth between', () => {
    expect(edgeAlpha(at(0.5), 1.5, f)).toBe(1)
    const half = 1.5 / 2 / 10 / 2 // 0.0375 of the width
    expect(edgeAlpha(at(0.104 + half), 1.5, f)).toBe(0) // left edge on the glass edge
    expect(edgeAlpha(at(0.896 - half), 1.5, f)).toBe(0)
    expect(edgeAlpha(at(0.104 + half + 0.07), 1.5, f)).toBeCloseTo(1, 9)
    const mid = edgeAlpha(at(0.104 + half + 0.035), 1.5, f)
    expect(mid).toBeCloseTo(0.5, 9)
  })
  it('rises monotonically across the zone (no step, no line)', () => {
    let last = -1
    for (let k = 0; k <= 40; k++) { const a = edgeAlpha(at(0.896 - 0.0375 - 0.07 + (0.07 * (40 - k)) / 40), 1.5, f); expect(a).toBeGreaterThanOrEqual(last - 1e-12); last = a }
    expect(smoothstep(-1)).toBe(0); expect(smoothstep(2)).toBe(1)
  })
})

import { edgeMask, maskCss } from './stripPath'
describe('strip edge masks (LQ-13)', () => {
  const f = { u0: 0.104, u1: 0.896, w: 0.07, l: -1, r: 1 }
  const at = (u: number) => ({ x: (-1 + 2 * u) * 10, z: -10, rot: 0 })
  const half = 1.5 / 2 / 10 / 2 // a 1.5 m card is 0.075 of the width: half of it 0.0375
  it('a card in the middle is solid all across: no mask', () => {
    const m = edgeMask(at(0.5), 1.5, f)
    expect(m.every((v) => v === 1)).toBe(true)
    expect(maskCss(m)).toBe('')
  })
  it('entering on the right: its leading (left) edge shows first, the part still at the glass end is clear', () => {
    const m = edgeMask(at(0.896 - half + 0.02), 1.5, f) // right edge 0.02 past the glass end
    expect(m[0]).toBeGreaterThan(0)
    expect(m[m.length - 1]).toBe(0)
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeLessThanOrEqual(m[i - 1] + 1e-12) // fades toward the right
  })
  it('leaving on the left: its trailing (right) side goes last', () => {
    const m = edgeMask(at(0.104 + half - 0.03), 1.5, f)
    expect(m[0]).toBe(0)
    expect(m[m.length - 1]).toBeGreaterThan(m[0])
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeGreaterThanOrEqual(m[i - 1] - 1e-12)
  })
  it('fully past an end: nothing shows', () => {
    expect(Math.max(...edgeMask(at(0.896 + half + 0.01), 1.5, f))).toBe(0)
    expect(Math.max(...edgeMask(at(0.104 - half - 0.01), 1.5, f))).toBe(0)
  })
  it('the mask is a left-to-right gradient from the samples', () => {
    expect(maskCss([0, 0.5, 1])).toBe('linear-gradient(90deg,rgba(0,0,0,0) 0%,rgba(0,0,0,0.5) 50%,rgba(0,0,0,1) 100%)')
  })
  it('a pose past the path end carries on straight along the end segment', () => {
    const t = pathTable(plan), end = poseAt(t, t.len), past = poseAt(t, t.len + 1, true)
    expect(Math.hypot(past.x - end.x, past.z - end.z)).toBeCloseTo(1, 9)
    expect(past.rot).toBeCloseTo(end.rot, 9)
    const before = poseAt(t, -1, true), start = poseAt(t, 0)
    expect(Math.hypot(before.x - start.x, before.z - start.z)).toBeCloseTo(1, 9)
    expect(poseAt(t, t.len + 1)).toEqual(end) // without extend it still clamps
  })
})
