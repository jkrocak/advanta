import { describe, expect, it } from 'vitest'
import { homography, quadMatrix3d } from './homography'

const apply = (H: number[], u: number, v: number) => { const w = H[6] * u + H[7] * v + H[8]; return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w] }
describe('homography', () => {
  it('maps the box corners onto the quad', () => {
    const q = [{ x: 40, y: 90 }, { x: 410, y: 160 }, { x: 405, y: 330 }, { x: 30, y: 420 }] as const
    const H = homography(1000, 300, [...q] as any)!
    const got = [[0, 0], [1000, 0], [1000, 300], [0, 300]].map(([u, v]) => apply(H, u, v))
    got.forEach(([x, y], i) => { expect(x).toBeCloseTo(q[i].x, 6); expect(y).toBeCloseTo(q[i].y, 6) })
    expect(quadMatrix3d(1000, 300, [...q] as any)).toMatch(/^matrix3d\(/)
  })
  it('a degenerate quad gives null', () => {
    expect(quadMatrix3d(10, 10, [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }])).toBeNull()
  })
})
