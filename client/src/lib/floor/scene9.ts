/**
 * v9 floor (dec9e design, Dec 9): a camera-baked room. The room is one plate rendered in Blender from the fixed camera
 * (TV9b, top of frame at the top of the ticker ring) with every live surface blanked; the live surfaces are drawn over it
 * in place from manifest-r9.json (world corners in three.js units, same camera): 12 desk monitors (2:1 canvases), the
 * ticker ring's two faces. The main screen and the two side-wall screens are HTML overlays placed by project().
 * Same public API as FloorScene (TradingFloor drives either). Presentation only, read only.
 */
import * as THREE from 'three'
import type { TickerItems } from './ticker'
import { tickerKey } from './ticker'
import type { Projected } from './scene'
import { drawStrip } from './tickerStrip'
import type { DeskTone } from './deskTone'
import { V9_MON, drawDeskV9 } from './monitors'

const DIR = `${import.meta.env.BASE_URL ?? '/'}floor/`
type V3 = [number, number, number]
export interface Manifest9 {
  frame: { tx: number; top: number }
  plate: { w: number; h: number; left: number; right: number; top: number; bottom: number }
  camera: { pos: V3; fwd: V3; up: V3 }
  monitors: { slot: number; row: 'outer' | 'inner'; quad: [V3, V3, V3, V3]; tag: V3; tagW: number }[]
  wall: [V3, V3, V3, V3]
  sideWait: [V3, V3, V3, V3]
  sideTrades: [V3, V3, V3, V3]
  ticker: { outer: Ring; inner: Ring }
}
interface Ring { c: V3; r: number; y0: number; y1: number }
/** Desks fill the slots in this order: the front (inner) row centre-out, then the back (outer) row centre-out. */
export const SLOT_ORDER = [9, 8, 10, 7, 11, 3, 2, 4, 1, 5, 0, 6]
const IDLE_SCAN = { ok: true, stale: false, checked: null, lastAt: null, nextAt: null, marketOpen: false }
interface Mon { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; flash: number; lit: number }
interface TickFace { tex: THREE.CanvasTexture; canvas: HTMLCanvasElement; mesh: THREE.Mesh; inside: boolean; vw: number; W: number }
interface TickSet { faces: TickFace[] }
/** Ticker scroll speed in strip px per second (type is ~40 px: about 8 characters a second) and the dissolve time of a content change. */
const TICK = { speed: 260, fade: 1.4, h: 128 }
export type Projected9 = Projected & { sides?: { wait: { x: number; y: number }[]; trades: { x: number; y: number }[] } }

export class FloorScene9 {
  static supported() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
  }
  readonly renderer: THREE.WebGLRenderer
  readonly ready: Promise<void>
  frames = 0
  lite = false
  onFrame: (() => void) | null = null
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 400)
  private man: Manifest9 | null = null
  private mons: Mon[] = []
  private slotOf = new Map<string, number>()
  private plate: THREE.Mesh | null = null
  /** The ticker: set 0 is the live (opaque) strip; set 1 only overlays it while new content dissolves in. `pos` = canvas px scrolled (time based, never reset). */
  private tick: { key: string; items: TickerItems; pending: TickerItems | null; sets: TickSet[]; pos: [number, number]; loop: number; fade: number; ready: boolean } = { key: '', items: { up: [], down: [] }, pending: null, sets: [], pos: [0, 0], loop: 0, fade: -1, ready: false }
  private w = 1
  private h = 1
  private running = false
  private raf = 0
  private last = 0
  private disposed = false
  private fr = { l: -1, r: 1, t: 0.3, b: -0.3 }

  constructor(private host: HTMLElement, private reduced: boolean) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.setClearColor('#050806')
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.style.display = 'block'
    this.ready = this.load()
  }

  private async load() {
    const res = await fetch(DIR + 'manifest-r9.json')
    if (!res.ok) throw new Error(`manifest-r9 ${res.status}`)
    const man = (await res.json()) as Manifest9
    const tex = await new THREE.TextureLoader().loadAsync(DIR + 'room9-plate.jpg')
    if (this.disposed) { tex.dispose(); return }
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    this.man = man
    const c = man.camera
    this.cam.position.set(...c.pos); this.cam.up.set(...c.up)
    this.cam.lookAt(new THREE.Vector3(...c.pos).add(new THREE.Vector3(...c.fwd)))
    this.cam.updateMatrixWorld(true)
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
      const canvas = document.createElement('canvas'); canvas.width = V9_MON.w; canvas.height = V9_MON.h
      const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); t.minFilter = THREE.LinearMipmapLinearFilter
      const mat = new THREE.MeshBasicMaterial({ map: t, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })
      const mesh = new THREE.Mesh(g, mat); this.scene.add(mesh)
      drawDeskV9(canvas, null, IDLE_SCAN, null, null, 0); t.needsUpdate = true
      return { mesh, mat, canvas, tex: t, flash: 0, lit: 0 }
    })
    this.buildTicker(man)
    this.relayout()
    this.setSize(this.w, this.h)
  }

  private buildTicker(man: Manifest9) {
    const maxW = Math.min(16384, this.renderer.capabilities.maxTextureSize || 4096)
    this.tickMaxW = maxW
    for (let k = 0; k < 2; k++) {
      const set: TickSet = { faces: [] }
      const mk = (r: Ring, inside: boolean) => {
        const ht = r.y1 - r.y0
        const geo = new THREE.CylinderGeometry(r.r, r.r, ht, 160, 1, true)
        const canvas = document.createElement('canvas')
        const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
        const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: inside ? THREE.BackSide : THREE.FrontSide })
        if (k === 1) { mat.transparent = true; mat.opacity = 0; mat.depthWrite = false }
        const mesh = new THREE.Mesh(geo, mat)
        mesh.position.set(r.c[0], (r.y0 + r.y1) / 2, r.c[2]); mesh.visible = k === 0; mesh.renderOrder = k === 1 ? 5 : 0; this.scene.add(mesh)
        set.faces.push({ tex, canvas, mesh, inside, vw: (2 * Math.PI * r.r) / ht * TICK.h, W: 1 })
      }
      mk(man.ticker.outer, false); mk(man.ticker.inner, true)
      this.tick.sets.push(set)
    }
    this.drawSet(0, this.tick.items)
    document.fonts?.ready.then(() => { if (!this.disposed) this.drawSet(0, this.tick.items) })
  }
  private tickMaxW = 4096
  /** Draw `items` into a set's two faces (outer = up list, inner = down list). The strip keeps its own pixel density; only the repeat changes. */
  private drawSet(i: number, items: TickerItems) {
    const set = this.tick.sets[i]
    if (!set) return
    for (const f of set.faces) {
      const { W } = drawStrip(f.canvas, f.inside ? items.down : items.up, { H: TICK.h, vw: f.vw, maxW: this.tickMaxW, inside: f.inside })
      f.W = W
      const rep = f.vw / W
      f.tex.repeat.x = f.inside ? -rep : rep
      f.tex.dispose(); f.tex.needsUpdate = true
    }
    this.placeTicker(set)
    if (!this.running) this.renderOnce()
  }
  private placeTicker(set: TickSet) { set.faces.forEach((f, k) => { f.tex.offset.x = (this.tick.pos[k] / f.W) % 1 }) }
  /** New ticker content. The first set is drawn at once; later changes wait for the strip to come round (loop boundary) and then dissolve in over the same scroll position: no jump, no reset. */
  setTicker(items: TickerItems) {
    const key = tickerKey(items)
    if (key === this.tick.key) return
    this.tick.key = key
    if (!this.tick.ready || this.reduced) { this.tick.items = items; this.tick.pending = null; this.tick.ready = items.up.length + items.down.length > 0; this.drawSet(0, items); return }
    this.tick.pending = items
  }
  private tickStep(dt: number) {
    const t = this.tick, live = t.sets[0], over = t.sets[1]
    if (!live || !over) return
    if (!this.reduced) {
      t.pos[0] += dt * TICK.speed; t.pos[1] -= dt * TICK.speed
      this.placeTicker(live); if (t.fade >= 0) this.placeTicker(over)
    }
    const W = live.faces[0].W
    const loop = Math.floor(t.pos[0] / W)
    if (t.fade < 0 && t.pending && loop !== t.loop) { // the strip has come round: bring the new content in
      t.items = t.pending; t.pending = null
      this.drawSet(1, t.items)
      over.faces.forEach((f) => { f.mesh.visible = true; (f.mesh.material as THREE.MeshBasicMaterial).opacity = 0 })
      t.fade = 0
    }
    t.loop = Math.floor(t.pos[0] / live.faces[0].W)
    if (t.fade >= 0) {
      t.fade += dt / TICK.fade
      const o = Math.min(1, t.fade), e = o * o * (3 - 2 * o)
      over.faces.forEach((f) => { (f.mesh.material as THREE.MeshBasicMaterial).opacity = e })
      if (t.fade >= 1) { // same pixels underneath now, hide the overlay
        this.drawSet(0, t.items)
        over.faces.forEach((f) => { f.mesh.visible = false; (f.mesh.material as THREE.MeshBasicMaterial).opacity = 0 })
        t.fade = -1; t.loop = Math.floor(t.pos[0] / live.faces[0].W)
      }
    }
  }

  /* ---- desks ---- */
  setDesks(ids: string[]) {
    this.slotOf.clear()
    ids.slice(0, SLOT_ORDER.length).forEach((id, i) => this.slotOf.set(id, SLOT_ORDER[i]))
    this.relayout()
  }
  private relayout() {
    if (!this.mons.length) return
    const used = new Set(this.slotOf.values())
    this.mons.forEach((m, k) => { if (!used.has(k)) { drawDeskV9(m.canvas, null, IDLE_SCAN, null, null, 0); m.tex.needsUpdate = true; m.mat.color.setScalar(0.75) } })
    if (!this.running) this.renderOnce()
  }
  private mon(id: string) { const k = this.slotOf.get(id); return k == null ? undefined : this.mons[k] }
  deskCanvases(id: string): HTMLCanvasElement[] { const m = this.mon(id); return m ? [m.canvas] : [] }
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
  setSize(w: number, h: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h)
    const dpr = window.devicePixelRatio || 1, cap = Math.sqrt(4.2e6 / (this.w * this.h))
    this.renderer.setPixelRatio(Math.max(Math.min(1, dpr), Math.min(dpr, cap, this.lite ? 1 : 2)))
    this.renderer.setSize(this.w, this.h, false)
    this.renderer.domElement.style.width = this.w + 'px'; this.renderer.domElement.style.height = this.h + 'px'
    const m = this.man
    if (!m) return
    // fit the width (side screens edge to edge), top of frame at the top of the ticker ring; a narrow screen that would
    // run past the plate's bottom keeps the plate's height and crops the sides instead
    const a = this.w / this.h, T = m.frame.top, tx = m.frame.tx
    let l = -tx, r = tx, b = T - (2 * tx) / a
    if (b < m.plate.bottom) { b = m.plate.bottom; const half = ((T - b) * a) / 2; l = -half; r = half }
    this.fr = { l, r, t: T, b }
    const n = this.cam.near
    this.cam.projectionMatrix.makePerspective(l * n, r * n, T * n, b * n, n, this.cam.far)
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert()
    this.renderOnce()
  }
  project(): Projected9 {
    const m = this.man
    if (!m) return { wall: { left: 0, top: 0, width: 0, height: 0 }, desks: {}, ring: { x: this.w / 2, y: 0 } }
    const P = (v: V3 | THREE.Vector3) => { const p = (Array.isArray(v) ? new THREE.Vector3(...v) : v.clone()).project(this.cam); return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h } }
    const wq = m.wall.map(P), xs = wq.map((p) => p.x), ys = wq.map((p) => p.y)
    const ri = m.ticker.inner, ringLow = P([ri.c[0] - ri.r, ri.y0, ri.c[2]]).y + 2
    const top = Math.max(Math.min(...ys), ringLow), bottom = Math.max(...ys)
    const wall = { left: Math.min(...xs), top, width: Math.max(...xs) - Math.min(...xs), height: bottom - top }
    const desks: Projected['desks'] = {}
    for (const [id, k] of this.slotOf) {
      const mm = m.monitors[k]; if (!mm) continue
      const q = mm.quad, dir = new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])).normalize().multiplyScalar(mm.tagW / 2)
      const c = new THREE.Vector3(...mm.tag), l = P(c.clone().sub(dir)), r = P(c.clone().add(dir)), p = P(c)
      desks[id] = { x: p.x, y: p.y, s: 10 / this.cam.position.distanceTo(c), w: Math.hypot(r.x - l.x, r.y - l.y) }
    }
    const ro = m.ticker.outer
    return { wall, desks, ring: P([ro.c[0], ro.y1, ro.c[2]]), sides: { wait: m.sideWait.map(P), trades: m.sideTrades.map(P) }, screens: Object.fromEntries([...this.slotOf].map(([id, k]) => [id, (m.monitors[k]?.quad ?? []).map(P)])) }
  }

  /* ---- loop ---- */
  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.loop) }
  stop() { this.running = false; cancelAnimationFrame(this.raf) }
  renderOnce() { if (this.man) this.renderer.render(this.scene, this.cam) }
  private loop = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.loop)
    const gap = now - this.last
    if (gap < 31) return
    this.last = now
    const dt = Math.min(0.1, gap / 1000)
    this.tickStep(dt)
    for (const m of this.mons) {
      if (m.flash > 0) m.flash = Math.max(0, m.flash - dt / 1.6)
      if (this.slotOf.size && [...this.slotOf.values()].includes(this.mons.indexOf(m))) m.mat.color.setScalar(1 + 0.45 * Math.sin(Math.min(1, m.flash) * Math.PI))
    }
    this.onFrame?.()
    this.renderOnce()
    this.frames++
  }
  dispose() {
    this.stop(); this.disposed = true
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.MeshBasicMaterial | undefined; mat?.map?.dispose(); mat?.dispose?.() })
    this.renderer.dispose(); this.renderer.domElement.remove()
  }
}
