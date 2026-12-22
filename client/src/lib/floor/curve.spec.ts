import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { depthAt, facetTransform, framePath, kAt, project, unrollSize, unrollT, unrollY, type CylView } from './curve'

// the v11c wall: R 6.5 m, axis 3.29 m ahead of the camera, eye 2.75 m; a 1920 px wide view (f = 1150 px)
const cv: CylView = { f: 1150, ox: 960, oy: 519, eye: 2.75, axisX: 0, axisZ: -3.2868, R: 6.5, glassT: 0.8996, zones: {} }

/** a tiny CSS transform evaluator (4x4, column vectors) for the functions facetTransform emits */
type M = number[]
const mul = (a: M, b: M): M => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[i * 4 + j] += a[i * 4 + k] * b[k * 4 + j]; return r }
const I = (): M => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const T = (x: number, y: number, z: number): M => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1]
const Ry = (a: number): M => [Math.cos(a), 0, Math.sin(a), 0, 0, 1, 0, 0, -Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]
const Persp = (d: number): M => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1 / d, 1]
function evalCss(tf: string): M {
  let m = I()
  for (const [, fn, args] of tf.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = args.split(',').map((s) => parseFloat(s))
    m = mul(m, fn === 'translate' ? T(v[0], v[1], 0) : fn === 'translate3d' ? T(v[0], v[1], v[2]) : fn === 'translateZ' ? T(0, 0, v[0]) : fn === 'rotateY' ? Ry(v[0]) : fn === 'perspective' ? Persp(v[0]) : I())
  }
  return m
}
const apply = (m: M, p: [number, number, number]) => { const v = [p[0], p[1], p[2], 1], r = [0, 1, 2, 3].map((i) => m[i * 4] * v[0] + m[i * 4 + 1] * v[1] + m[i * 4 + 2] * v[2] + m[i * 4 + 3] * v[3]); return { x: r[0] / r[3], y: r[1] / r[3] } }

describe('curved wall (v11c)', () => {
  it('a facet centre lands where the glass point projects, at any angle and height', () => {
    for (const [t, y] of [[0, 3.5], [0.4, 4.5], [-0.7, 2.0], [0.86, 2.2]] as const) {
      const w = 240, h = 80, lx = 37, ly = 112, k = kAt(cv, t)
      const m = evalCss(facetTransform(cv, t, y, w, h, lx, ly, k, 0))
      const c = apply(m, [w / 2, h / 2, 0]), want = project(cv, t, y)
      expect(c.x + lx).toBeCloseTo(want.x, 1)
      expect(c.y + ly).toBeCloseTo(want.y, 1)
    }
  })
  it('lies flat on the cylinder: the facet left and right edges project where the glass at those angles does', () => {
    const t = 0.6, y = 3.0, k = kAt(cv, t), w = 200, h = 60
    const m = evalCss(facetTransform(cv, t, y, w, h, 0, 0, k, 0))
    const half = w / 2 / k // metres
    const right = apply(m, [w, h / 2, 0])
    // the right edge is on the tangent plane at t, half a facet away: close to the glass at t + half/R (chord vs arc)
    const g = project(cv, t + half / cv.R, y)
    expect(Math.abs(right.x - g.x)).toBeLessThan(1.5)
  })
  it('at its own k a facet shows at its layout size (crisp text)', () => {
    const t = 0.0, k = kAt(cv, t), m = evalCss(facetTransform(cv, t, 3.0, 300, 50, 0, 0, k, 0))
    expect(apply(m, [300, 25, 0]).x - apply(m, [0, 25, 0]).x).toBeCloseTo(300, 0)
    expect(depthAt(cv, 0)).toBeCloseTo(9.787, 3)
  })
  it('unrolled layout maps x to angle and y to height; the frame outline follows the curve (its top sags in the middle)', () => {
    const u = { zone: { t0: -0.5, t1: 0.5, y0: 2.7, y1: 4.9 }, k: 117.5, R: 6.5 }
    const s = unrollSize(u)
    expect(unrollT(u, s.w)).toBeCloseTo(0.5, 9)
    expect(unrollY(u, s.h)).toBeCloseTo(2.7, 9)
    const d = framePath(cv, u, 0, 0, s.w, s.h, 0, 20)
    const pts = [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [+m[1], +m[2]])
    // with r = 0: 6 corner samples, then the top run's 19 inner samples (left to right)
    const end = pts[6], mid = pts[6 + 9]
    expect(mid[1]).toBeGreaterThan(end[1] + 5) // lower on screen in the middle: the far centre of a concave wall
  })
})

describe('one left and one right edge (LQ-13)', () => {
  // the floor's own manifest: the news ribbon, both wings and the stock strip share their outer edges, and the gap from
  // that edge to the glass's side equals the gap above the ribbon (as seen, at the ribbon's top corner)
  const man = JSON.parse(readFileSync(join(__dirname, '../../../public/floor/manifest-r11c.json'), 'utf8'))
  const z = man.cyl.zones, tE = z.ribbon.t1, top = man.cyl.glassY[1]
  const view: CylView = { ...cv, axisZ: man.cyl.axisZ, R: man.cyl.R, glassT: man.cyl.glassT, eye: man.camera.pos[1] }
  it('every section shares the same left and right edge', () => {
    for (const s of [z.ribbon, z.strip]) { expect(s.t0).toBe(-tE); expect(s.t1).toBe(tE) }
    expect(z.wait.t0).toBe(-tE)
    expect(z.trades.t1).toBe(tE)
    expect(z.ribbon.t0).toBe(-z.ribbon.t1)
  })
  it('the side gap equals the top gap, within a pixel on a 1920 px screen', () => {
    for (const side of [1, -1]) {
      const corner = project(view, side * tE, z.ribbon.y1), glassSide = project(view, side * man.cyl.glassT, z.ribbon.y1), glassTop = project(view, side * tE, top)
      expect(Math.abs(Math.abs(glassSide.x - corner.x) - (corner.y - glassTop.y))).toBeLessThan(1)
    }
  })
  it('the strip ends where its cards fade out: on the shared edge, inside the glass', () => {
    const uOf = (t: number) => { const p = project(view, t, view.eye); return (p.x - view.ox) / view.f / (man.plate.right - man.plate.left) + 0.5 }
    expect(man.strip.u0).toBeCloseTo(uOf(-tE), 3)
    expect(man.strip.u1).toBeCloseTo(uOf(tE), 3)
  })
})
