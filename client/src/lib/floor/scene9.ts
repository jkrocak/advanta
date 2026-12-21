/**
 * v9 floor (dec9e design, Dec 9): a camera-baked room. The room is one plate rendered in Blender from the fixed camera
 * (TV9b, top of frame at the top of the ticker ring) with every live surface blanked; the live surfaces are drawn over it
 * in place from manifest-r9.json (world corners in three.js units, same camera): 12 desk monitors (2:1 canvases), the
 * ticker ring's two faces. The main screen and the two side-wall screens are HTML overlays placed by project().
 * Same public API as FloorScene (TradingFloor drives either). Presentation only, read only.
 *
 * Dec 11: the scene runs either on the page (an HTMLElement host) or inside floor9.worker.ts (an OffscreenCanvas handed
 * over by Floor9Proxy), so the page's own work (Vue renders, data loads, timers) can never stall the ticker. The camera
 * math lives in Cam9 so the page can place its HTML overlays without the scene.
 */
import * as THREE from 'three'
import type { TickerItem, TickerItems } from './ticker'
import { tickerKey } from './ticker'
import { room10, room11 } from './room'
import type { Projected } from './scene'
import { drawStrip } from './tickerStrip'
import type { DeskTone } from './deskTone'
import { V9_MON, drawDeskV9 } from './monitors'
import { perfEvent, perfFrame, perfNote, perfTime } from '../live/perf'
import { mkCanvas, type AnyCanvas } from './canvas'

const DIR = `${import.meta.env.BASE_URL ?? '/'}floor/`
const onPage = typeof document !== 'undefined'
const raf = (f: FrameRequestCallback): number => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : (setTimeout(() => f(performance.now()), 16) as unknown as number))
const caf = (h: number) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(h) : clearTimeout(h))
type V3 = [number, number, number]
export interface Manifest9 {
  /** minBottom (v11b): on very wide screens keep at least this much below the horizon (the console desk), cropping the ceiling instead */
  frame: { tx: number; top: number; minBottom?: number }
  plate: { w: number; h: number; left: number; right: number; top: number; bottom: number }
  camera: { pos: V3; fwd: V3; up: V3 }
  monitors: { slot: number; row: 'outer' | 'inner'; quad: [V3, V3, V3, V3]; tag: V3; tagW: number }[]
  wall: [V3, V3, V3, V3]
  sideWait: [V3, V3, V3, V3]
  sideTrades: [V3, V3, V3, V3]
  /** the ceiling ticker ring (v9, v10); none in v11 (its news and market ribbon is HTML) */
  ticker?: { outer: Ring; inner: Ring }
  /** v11: the NEWS & MARKET INFO ribbon across the top of the curved wall's centre face, and the console desk's readout */
  ribbon?: [V3, V3, V3, V3]
  console?: [V3, V3, V3, V3]
  /** v11: the rolling stock strip along the bottom of the curved wall: its plan path (x, z; left to right) between heights y0..y1 */
  strip?: { path: [number, number][]; y0: number; y1: number; u0?: number; u1?: number; fade?: number }
  /** v11c: the curved LED wall as one vertical cylinder (axis at x = 0, z = axisZ; radius R) with its live zones (angle x height) */
  cyl?: { axisZ: number; R: number; glassT: number; glassY: [number, number]; zones: Record<string, { t0: number; t1: number; y0: number; y1: number }> }
  /** v10 test (Dec 11): the HTML half ticker across the room (a flat quad; its screen box is used) */
  band?: [V3, V3, V3, V3]
  /** v10 test: the curved half ticker, the near side of a cylinder (axis at c = [x, z] beyond the viewer; radius, heights; angles from the axis toward the viewer, + right), bulging toward the viewer like the ring's front */
  arc?: { c: [number, number]; r: number; y0: number; y1: number; a0: number; a1: number }
}
interface Ring { c: V3; r: number; y0: number; y1: number }
/** Desks fill the slots in this order: the front (inner) row centre-out, then the back (outer) row centre-out. */
export const SLOT_ORDER = [9, 8, 10, 7, 11, 3, 2, 4, 1, 5, 0, 6]
/**
 * The baked rooms. r9: the Dec 9 room (default). r10 (Dec 11, trial behind ?room=v10): the EXDAP upper-floor room built by
 * scripts/floor/build_room.py (wood ceiling, stone feature wall, 60-degree arc, bigger monitors); its near row (slots 0-6)
 * fills first, centre-out, then the tier behind (7-11).
 */
export const ROOMS = {
  r9: { man: 'manifest-r9.json', plate: 'room9-plate.jpg', order: SLOT_ORDER },
  r10: { man: 'manifest-r10.json?v=10c', plate: 'room10-plate.jpg?v=10c', order: [3, 2, 4, 1, 5, 0, 6, 9, 8, 10, 7, 11] },
  /** v11 (Dec 21): the curved EXDAP floor on the approved blank backdrop (room11b-plate.webp, 1920x1080; manifest from
   * scripts/floor/build_manifest_r11b.mjs). The Blender plate (room11-plate.jpg, manifest-r11.json) stays for rollback. */
  r11: { man: 'manifest-r11c.json?v=11c', plate: 'room11b-plate.webp?v=11b', order: [] as number[] }, // v11c: the same backdrop, the wall as a fitted cylinder (build_manifest_r11c.mjs)
} as const
export type RoomId = keyof typeof ROOMS
/** The room from the page address: r10 is the default since Dec 14 (room10() in room.ts); ?room=v9 brings back the desk room. */
export function roomFromUrl(): RoomId {
  if (typeof location === 'undefined') return 'r11'
  return room11(location.search) ? 'r11' : room10(location.search) ? 'r10' : 'r9'
}
const IDLE_SCAN = { ok: true, stale: false, checked: null, lastAt: null, nextAt: null, marketOpen: false }
interface Mon { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; canvas: AnyCanvas; tex: THREE.CanvasTexture; flash: number; lit: number }
interface TickFace { tex: THREE.CanvasTexture; canvas: AnyCanvas; mesh: THREE.Mesh; inside: boolean; vw: number; W: number }
interface TickSet { faces: TickFace[] }
/**
 * Ticker scroll speed in strip px per second (type is ~40 px: about 8 characters a second), the dissolve time of a
 * content change, `swapMs` = the least time between content changes (Dec 11: a swap redraws two ~12k px strips, so the
 * 45 s news poll made the ring hitch about once a lap) and `maxDt` = the most one frame may scroll (after a main-thread
 * stall the strip carries on from where it stopped instead of leaping ahead).
 */
const TICK = { speed: 260, fade: 1.4, h: 128, maxDt: 1 / 30, slices: 4 }
export type Projected9 = Projected & { sides?: { wait: { x: number; y: number }[]; trades: { x: number; y: number }[] } }

/** The fixed camera of the v9 plate: fitted to the screen, and the overlay positions (project). Pure math, no WebGL. */
export class Cam9 {
  readonly cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 450)
  man: Manifest9 | null = null
  w = 1
  h = 1
  setManifest(man: Manifest9) {
    this.man = man
    const c = man.camera
    this.cam.position.set(...c.pos); this.cam.up.set(...c.up)
    this.cam.lookAt(new THREE.Vector3(...c.pos).add(new THREE.Vector3(...c.fwd)))
    this.cam.updateMatrixWorld(true)
    this.fit()
  }
  setSize(w: number, h: number) { this.w = Math.max(1, w); this.h = Math.max(1, h); this.fit() }
  /** fit the width (side screens edge to edge), top of frame at the top of the ticker ring; a narrow screen that would run past the plate's bottom keeps the plate's height and crops the sides instead */
  private fit() {
    const m = this.man
    if (!m) return
    const a = this.w / this.h, tx = m.frame.tx
    let T = m.frame.top
    let l = -tx, r = tx, b = T - (2 * tx) / a
    if (b < m.plate.bottom) { b = m.plate.bottom; const half = ((T - b) * a) / 2; l = -half; r = half }
    else if (m.frame.minBottom != null && b > m.frame.minBottom) { b = m.frame.minBottom; T = b + (2 * tx) / a } // very wide: keep the desk, crop the ceiling
    const n = this.cam.near
    this.cam.projectionMatrix.makePerspective(l * n, r * n, T * n, b * n, n, this.cam.far)
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert()
    this.fr = { l, r, T }
  }
  private fr = { l: -1, r: 1, T: 0.3 }
  /** the curved band for CSS 3D: the principal point (px), the focal length (px) and the band in metres */
  private arcView(a: NonNullable<Manifest9['arc']>) { const f = this.w / (this.fr.r - this.fr.l); const p = this.man!.camera.pos; return { ox: -this.fr.l * f, oy: this.fr.T * f, f, ...a, c: [a.c[0] - p[0], a.c[1] - p[2]] as [number, number], eye: p[1] } }
  /** v11c: the curved wall for the page's facets: camera-relative axis, the focal length and principal point in px */
  private cylView(c: NonNullable<Manifest9['cyl']>) { const f = this.w / (this.fr.r - this.fr.l), p = this.man!.camera.pos; return { f, ox: -this.fr.l * f, oy: this.fr.T * f, eye: p[1], axisX: -p[0], axisZ: c.axisZ - p[2], R: c.R, glassT: c.glassT, zones: c.zones } }
  /** v11: the strip as a plan path (relative to the camera) for the same CSS 3D band (no cylinder: r, a0, a1 unused) */
  private stripView(st: NonNullable<Manifest9['strip']>) { const f = this.w / (this.fr.r - this.fr.l); const p = this.man!.camera.pos, pl = this.man!.plate; return { ox: -this.fr.l * f, oy: this.fr.T * f, f, c: [0, 0] as [number, number], r: 1, a0: 0, a1: 0, y0: st.y0, y1: st.y1, eye: p[1], path: st.path.map(([x, z]) => [x - p[0], z - p[2]] as [number, number]), ...(st.u0 != null && st.u1 != null ? { fade: { u0: st.u0, u1: st.u1, w: st.fade ?? 0.07, l: pl.left, r: pl.right } } : {}) } }
  project(slotOf: Map<string, number>): Projected9 {
    const m = this.man
    if (!m) return { wall: { left: 0, top: 0, width: 0, height: 0 }, desks: {}, ring: { x: this.w / 2, y: 0 } }
    const P = (v: V3 | THREE.Vector3) => { const p = (Array.isArray(v) ? new THREE.Vector3(...v) : v.clone()).project(this.cam); return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h } }
    const wq = m.wall.map(P), xs = wq.map((p) => p.x), ys = wq.map((p) => p.y)
    const ri = m.ticker?.inner, ringLow = ri ? P([ri.c[0] - ri.r, ri.y0, ri.c[2]]).y + 2 : -Infinity
    const top = Math.max(Math.min(...ys), ringLow), bottom = Math.max(...ys)
    const wall = { left: Math.min(...xs), top, width: Math.max(...xs) - Math.min(...xs), height: bottom - top }
    const desks: Projected['desks'] = {}
    for (const [id, k] of slotOf) {
      const mm = m.monitors[k]; if (!mm) continue
      const q = mm.quad, dir = new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])).normalize().multiplyScalar(mm.tagW / 2)
      const c = new THREE.Vector3(...mm.tag), l = P(c.clone().sub(dir)), r = P(c.clone().add(dir)), p = P(c)
      desks[id] = { x: p.x, y: p.y, s: 10 / this.cam.position.distanceTo(c), w: Math.hypot(r.x - l.x, r.y - l.y) }
    }
    const ro = m.ticker?.outer
    return { wall, desks, ring: ro ? P([ro.c[0], ro.y1, ro.c[2]]) : { x: wall.left + wall.width / 2, y: wall.top }, sides: { wait: m.sideWait.map(P), trades: m.sideTrades.map(P), ...(m.band ? { band: box(m.band.map(P), this.w) } : {}), ...(m.arc ? { arc: this.arcView(m.arc) } : m.strip ? { arc: this.stripView(m.strip) } : {}), ...(m.ribbon ? { ribbon: m.ribbon.map(P) } : {}), ...(m.console ? { console: m.console.map(P) } : {}), ...(m.cyl ? { cyl: this.cylView(m.cyl) } : {}) }, screens: Object.fromEntries([...slotOf].map(([id, k]) => [id, (m.monitors[k]?.quad ?? []).map(P)])) }
  }
}
/** The screen box of projected points, clamped to the view's width. */
function box(ps: { x: number; y: number }[], w: number) { const xs = ps.map((p) => Math.max(0, Math.min(w, p.x))), ys = ps.map((p) => p.y); return { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) } }
/** The slot each desk takes, in rank order (shared by the scene and the page's proxy so both place desks the same). */
export function slotsFor(ids: string[], order: readonly number[] = SLOT_ORDER) { const m = new Map<string, number>(); ids.slice(0, order.length).forEach((id, i) => m.set(id, order[i])); return m }

export class FloorScene9 {
  static supported() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
  }
  readonly renderer: THREE.WebGLRenderer
  readonly ready: Promise<void>
  frames = 0
  lite = false
  onFrame: (() => void) | null = null
  /** the WebGL context was lost (the page falls back to the 2D floor) */
  onLost: (() => void) | null = null
  private scene = new THREE.Scene()
  private view = new Cam9()
  private get cam() { return this.view.cam }
  private get man() { return this.view.man }
  /** the loaded layout (the worker sends it to the page's proxy for the overlay positions) */
  get manifest() { return this.view.man }
  private dir: string
  private dpr = 1
  private mons: Mon[] = []
  private slotOf = new Map<string, number>()
  private plate: THREE.Mesh | null = null
  /** The ticker: set 0 is the live (opaque) strip; set 1 only overlays it while new content dissolves in. `pos` = canvas px scrolled (time based, never reset). */
  /**
   * The ticker as a playlist (Dec 11): `list` = every item per face (outside, inside); each lap shows the next page of it
   * (`start` = where the next page begins), and only after the whole list has been through does it start over. New
   * content waits in `pend` and joins when that face wraps round (at once while the ring is thin). `page` = the pages
   * being drawn into the hidden set, a slice per frame (`drawing` = the step), which then dissolves in over the live one.
   */
  private tick: { key: string; list: [TickerItem[], TickerItem[]]; pend: [TickerItem[] | null, TickerItem[] | null]; start: [number, number]; wrapped: [boolean, boolean]; shown: [string, string]; page: [TickerItem[], TickerItem[]]; used: [number, number]; sets: TickSet[]; live: number; pos: [number, number]; loop: number; fade: number; ready: boolean; drawing: number } = { key: '', list: [[], []], pend: [null, null], start: [0, 0], wrapped: [false, false], shown: ['', ''], page: [[], []], used: [0, 0], sets: [], live: 0, pos: [0, 0], loop: 0, fade: -1, ready: false, drawing: -1 }
  private w = 1
  private h = 1
  private running = false
  private raf = 0
  private last = 0
  private gapAvg = 16
  private startedAt = 0
  private slowSince = 0
  private disposed = false
  private room: (typeof ROOMS)[RoomId] = ROOMS.r9

  /** `target`: a host element on the page (the scene adds its own canvas), or an OffscreenCanvas in the floor worker. */
  constructor(target: HTMLElement | OffscreenCanvas, private reduced: boolean, opts: { base?: string; dpr?: number; room?: RoomId } = {}) {
    const off = typeof OffscreenCanvas !== 'undefined' && target instanceof OffscreenCanvas
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', ...(off ? { canvas: target as OffscreenCanvas } : {}) })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.setClearColor('#050806')
    this.dir = opts.base ? new URL('floor/', opts.base).href : DIR
    this.room = ROOMS[opts.room ?? (onPage ? roomFromUrl() : 'r9')] ?? ROOMS.r9
    this.dpr = opts.dpr ?? (onPage ? window.devicePixelRatio || 1 : 1)
    if (!off) { (target as HTMLElement).appendChild(this.renderer.domElement); this.renderer.domElement.style.display = 'block' }
    ;(this.renderer.domElement as unknown as EventTarget).addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); this.onLost?.() })
    this.ready = this.load()
  }
  /** The plate: on the page through an <img>; in a worker (no DOM) as an ImageBitmap, flipped by the texture transform. */
  private async plateTex(url: string): Promise<THREE.Texture> {
    if (onPage) return new THREE.TextureLoader().loadAsync(url)
    const res = await fetch(url)
    if (!res.ok) throw new Error(`plate ${res.status}`)
    const bmp = await createImageBitmap(await res.blob())
    const t = new THREE.Texture(bmp as unknown as HTMLImageElement)
    t.flipY = false; t.repeat.y = -1; t.offset.y = 1; t.needsUpdate = true // ImageBitmaps ignore flipY: flip through the uv transform instead
    return t
  }

  private async load() {
    const res = await fetch(this.dir + this.room.man)
    if (!res.ok) throw new Error(`${this.room.man} ${res.status}`)
    const man = (await res.json()) as Manifest9
    const tex = await this.plateTex(this.dir + this.room.plate)
    if (this.disposed) { tex.dispose(); return }
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    this.view.setManifest(man)
    // the plate: a quad fixed to the camera covering the plate's tangent box, drawn first, behind everything
    const D = 300, p = man.plate
    const pm = new THREE.Mesh(new THREE.PlaneGeometry((p.right - p.left) * D, (p.top - p.bottom) * D), new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false }))
    pm.position.set(((p.left + p.right) / 2) * D, ((p.top + p.bottom) / 2) * D, -D); pm.renderOrder = -10; pm.frustumCulled = false
    this.cam.add(pm); this.scene.add(this.cam); this.plate = pm
    this.cam.far = D * 1.5
    // the monitors
    this.mons = man.monitors.map((m) => {
      const g = new THREE.BufferGeometry(), q = m.quad
      g.setAttribute('position', new THREE.Float32BufferAttribute([...q[0], ...q[1], ...q[2], ...q[3]], 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
      g.setIndex([0, 1, 2, 0, 2, 3])
      const canvas = mkCanvas(V9_MON.w, V9_MON.h)
      const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); t.minFilter = THREE.LinearMipmapLinearFilter
      const mat = new THREE.MeshBasicMaterial({ map: t, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })
      const mesh = new THREE.Mesh(g, mat); this.scene.add(mesh)
      drawDeskV9(canvas as HTMLCanvasElement, null, IDLE_SCAN, null, null, 0); t.needsUpdate = true
      return { mesh, mat, canvas, tex: t, flash: 0, lit: 0 }
    })
    this.buildTicker(man)
    this.relayout()
    this.setSize(this.w, this.h)
  }

  private buildTicker(man: Manifest9) {
    if (!man.ticker) return // v11: no ring (the page draws the news and market ribbon)
    const ticker = man.ticker
    const maxW = Math.min(16384, this.renderer.capabilities.maxTextureSize || 4096)
    this.tickMaxW = maxW
    for (let k = 0; k < 2; k++) {
      const set: TickSet = { faces: [] }
      const mk = (r: Ring, inside: boolean) => {
        const ht = r.y1 - r.y0
        const geo = new THREE.CylinderGeometry(r.r, r.r, ht, 160, 1, true)
        const canvas = mkCanvas()
        const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
        const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: inside ? THREE.BackSide : THREE.FrontSide })
        if (k === 1) { mat.transparent = true; mat.opacity = 0; mat.depthWrite = false }
        const mesh = new THREE.Mesh(geo, mat)
        mesh.position.set(r.c[0], (r.y0 + r.y1) / 2, r.c[2]); mesh.visible = k === 0; mesh.renderOrder = k === 1 ? 5 : 0; this.scene.add(mesh)
        set.faces.push({ tex, canvas, mesh, inside, vw: (2 * Math.PI * r.r) / ht * TICK.h, W: 1 })
      }
      mk(ticker.outer, false); mk(ticker.inner, true)
      this.tick.sets.push(set)
    }
    this.drawSet(this.tick.live)
    if (onPage) document.fonts?.ready.then(() => { if (!this.disposed) { this.tick.start = [0, 0]; this.drawSet(this.tick.live) } })
  }
  private tickMaxW = 4096
  /** Draw one face (or one slice of it); returns how many items fit on the lap. The texture is marked once the face is complete. */
  private drawFace(f: TickFace, items: TickerItem[], slice?: { i: number; n: number }) {
    const w0 = f.canvas.width, h0 = f.canvas.height
    const { W, used } = drawStrip(f.canvas as HTMLCanvasElement, items, { H: TICK.h, vw: f.vw, maxW: this.tickMaxW, inside: f.inside, slice })
    f.W = W
    const rep = f.vw / W
    f.tex.repeat.x = f.inside ? -rep : rep
    if (f.canvas.width !== w0 || f.canvas.height !== h0) f.tex.dispose() // reallocate on the GPU only when the size changed
    if (!slice || slice.i === slice.n - 1) f.tex.needsUpdate = true
    return used
  }
  /** Face k's next page: its list from `start`, wrapping round, so a short remainder is followed by the list's head (no gap). */
  private pageOf(k: number) { const l = this.tick.list[k], n = l.length; if (!n) return []; const s0 = this.tick.start[k] % n; return [...l.slice(s0), ...l.slice(0, s0)] }
  private keyOf(items: TickerItem[]) { return items.map((i) => i.id ?? `${i.sym ?? ''}${i.text}`).join('|') }
  /** After face k's page is drawn: move its start on; past the end it has wrapped (the whole list has been through). */
  private advance(k: number, used: number) {
    const t = this.tick, n = t.list[k].length
    t.used[k] = used
    if (!n) { t.wrapped[k] = true; return }
    const s0 = t.start[k] % n
    t.wrapped[k] = s0 + used >= n
    t.start[k] = (s0 + used) % n
  }
  /** Draw both faces of a set at once (first content, fonts loaded, reduced motion). */
  private drawSet(i: number) {
    const set = this.tick.sets[i]
    if (!set) return
    set.faces.forEach((f, k) => { const page = this.pageOf(k); this.tick.shown[k] = this.keyOf(page); this.advance(k, this.drawFace(f, page)) })
    this.placeTicker(set)
    if (!this.running) this.renderOnce()
  }
  private placeTicker(set: TickSet) { set.faces.forEach((f, k) => { f.tex.offset.x = (this.tick.pos[k] / f.W) % 1 }) }
  /** A set's role: live = opaque underneath; overlay = transparent on top, only while it dissolves in. */
  private roleOf(set: TickSet, live: boolean) {
    for (const f of set.faces) {
      const m = f.mesh.material as THREE.MeshBasicMaterial
      m.transparent = !live; m.depthWrite = live; m.opacity = live ? 1 : 0; m.needsUpdate = true
      f.mesh.renderOrder = live ? 0 : 5; f.mesh.visible = live
    }
  }
  /** New ticker content (the whole list per face). The first content is drawn at once; later content joins each face when it wraps round. */
  setTicker(items: TickerItems) {
    const key = tickerKey(items)
    if (key === this.tick.key) return
    this.tick.key = key
    const t = this.tick
    if (!t.ready || this.reduced) {
      t.list = [items.up, items.down]; t.pend = [null, null]; t.start = [0, 0]
      t.ready = items.up.length + items.down.length > 0
      this.drawSet(t.live); return
    }
    t.pend = [items.up, items.down]
  }
  /** A ring worth refilling straight away: a face is empty, or there are only a few items. */
  private thin() { const [a, b] = this.tick.list; return !a.length || !b.length || a.length + b.length < 8 }
  /** At a lap boundary: choose each face's next page (taking new content where the face has wrapped); false when nothing would change. */
  private nextPages() {
    const t = this.tick, thin = this.thin()
    for (const k of [0, 1]) if (t.pend[k] && (t.wrapped[k] || thin)) { t.list[k] = t.pend[k]!; t.pend[k] = null; t.start[k] = 0; t.wrapped[k] = false }
    const pages = [this.pageOf(0), this.pageOf(1)] as [TickerItem[], TickerItem[]]
    if (this.keyOf(pages[0]) === t.shown[0] && this.keyOf(pages[1]) === t.shown[1]) return false // short lists that fit one lap: already on the ring
    t.page = pages
    return true
  }
  private tickStep(dt: number) {
    const t = this.tick, live = t.sets[t.live], over = t.sets[1 - t.live]
    if (!live || !over) return
    if (!this.reduced) {
      const d = Math.min(dt, TICK.maxDt) * TICK.speed
      t.pos[0] += d; t.pos[1] += d // Dec 11: the inside face runs the other way round
      this.placeTicker(live); if (t.fade >= 0 || t.drawing >= 0) this.placeTicker(over)
    }
    const loop = Math.floor(t.pos[0] / live.faces[0].W)
    if (t.drawing >= 0) { // a slice per frame into the hidden set, so no frame carries a whole strip
      const S = TICK.slices, k = Math.floor(t.drawing / S), i = t.drawing % S
      const used = this.drawFace(over.faces[k], t.page[k], { i, n: S })
      if (i === S - 1) { this.advance(k, used); t.shown[k] = this.keyOf(t.page[k]) }
      this.placeTicker(over)
      t.drawing++
      if (t.drawing >= 2 * S) {
        t.drawing = -1
        this.roleOf(over, false); over.faces.forEach((f) => { f.mesh.visible = true })
        t.fade = 0
      }
    } else if (t.fade < 0 && t.ready && loop !== t.loop && !this.reduced && this.nextPages()) { // a lap is done: the next page of the playlist
      t.drawing = 0; perfEvent('ticker page')
    }
    t.loop = loop
    if (t.fade >= 0) {
      t.fade += dt / TICK.fade
      const o = Math.min(1, t.fade), e = o * o * (3 - 2 * o)
      over.faces.forEach((f) => { (f.mesh.material as THREE.MeshBasicMaterial).opacity = e })
      if (t.fade >= 1) { // the new set is fully drawn and opaque: it becomes the live one, the old one hides
        this.roleOf(over, true); this.roleOf(live, false)
        t.live = 1 - t.live; t.fade = -1
        t.loop = Math.floor(t.pos[0] / over.faces[0].W)
      }
    }
  }

  /* ---- desks ---- */
  setDesks(ids: string[]) {
    this.slotOf = slotsFor(ids, this.room.order)
    this.relayout()
  }
  private relayout() {
    if (!this.mons.length) return
    const used = new Set(this.slotOf.values())
    this.mons.forEach((m, k) => { if (!used.has(k)) { drawDeskV9(m.canvas as HTMLCanvasElement, null, IDLE_SCAN, null, null, 0); m.tex.needsUpdate = true; m.mat.color.setScalar(0.75) } })
    if (!this.running) this.renderOnce()
  }
  private mon(id: string) { const k = this.slotOf.get(id); return k == null ? undefined : this.mons[k] }
  deskCanvases(id: string): HTMLCanvasElement[] { const m = this.mon(id); return m ? [m.canvas as HTMLCanvasElement] : [] }
  markScreens(id: string) { const m = this.mon(id); if (m) { m.tex.needsUpdate = true; if (!this.running) this.renderOnce() } }
  setDeskLit(id: string, v: number) { const m = this.mon(id); if (m) m.lit = v }
  flashDesk(id: string) { const m = this.mon(id); if (m && !this.reduced) m.flash = 1 }
  tradeDesk(id: string) { const m = this.mon(id); if (m && !this.reduced) m.flash = 1.6 }
  setDeskGlow(_k: Record<string, number>) { /* the plate carries the desk lighting */ }
  setDeskTones(_t: Record<string, DeskTone>) { /* the monitor's own colours carry the tone */ }
  setSkyline(_v: unknown) { /* no city on the v9 floor */ }
  setTowers(_v: unknown) { /* no towers on the v9 floor */ }
  setRoomDay(_v: number) { /* one plate */ }
  setInset(_v: number) { /* the side screens are in the room: the frame never narrows */ }

  /* ---- camera ---- */
  setSize(w: number, h: number, dpr?: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h)
    if (dpr) this.dpr = dpr
    const cap = Math.sqrt(4.2e6 / (this.w * this.h))
    this.renderer.setPixelRatio(Math.max(Math.min(1, this.dpr), Math.min(this.dpr, cap, this.lite ? 1 : 2)))
    this.renderer.setSize(this.w, this.h, false)
    if (onPage) { this.renderer.domElement.style.width = this.w + 'px'; this.renderer.domElement.style.height = this.h + 'px' }
    this.view.setSize(this.w, this.h)
    this.renderOnce()
  }
  project(): Projected9 { return this.view.project(this.slotOf) }

  /* ---- loop ---- */
  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.raf = raf(this.loop) }
  stop() { this.running = false; caf(this.raf) }
  /** Frames and gaps over 45 ms since the last call (the worker reports them to the page's perf panel). */
  stats() { const r = { frames: this.frames, stalls: this.stallN, px: `${this.renderer.domElement.width}x${this.renderer.domElement.height}`, ratio: this.renderer.getPixelRatio(), lite: this.lite, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }; return r }
  private stallN = 0
  renderOnce() { if (this.man) this.renderer.render(this.scene, this.cam) }
  private loop = (now: number) => {
    if (!this.running) return
    this.raf = raf(this.loop)
    // every display frame (Dec 11): the ticker is time based, so a 30 fps cap with uneven frames made it stutter
    const gap = now - this.last
    this.last = now
    const dt = Math.min(0.1, Math.max(0, gap) / 1000)
    perfFrame(gap)
    if (gap > 45 && this.startedAt && now - this.startedAt > 3000) this.stallN++
    // Dec 11: a floor that cannot keep up (under ~45 fps for a few seconds) drops to 1:1 resolution, once
    this.gapAvg = this.gapAvg * 0.95 + Math.min(gap, 250) * 0.05
    if (!this.startedAt) this.startedAt = now
    // only a sustained slowdown (8 s in, then under ~40 fps for 5 s running): 1:1 resolution looks grainy on a sharp screen
    if (this.gapAvg > 25 && now - this.startedAt > 8000) { this.slowSince ||= now } else this.slowSince = 0
    if (!this.lite && this.slowSince && now - this.slowSince > 5000) { this.lite = true; this.setSize(this.w, this.h) }
    perfNote('floor', `${this.renderer.domElement.width}x${this.renderer.domElement.height} px, ratio ${this.renderer.getPixelRatio().toFixed(2)}${this.lite ? ', lite' : ''}`)
    perfTime('ticker', () => this.tickStep(dt))
    for (const m of this.mons) {
      if (m.flash > 0) m.flash = Math.max(0, m.flash - dt / 1.6)
      if (this.slotOf.size && [...this.slotOf.values()].includes(this.mons.indexOf(m))) m.mat.color.setScalar(1 + 0.45 * Math.sin(Math.min(1, m.flash) * Math.PI))
    }
    this.onFrame?.()
    perfTime('gl render', () => this.renderOnce())
    this.frames++
  }
  dispose() {
    this.stop(); this.disposed = true
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.MeshBasicMaterial | undefined; mat?.map?.dispose(); mat?.dispose?.() })
    this.renderer.dispose(); if (onPage) this.renderer.domElement.remove()
  }
}
