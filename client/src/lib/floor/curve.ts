/**
 * v11c (Dec 21, Jeremy: "one large curved monitor ... all the items need to follow that curve"): the LED wall is one
 * vertical cylinder fitted to the EXDAP backdrop (manifest `cyl`). Every live item is laid out flat as usual (an
 * "unrolled" container: x = arc length, y = height, at k CSS px per metre) and then each content block marked
 * `data-cv` (a facet) is placed ON the glass by its own CSS transform: its own perspective about the camera's principal
 * point, moved to its spot on the cylinder and turned to lie flat on it. Facets are small, so the whole reads as one
 * curved surface; panel backgrounds and borders (`data-cf` frames) are drawn as curved outlines in screen space (SVG).
 * Every facet carries its own perspective, so nothing needs preserve-3d and ancestors may fade or slide. Display only.
 */
export interface CylZone { t0: number; t1: number; y0: number; y1: number }
/** the cylinder in camera coordinates (camera at x = 0, z = 0; z < 0 ahead) with the screen projection */
export interface CylView { f: number; ox: number; oy: number; eye: number; axisX: number; axisZ: number; R: number; glassT: number; zones: Record<string, CylZone> }

/** a point on the glass at angle t (0 straight ahead, + right), `off` metres toward the axis (in front of the glass) */
export function glassAt(cv: CylView, t: number, off = 0): { X: number; Z: number } {
  const r = cv.R - off
  return { X: cv.axisX + r * Math.sin(t), Z: cv.axisZ - r * Math.cos(t) }
}

/** the screen position (floor box px) of (t, y) on the glass */
export function project(cv: CylView, t: number, y: number, off = 0): { x: number; y: number } {
  const p = glassAt(cv, t, off), d = -p.Z
  return { x: cv.ox + (cv.f * p.X) / d, y: cv.oy + (cv.f * (cv.eye - y)) / d }
}

/** the depth (metres) of the glass at angle t */
export const depthAt = (cv: CylView, t: number) => -glassAt(cv, t).Z

/** px per metre that lays content out at its on-screen size at angle t (crisp text) */
export const kAt = (cv: CylView, t: number) => cv.f / depthAt(cv, t)

const n2 = (v: number) => (Math.round(v * 100) / 100).toString()
/**
 * The CSS transform that puts an element (laid out at (lx, ly) in the floor box, w x h px) with its centre at (t, y) on
 * the glass, k px per metre. transform-origin must be 0 0. The element's own perspective(f) about the principal point
 * (ox, oy) is the camera; translateZ(f) moves the origin to the eye; then the point on the glass, the turn that lays
 * the element flat on the cylinder (its x axis along the curve: rotateY(-t)), and its centre on the point.
 */
export function facetTransform(cv: CylView, t: number, y: number, w: number, h: number, lx: number, ly: number, k: number, off = 0.004): string {
  const p = glassAt(cv, t, off)
  return `translate(${n2(cv.ox - lx)}px,${n2(cv.oy - ly)}px) perspective(${n2(cv.f)}px) translateZ(${n2(cv.f)}px) translate3d(${n2(p.X * k)}px,${n2((cv.eye - y) * k)}px,${n2(p.Z * k)}px) rotateY(${(-t).toFixed(5)}rad) translate(${n2(-w / 2)}px,${n2(-h / 2)}px)`
}

/** unrolled layout <-> glass: x px from the zone's left edge, y px from its top */
export interface Unroll { zone: CylZone; k: number; R: number }
export const unrollT = (u: Unroll, x: number) => u.zone.t0 + x / (u.R * u.k)
export const unrollY = (u: Unroll, y: number) => u.zone.y1 - y / u.k
/** the unrolled container's size in px */
export const unrollSize = (u: Unroll) => ({ w: (u.zone.t1 - u.zone.t0) * u.R * u.k, h: (u.zone.y1 - u.zone.y0) * u.k })

/**
 * A rounded rectangle in unrolled px (x, y, w, h, corner r) drawn on the glass: its outline sampled and projected to the
 * screen, as an SVG path (floor box px). Straight runs follow the curve because every sample is projected.
 */
export function framePath(cv: CylView, u: Unroll, x: number, y: number, w: number, h: number, r = 8, n = 28): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  const pts: [number, number][] = []
  const arc = (cx: number, cy: number, a0: number, a1: number) => { for (let i = 0; i <= 5; i++) { const a = a0 + ((a1 - a0) * i) / 5; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) } }
  const run = (x0: number, y0: number, x1: number, y1: number, m: number) => { for (let i = 1; i < m; i++) pts.push([x0 + ((x1 - x0) * i) / m, y0 + ((y1 - y0) * i) / m]) }
  const P = Math.PI
  arc(x + r, y + r, P, 1.5 * P); run(x + r, y, x + w - r, y, n)
  arc(x + w - r, y + r, 1.5 * P, 2 * P); run(x + w, y + r, x + w, y + h - r, 4)
  arc(x + w - r, y + h - r, 0, 0.5 * P); run(x + w - r, y + h, x + r, y + h, n)
  arc(x + r, y + h - r, 0.5 * P, P); run(x, y + h - r, x, y + r, 4)
  return pts.map(([px, py], i) => { const s = project(cv, unrollT(u, px), unrollY(u, py)); return `${i ? 'L' : 'M'}${s.x.toFixed(1)} ${s.y.toFixed(1)}` }).join('') + 'Z'
}

/** the element's layout box inside `root` (offset chain; transforms do not affect it); null when not laid out */
export function boxIn(el: HTMLElement, root: HTMLElement): { x: number; y: number; w: number; h: number } | null {
  let x = 0, y = 0, n: HTMLElement | null = el
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null }
  if (n !== root || !el.offsetWidth) return null
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}

export interface Frame { d: string; kind: string }
/**
 * One pass over an unrolled container (laid out at (cx, cy) in the floor box): every top-level `data-cv` facet gets its
 * transform (written only when it changed) and every `data-cf` frame its curved outline (returned, keyed by its
 * data-cf value). Nested facets are skipped (a facet's children ride on it).
 */
export function curvePass(root: HTMLElement, cv: CylView, u: Unroll, cx = 0, cy = 0, radius = 10): Record<string, Frame> {
  const frames: Record<string, Frame> = {}
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-cv]'))) {
    const up = el.parentElement?.closest('[data-cv]')
    if (up && root.contains(up)) continue
    const b = boxIn(el, root)
    if (!b) continue
    const t = unrollT(u, b.x + b.w / 2), y = unrollY(u, b.y + b.h / 2)
    const tf = facetTransform(cv, t, y, b.w, b.h, cx + b.x, cy + b.y, u.k)
    if (el.style.transform !== tf) { el.style.transformOrigin = '0 0'; el.style.transform = tf }
    if (!el.hasAttribute('data-cvp')) el.setAttribute('data-cvp', '') // placed: from now on it may show (never seen flat)
  }
  const self = root.hasAttribute('data-cf') ? [root] : []
  for (const el of [...self, ...Array.from(root.querySelectorAll<HTMLElement>('[data-cf]'))]) {
    const b = el === root ? { x: 0, y: 0, w: root.offsetWidth, h: root.offsetHeight } : boxIn(el, root)
    if (!b || !b.w) continue
    frames[el.dataset.cf || 'panel'] = { d: framePath(cv, u, b.x, b.y, b.w, b.h, radius), kind: el.dataset.cfKind || 'panel' }
  }
  return frames
}

/** back to flat: clear every facet's transform in a container (the curved wall was left, e.g. a resize to the 2D layout) */
export function curveReset(root: HTMLElement | null | undefined) {
  if (!root) return
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-cvp]'))) { el.style.transform = ''; el.style.transformOrigin = ''; el.removeAttribute('data-cvp') }
}

/** one shared frame loop for every curved container (paused while the page is hidden) */
const jobs = new Set<() => void>()
let raf = 0
function loop() { raf = jobs.size ? requestAnimationFrame(loop) : 0; if (typeof document !== 'undefined' && document.hidden) return; for (const j of jobs) j() }
export function onCurveFrame(job: () => void): () => void {
  jobs.add(job)
  if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop)
  return () => { jobs.delete(job) }
}

/** the curved frames every container contributes (by source: 'wall', 'ribbon', 'wait', 'trades'); the floor draws them all */
import { shallowRef } from 'vue'
export const curveFrames = shallowRef<Record<string, Record<string, Frame>>>({})
const frameKey = (f: Record<string, Frame>) => Object.entries(f).map(([k, v]) => k + v.kind + v.d).join('|')
export function setCurveFrames(src: string, f: Record<string, Frame>) {
  const cur = curveFrames.value[src]
  if (cur && frameKey(cur) === frameKey(f)) return
  curveFrames.value = { ...curveFrames.value, [src]: f }
}
