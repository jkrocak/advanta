/**
 * Live Floor canvas engine (2.5D floating water). A calm, clear, green-tinted water surface lies tilted under the
 * hub; strategy nodes float on it like moored boats, each bobbing and swaying on its own phase on a slack line with
 * dots flowing to the hub. The header drop gathers out of a clinging wavy layer and falls into the hub: imperfect
 * rings with peaks and troughs spread out and rock each node in turn, then all settles. With new Potential buys,
 * 1-3 droplets fly to the strategy that produced each one (the node dips). Canvas 2D, ~30 fps when calm, paused
 * when hidden (caller), still under reduced motion.
 */
export interface Pt { x: number; y: number }
export interface NodeG extends Pt { lit: number; usage: number; s: number } // s = depth scale (front > back)
export interface Geom { w: number; h: number; anchor: Pt; filmW: number; rMax: number; hub: Pt & { r: number }; poolR: number; tilt: number; nodes: NodeG[] }
interface Drop { kind: 'main' | 'mist' | 'bead' | 'sat'; x: number; y: number; vx: number; vy: number; r: number; age: number; from?: Pt; to?: Pt & { key: string; s: number }; T?: number; lift?: number; land?: number; onHit?: (k: string) => void; trail: Pt[] }
interface Rip { x: number; y: number; t0: number; v: number; life: number; a: number; ph: number[]; echo: number; small?: boolean }
interface Ring { x: number; y: number; r0: number; max: number; age: number; life: number; a: number; a0?: number; span?: number }

import { dropDims, filmPath } from './film'

const G_ACC = 3200
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** Radius of a floating strategy pad (shared with the labels in LiveView). */
export const padR = (g: Geom, depth: number) => Math.min(24 * (g.h / 1080) + 4, (g.poolR / 1.18) * 0.12) * depth
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }

export class LiveEngine {
  /** Shared hint for other animations on the page (card water drops its frame rate when the device is slow). */
  static slow = false
  private ctx: CanvasRenderingContext2D
  private g: Geom | null = null
  private dpr = 1
  private raf = 0
  private last = 0
  private t = 0
  private running = false
  private fill = 0
  private vol = 0.05
  private ripe = false
  private phase: 'form' | 'pinch' | 'fall' = 'form'
  private pinchT = 0
  private recoil = 0
  private recoilV = 0
  private drops: Drop[] = []
  private rings: Ring[] = []
  private fronts: Ring[] = []
  private crown: { age: number; life: number } | null = null
  private jet: { t0: number; shed: boolean } | null = null // the column that rises after impact (Worthington jet)
  private spark = Array.from({ length: 46 }, (_, i) => ({ x: (Math.sin(i * 91.7) + 1) / 2, y: (Math.sin(i * 37.3) + 1) / 2, w: 0.6 + ((i * 0.618) % 1) * 1.4, p: i * 2.17 }))
  private ripples: Rip[] = [] // irregular rings on the water (impact, node dips)
  private waves: { t0: number; v: number; amp: number }[] = [] // swells that rock the moored nodes in turn
  private dips = new Map<number, number>() // node index → time a droplet landed on it
  private posCache: { x: number; y: number; wx: number; wy: number; disp: number }[] = []
  private hubGlow = 0
  private pending: (Pt & { key: string })[] = []
  private onHit: (k: string) => void = () => {}
  private onImpact: () => void = () => {}
  private quiet = false
  private dots: { n: number; u: number; s: number }[] = []
  private flash = new Map<number, number>()
  private frameSkip = 0
  private cost = 0 // smoothed draw time (ms)
  /** Slow device (e.g. a TV browser): lighter drawing so the water keeps ~30 fps. */
  lite = false
  private lastDraw = 0
  private gapAvg = 33
  private liteAt = 0
  /** The ocean lives on its own canvas behind the scene: lower resolution, redrawn ~12×/s (4×/s on slow devices). */
  private bg: HTMLCanvasElement
  private bgCtx: CanvasRenderingContext2D
  private bgScale = 0.75
  private bgLast = -1
  constructor(private canvas: HTMLCanvasElement, private reduced: boolean) {
    this.ctx = canvas.getContext('2d')!
    this.bg = document.createElement('canvas'); this.bg.className = canvas.className + ' lf-ocean'; this.bg.setAttribute('aria-hidden', 'true')
    for (const a of Array.from(canvas.attributes)) if (a.name.startsWith('data-v-')) this.bg.setAttribute(a.name, '') // scoped styles apply
    canvas.parentNode?.insertBefore(this.bg, canvas)
    this.bgCtx = this.bg.getContext('2d')!
  }
  dispose() { this.stop(); this.bg.remove() }

  setGeom(g: Geom) {
    this.g = g
    const px = g.w * g.h
    // cap the device pixels the scene paints (~2.2 M): big TVs and high-density tablets stay smooth
    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, Math.sqrt(2.2e6 / Math.max(1, px))))
    this.canvas.width = Math.round(g.w * this.dpr); this.canvas.height = Math.round(g.h * this.dpr)
    this.canvas.style.width = g.w + 'px'; this.canvas.style.height = g.h + 'px'
    this.bg.width = Math.round(g.w * this.bgScale); this.bg.height = Math.round(g.h * this.bgScale)
    this.bg.style.width = g.w + 'px'; this.bg.style.height = g.h + 'px'; this.bgLast = -1
    if (this.dots.length !== g.nodes.length * 3) { this.dots = []; g.nodes.forEach((_, n) => { for (let k = 0; k < 3; k++) this.dots.push({ n, u: Math.random(), s: 0.08 + Math.random() * 0.05 }) }) }
    if (!this.running) this.draw(0)
  }
  setFill(frac: number, ripe: boolean) { this.fill = frac; this.ripe = ripe }
  get busy() { return this.phase !== 'form' || this.drops.some((d) => d.kind === 'main') }
  /** Let the drop go. targets = strategy nodes to splash to (empty → waves only); quiet → waves only. */
  release(targets: (Pt & { key: string })[], onHit: (k: string) => void, onImpact: () => void, quiet = false) {
    this.pending = targets; this.onHit = onHit; this.onImpact = onImpact; this.quiet = quiet || !targets.length
    if (this.reduced || !this.g) { targets.forEach((t) => onHit(t.key)); onImpact(); this.vol = 0.05; return }
    if (this.phase === 'form') { this.phase = 'pinch'; this.pinchT = 0 }
  }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.loop) }
  stop() { this.running = false; cancelAnimationFrame(this.raf) }
  private loop = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.loop)
    const active = this.phase !== 'form' || this.drops.length > 0 || this.rings.length > 0 || this.ripples.length > 0 || !!this.crown || !!this.jet
    if (!active && (this.frameSkip++ & 1)) return // calm: ~30 fps
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    const t0 = performance.now()
    const gap = now - this.lastDraw; this.lastDraw = now
    this.draw(dt)
    this.cost = this.cost * 0.95 + (performance.now() - t0) * 0.05
    // slow device: judged by the real time between frames (painting counts, not just our JS)
    if (gap < 500) this.gapAvg = this.gapAvg * 0.95 + gap * 0.05
    if (!this.lite && (this.cost > 9 || this.gapAvg > 50)) { this.lite = true; this.liteAt = now }
    else if (this.lite && this.cost < 3 && this.gapAvg < 36 && now - this.liteAt > 30000) this.lite = false
    LiveEngine.slow = this.lite
  }
  private scale() { return this.g ? this.g.h / 1080 : 1 }
  /** Point on the tilted pool plane at ground offset (dx, dz) from the hub. */
  private plane(dx: number, dz: number): Pt { const g = this.g!; return { x: g.hub.x + dx, y: g.hub.y + dz * g.tilt } }

  private draw(dt: number) {
    const g = this.g
    if (!g) return
    const c = this.ctx
    this.t += dt
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    c.clearRect(0, 0, g.w, g.h)
    this.step(dt)
    const every = this.reduced ? 1e9 : this.lite ? 0.8 : 1 / 12
    const want = this.lite ? 0.45 : 0.75 // slow device: a coarser ocean (it is soft water, the loss is barely visible)
    if (want !== this.bgScale) { this.bgScale = want; this.bg.width = Math.round(g.w * want); this.bg.height = Math.round(g.h * want); this.bgLast = -1 }
    if (this.bgLast < 0 || this.t - this.bgLast >= every) {
      this.bgLast = this.t
      const b = this.bgCtx
      b.setTransform(this.bgScale, 0, 0, this.bgScale, 0, 0); b.clearRect(0, 0, g.w, g.h)
      this.drawOcean(b, g)
    }
    this.drawPool(c, g)
    for (const r of this.rings) this.drawRing(c, g, r)
    for (const r of this.ripples) this.drawRipple(c, g, r)
    this.drawCouncil(c, g, dt) // includes the platform, between back and front mooring lines
    if (this.crown) this.drawCrown(c, g)
    if (this.jet) this.drawJet(c, g)
    for (const d of this.drops) this.drawDrop(c, d)
    this.drawFilm(c, g)
  }

  private step(dt: number) {
    const g = this.g!, S = this.scale()
    this.vol += (Math.max(0.04, this.fill) - this.vol) * Math.min(1, dt * 1.5)
    this.hubGlow *= Math.exp(-dt * 1.4)
    this.recoilV += (-260 * this.recoil - 9 * this.recoilV) * dt; this.recoil += this.recoilV * dt
    if (this.phase === 'pinch') {
      this.pinchT += dt
      if (this.pinchT > 0.07) {
        const R = g.rMax, L = R * 2.6
        this.drops.push({ kind: 'main', x: g.anchor.x, y: g.anchor.y + L * 0.68, vx: 0, vy: 140 * S, r: R, age: 0, trail: [] })
        this.drops.push({ kind: 'mist', x: g.anchor.x, y: g.anchor.y + R * 0.5, vx: 0, vy: 20 * S, r: Math.max(1.5, R * 0.13), age: 0, trail: [] })
        this.phase = 'fall'; this.fallAt = this.t; this.vol = 0.03; this.recoil = 0; this.recoilV = -3
      }
    }
    const grav = G_ACC * S
    for (const d of this.drops) {
      d.age += dt
      if (d.kind === 'sat' && d.from && d.to && d.T && d.lift != null) {
        const u = clamp01(d.age / d.T), e = u * u * (3 - 2 * u)
        d.x = lerp(d.from.x, d.to.x, e); d.y = lerp(d.from.y, d.to.y, e) - d.lift * 4 * u * (1 - u)
        d.r = lerp(3.2, 3.2 * d.to.s, u) * S + 1
        d.trail.push({ x: d.x, y: d.y }); if (d.trail.length > 8) d.trail.shift()
        if (u >= 1) {
          d.age = -1
          const i = g.nodes.findIndex((n) => Math.abs(n.x - d.to!.x) < 1 && Math.abs(n.y - d.to!.y) < 1)
          if (i >= 0) { this.flash.set(i, this.t); this.dips.set(i, this.t) }
          this.ripples.push({ x: d.to.x, y: d.to.y, t0: this.t, v: 34 * S * d.to.s, life: 1.4, a: 0.5, ph: [Math.random() * 6, Math.random() * 6, Math.random() * 6], echo: 2, small: true })
          d.onHit?.(d.to.key)
        }
        continue
      }
      d.vy += grav * dt * (d.kind === 'mist' ? 0.9 : 1)
      d.x += d.vx * dt; d.y += d.vy * dt
      if ((d.kind === 'main' || d.kind === 'mist') && d.y >= g.hub.y) { d.age = -1; if (d.kind === 'main') this.splash(); else this.ripples.push({ x: g.hub.x, y: g.hub.y, t0: this.t, v: 40 * S, life: 1.2, a: 0.2, ph: [1, 2, 3], echo: 1, small: true }) }
      if (d.kind === 'bead' && d.land != null && d.vy > 0 && d.y >= d.land) { d.age = -1; this.rings.push({ x: d.x, y: d.land, r0: 1, max: 9 * S, age: 0, life: 0.5, a: 0.35 }) }
      if (d.y > g.h + 40) d.age = -1
    }
    this.drops = this.drops.filter((d) => d.age >= 0)
    if (this.phase === 'fall' && !this.drops.some((d) => d.kind === 'main')) this.phase = 'form'
    for (const r of this.rings) r.age += dt
    for (const f of this.fronts) f.age += dt
    this.rings = this.rings.filter((r) => r.age < r.life)
    this.fronts = this.fronts.filter((f) => f.age < f.life)
    this.ripples = this.ripples.filter((r) => this.t - r.t0 < r.life)
    this.waves = this.waves.filter((w) => this.t - w.t0 < 12)
    if (this.crown) { this.crown.age += dt; if (this.crown.age > this.crown.life) this.crown = null }
  }

  private splash() {
    const g = this.g!, S = this.scale(), hub = g.hub
    this.hubGlow = this.quiet ? 0.35 : 1
    // imperfect, roughly circular rings with peaks and troughs; a swell travels out and rocks each node in turn
    const v = g.poolR / 3.2
    const rnd = () => Math.random() * Math.PI * 2
    this.ripples.push({ x: hub.x, y: hub.y, t0: this.t, v, life: 4.2, a: this.quiet ? 0.3 : 0.5, ph: [rnd(), rnd(), rnd()], echo: this.quiet ? 1 : 2 })
    this.waves.push({ t0: this.t, v, amp: (this.quiet ? 3 : 5) * S })
    if (this.quiet) { this.pending = []; this.onImpact(); return }
    // a small crown with beads on its tips, then a column rises from the centre and throws off a droplet
    this.crown = { age: 0, life: 0.9 }
    if (!this.lite) this.jet = { t0: this.t, shed: false }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, p = this.plane(Math.cos(a) * hub.r * 0.5, Math.sin(a) * hub.r * 0.5)
      const sp = (140 + Math.random() * 120) * S
      this.drops.push({ kind: 'bead', x: p.x, y: p.y - hub.r * 0.35, vx: Math.cos(a) * sp * 0.5, vy: -(220 + Math.random() * 160) * S, r: 1.4 + Math.random() * 1.5, age: 0, land: p.y + Math.sin(a) * hub.r * 0.4 * g.tilt, trail: [] })
    }
    // 1 to 3 small droplets fly up and land on the strategy that produced each new buy (first one reports the hit)
    let k = 0
    this.pending.slice(0, 14).forEach((T) => {
      const node = g.nodes.find((nn) => Math.abs(nn.x - T.x) < 1 && Math.abs(nn.y - T.y) < 1)
      const count = 1 + (Math.abs(Math.round(T.x * 7 + T.y * 13)) % 3)
      for (let j = 0; j < count; j++) {
        const from = { x: hub.x + (Math.random() - 0.5) * hub.r * 0.4, y: hub.y - hub.r * 0.3 }
        const dist = Math.hypot(T.x - from.x, T.y - from.y)
        this.drops.push({ kind: 'sat', x: from.x, y: from.y, vx: 0, vy: 0, r: 3, age: -(k++ * 0.05) - j * 0.12, from, to: { ...T, s: node?.s ?? 1 }, T: 0.85 + dist / (1900 * S) + j * 0.05, lift: (110 + dist * 0.28) * S * (1 - j * 0.12), onHit: j === 0 ? this.onHit : undefined, trail: [] })
      }
    })
    this.pending = []
    this.onImpact()
  }

  /* ---------- the header drop: a clinging wavy layer that gathers into one drop ---------- */
  /**
   * One continuous thin wavy layer of clear, green-tinted water clings to the header's bottom edge. Over the 5-minute
   * cycle it narrows and pulls its water into one drop (a smaller neighbour slides in and merges), which becomes the
   * glassy teardrop (unchanged), pinches and falls. The layer stays and re-forms flat over 30 s after each fall.
   */
  private fallAt = -1e9
  private drawFilm(c: CanvasRenderingContext2D, g: Geom) {
    const S = this.scale(), ax = g.anchor.x, ay = g.anchor.y, W = g.filmW, t = this.t
    const v = this.phase === 'pinch' ? 1 : this.vol
    const s = this.phase === 'pinch' ? 1 : smooth(0.06, 0.97, v)
    const reform = 0.85 * (1 - smooth(0, 1, (t - this.fallAt) / 30))
    const fin = { W, mx: W / 2, th: 2.3 * S, amp: this.reduced ? 0 : 0.8 * S, t: this.reduced ? 0 : t, taper: Math.max(0.85 * s, reform), s: this.phase === 'fall' ? 0 : s, n: this.phase === 'fall' ? 0 : smooth(0.2, 0.8, s), R1: g.rMax, Lr: 2.5, m1: 1.7 }
    c.save()
    c.translate(ax - W / 2, ay)
    c.beginPath(); c.rect(-W, 0, W * 3, g.h); c.clip() // clings to the edge: nothing above it
    const path = new Path2D(filmPath(fin))
    const wg = c.createLinearGradient(0, 0, 0, g.rMax * 2.6)
    wg.addColorStop(0, 'rgba(190,250,215,0.20)'); wg.addColorStop(0.5, 'rgba(62,214,122,0.26)'); wg.addColorStop(1, 'rgba(150,245,190,0.5)')
    // no stroke (it would outline each part separately); a soft light edge and glow define the one body of water
    c.shadowColor = 'rgba(205,255,225,0.55)'; c.shadowBlur = this.lite ? 0 : (2.5 * S)
    c.fillStyle = wg; c.fill(path, 'nonzero')
    c.shadowColor = 'rgba(31,166,78,0.4)'; c.shadowBlur = this.lite ? 0 : (8 * S); c.fill(path, 'nonzero'); c.shadowBlur = 0
    const dd = dropDims(fin)
    if (fin.s > 0.05) { c.beginPath(); c.ellipse(W / 2 - dd.R * 0.38, dd.L * 0.6, dd.R * 0.16, dd.R * 0.28, -0.4, 0, Math.PI * 2); c.fillStyle = `rgba(255,255,255,${0.6 * Math.min(1, fin.s * 2)})`; c.fill() }
    c.restore()
    // the final glassy teardrop (exact existing look) fades in over the last of the growth
    const glass = this.phase === 'pinch' ? 1 : this.phase === 'fall' ? 0 : smooth(0.8, 1, s)
    if (glass <= 0.01) return
    const pinch = this.phase === 'pinch' ? Math.min(1, this.pinchT / 0.07) : 0
    const wob = this.reduced ? 0 : (0.01 + (this.ripe ? 0.025 : 0)) * Math.sin(t * 6.5)
    const R = dd.R, L = dd.L * (1 + 0.15 * pinch) * (1 - wob) * (1 - 0.15 * this.recoil)
    const Wd = R * (1 + wob * 0.8) * (1 - 0.1 * pinch), m = dd.m + 0.5 * pinch
    c.save(); c.globalAlpha = glass
    c.beginPath()
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2
      const x = ax + Wd * Math.sin(a) * Math.pow(Math.abs(Math.sin(a / 2)), m)
      const y = ay + ((1 - Math.cos(a)) / 2) * L
      i ? c.lineTo(x, y) : c.moveTo(x, y)
    }
    c.closePath()
    this.liquidFill(c, ax, ay + L * 0.66, R, 1)
    c.restore()
  }

  /** Glassy liquid: deep core, dark refraction crescent, bright rim, specular glint and a caustic. */
  private liquidFill(c: CanvasRenderingContext2D, x: number, y: number, R: number, glow: number) {
    c.shadowColor = `rgba(31,166,78,${0.35 * glow})`; c.shadowBlur = this.lite ? 0 : (R * 0.8)
    const grd = c.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.08, x, y, R * 1.2)
    grd.addColorStop(0, '#9BF2C0'); grd.addColorStop(0.3, '#2DBE63'); grd.addColorStop(0.75, '#0C6A2F'); grd.addColorStop(1, '#06401C')
    c.fillStyle = grd; c.fill(); c.shadowBlur = 0
    c.lineWidth = Math.max(0.8, R * 0.05); c.strokeStyle = 'rgba(190,255,215,0.35)'; c.stroke()
    c.clip()
    const rf = c.createRadialGradient(x - R * 0.45, y + R * 0.55, 0, x - R * 0.45, y + R * 0.55, R * 0.8)
    rf.addColorStop(0, 'rgba(2,20,8,0.55)'); rf.addColorStop(1, 'rgba(2,20,8,0)')
    c.fillStyle = rf; c.fillRect(x - R * 2, y - R * 2, R * 4, R * 4)
    const cg = c.createRadialGradient(x + R * 0.2, y + R * 0.62, 0, x + R * 0.2, y + R * 0.62, R * 0.55)
    cg.addColorStop(0, 'rgba(170,255,205,0.45)'); cg.addColorStop(1, 'rgba(170,255,205,0)')
    c.fillStyle = cg; c.fillRect(x - R * 2, y - R * 2, R * 4, R * 4)
    c.beginPath(); c.ellipse(x - R * 0.36, y - R * 0.34, R * 0.14, R * 0.28, -0.5, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fill()
    c.beginPath(); c.arc(x + R * 0.3, y - R * 0.5, R * 0.05, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill()
  }

  private drawDrop(c: CanvasRenderingContext2D, d: Drop) {
    const sp = Math.hypot(d.vx, d.vy)
    if (d.kind === 'main' || d.kind === 'mist') {
      const st = Math.min(0.3, sp / 5000), ry = d.r * (1 + st), rx = d.r * (1 - st * 0.6)
      c.save(); c.beginPath()
      c.moveTo(d.x, d.y - ry * (1.25 + st))
      c.bezierCurveTo(d.x + rx * 0.5, d.y - ry * 0.8, d.x + rx, d.y - ry * 0.2, d.x + rx, d.y + ry * 0.1)
      c.arc(d.x, d.y + ry * 0.1, rx, 0, Math.PI, false)
      c.bezierCurveTo(d.x - rx, d.y - ry * 0.2, d.x - rx * 0.5, d.y - ry * 0.8, d.x, d.y - ry * (1.25 + st))
      c.closePath(); this.liquidFill(c, d.x, d.y, Math.max(rx, 2), 1); c.restore()
      return
    }
    c.save()
    if (d.trail.length > 1) {
      c.beginPath(); c.moveTo(d.trail[0].x, d.trail[0].y); for (const p of d.trail) c.lineTo(p.x, p.y)
      c.strokeStyle = 'rgba(110,231,160,0.25)'; c.lineWidth = Math.max(1, d.r * 0.7); c.lineCap = 'round'; c.stroke()
    }
    c.beginPath(); c.arc(d.x, d.y, d.r, 0, Math.PI * 2)
    if (d.kind === 'sat') { c.shadowColor = 'rgba(62,214,122,0.8)'; c.shadowBlur = this.lite ? 0 : (6 + 6 * (1 - (d.to?.s ?? 1))) } // farther = softer
    this.liquidFill(c, d.x, d.y, d.r, 0.6)
    c.restore()
  }

  /* ---------- the water surface ---------- */
  private drawPool(c: CanvasRenderingContext2D, g: Geom) {
    const { hub, poolR, tilt } = g, S = this.scale(), t = this.t
    c.save()
    // one clear, green-tinted tilted water surface that feathers out at its edge (no rings, no backdrop)
    c.translate(hub.x, hub.y); c.scale(1, tilt)
    const pg = c.createRadialGradient(0, -poolR * 0.15, poolR * 0.05, 0, 0, poolR * 1.25)
    pg.addColorStop(0, 'rgba(120,230,170,0.10)'); pg.addColorStop(0.55, 'rgba(40,170,95,0.08)'); pg.addColorStop(1, 'rgba(10,40,22,0)')
    c.beginPath(); c.arc(0, 0, poolR * 1.25, 0, Math.PI * 2); c.fillStyle = pg; c.fill()
    c.restore()
    // slow gentle swell: faint irregular crests drifting outward
    if (!this.reduced && !this.lite) for (let k = 0; k < 2; k++) {
      const u = ((t / 16 + k / 2) % 1), R = poolR * (0.3 + 0.9 * u), a = 0.08 * Math.sin(Math.PI * u)
      this.irregular(c, hub.x, hub.y, R, tilt, [k * 2.1 + t * 0.05, k * 1.3, k * 0.7 + t * 0.1], 0.02, '190,250,215', a, 1.1)
    }
  }
  /* ---------- the green ocean behind the hub: a tilted sea lit from the platform ---------- */
  private drawOcean(c: CanvasRenderingContext2D, g: Geom) {
    const S = this.scale(), t = this.reduced ? 0 : this.t, W = g.w, H = g.h, hub = g.hub
    const yh = Math.max(g.anchor.y + 120 * S, hub.y - g.poolR * g.tilt - 110 * S) // horizon
    // deep water body: a faint haze line at the horizon, darker far away, deep green under the hub
    const og = c.createLinearGradient(0, yh - 30 * S, 0, H)
    og.addColorStop(0, 'rgba(10,46,24,0)'); og.addColorStop(0.03, 'rgba(26,96,52,0.42)'); og.addColorStop(0.12, 'rgba(6,34,18,0.78)')
    og.addColorStop(0.5, 'rgba(8,46,24,0.9)'); og.addColorStop(1, 'rgba(3,20,10,0.94)')
    c.fillStyle = og; c.fillRect(0, yh - 30 * S, W, H - yh + 30 * S)
    // the platform's light spreading over the water (an ellipse, flattened by the tilt)
    c.save(); c.translate(hub.x, hub.y + g.poolR * g.tilt * 0.15); c.scale(1, 0.42)
    const lr = Math.max(W * 0.46, g.poolR * 1.6), lg = c.createRadialGradient(0, 0, 0, 0, 0, lr)
    lg.addColorStop(0, 'rgba(60,200,105,0.42)'); lg.addColorStop(0.35, 'rgba(34,150,74,0.2)'); lg.addColorStop(0.7, 'rgba(18,90,44,0.07)'); lg.addColorStop(1, 'rgba(10,60,30,0)')
    c.fillStyle = lg; c.beginPath(); c.arc(0, 0, lr, 0, Math.PI * 2); c.fill(); c.restore()
    const lightAt = (x: number, y: number) => Math.exp(-(((x - hub.x) / (W * 0.4)) ** 2) - (((y - hub.y) / (H * 0.42)) ** 2))
    // broad rolling swells: each band has a dark back slope and a broken, long highlight on its crest
    const B = this.lite ? 9 : 17, step = (this.lite ? 30 : 18) * S + 4
    const crest = (j: number, x: number) => {
      const u = (j + 0.5) / B, y0 = yh + (H - yh) * Math.pow(u, 1.55)
      const amp = lerp(2, 22, u) * S, wl = lerp(130, 760, u) * S, sp = lerp(0.18, 0.45, u)
      return y0 + amp * (Math.sin(x / wl * 6.28 + t * sp + j * 1.7) * 0.75 + Math.sin(x / wl * 13.7 - t * sp * 1.4 + j * 0.9) * 0.25)
    }
    for (let j = 0; j < B; j++) {
      const u = (j + 0.5) / B, gap = ((H - yh) * (Math.pow((j + 1.5) / B, 1.55) - Math.pow(u, 1.55)))
      // back slope (trough) under the crest
      c.beginPath()
      for (let x = -step; x <= W + step; x += step) { const y = crest(j, x); x === -step ? c.moveTo(x, y) : c.lineTo(x, y) }
      for (let x = W + step; x >= -step; x -= step) c.lineTo(x, crest(j, x) + gap * 0.5)
      c.closePath(); c.fillStyle = `rgba(0,14,6,${lerp(0.1, 0.24, u)})`; c.fill()
      // lit face of the swell just below its crest (brighter near the platform's light)
      const y0 = crest(j, hub.x), fl = 0.05 + 0.13 * lightAt(hub.x, y0)
      let face: string | CanvasGradient = `rgba(90,220,140,${fl * 0.5})`
      if (!this.lite) { face = c.createLinearGradient(0, y0 - gap * 0.15, 0, y0 + gap * 0.55); face.addColorStop(0, `rgba(90,220,140,${fl})`); face.addColorStop(1, 'rgba(90,220,140,0)') }
      c.beginPath()
      for (let x = -step; x <= W + step; x += step) { const y = crest(j, x); x === -step ? c.moveTo(x, y) : c.lineTo(x, y) }
      for (let x = W + step; x >= -step; x -= step) c.lineTo(x, crest(j, x) - gap * 0.42)
      c.closePath(); c.fillStyle = face; c.fill()
      // crest highlight in three brightness buckets (long streaks that come and go along the swell)
      const paths = [new Path2D(), new Path2D(), new Path2D()]
      let px = -step, py = crest(j, -step)
      for (let x = 0; x <= W + step; x += step) {
        const y = crest(j, x), mx = x - step / 2
        const hl = Math.sin(mx / (lerp(160, 700, u) * S) + j * 2.3 + t * 0.12) * 0.65 + Math.sin(mx / (lerp(55, 230, u) * S) - j + t * 0.3) * 0.35
        const k = clamp01((hl - 0.25) / 0.75) * (0.35 + 1.1 * lightAt(mx, y)) * smooth(yh, yh + 50 * S, y)
        const bkt = Math.min(2, Math.floor(k * 3.2))
        if (k > 0.1) { paths[bkt].moveTo(px, py); paths[bkt].lineTo(x, y) }
        px = x; py = y
      }
      paths.forEach((path, bk) => { c.strokeStyle = `rgba(170,255,205,${(0.08 + 0.14 * bk) * lerp(0.8, 1.15, u)})`; c.lineWidth = lerp(0.8, 3.4, u) * (0.8 + 0.3 * bk); c.stroke(path) })
    }
    // light path: shimmering reflection streaks on the water in front of the platform
    const R = this.platR(g)
    for (let k = 0; k < (this.lite ? 7 : 14); k++) {
      const q = k / 14, y = hub.y + R * 0.45 + Math.pow(q, 1.3) * (H - hub.y) * 0.75
      if (y > H) break
      const x = hub.x + Math.sin(t * 0.9 + k * 2.1) * R * 0.2 * (1 + q * 2), len = R * (0.5 + 1.2 * q) * (0.6 + 0.4 * Math.sin(t * 1.7 + k * 1.3))
      c.fillStyle = `rgba(170,255,205,${0.2 * (1 - q)})`; c.fillRect(x - len / 2, y, len, Math.max(1, (1 + q * 2) * S))
    }
    if (!this.lite && !this.reduced) {
      // glints on the swell
      for (const p of this.spark) {
        const k = Math.pow(Math.max(0, Math.sin(t * p.w + p.p)), 14)
        if (k < 0.05) continue
        const y = yh + (H - yh) * Math.pow(0.08 + p.y * 0.9, 1.55), x = p.x * W, r = (1 + 2.2 * p.y) * S * k
        c.fillStyle = `rgba(220,255,232,${0.75 * k})`
        c.fillRect(x - r * 2.2, y - 0.5, r * 4.4, 1); c.fillRect(x - 0.5, y - r * 1.2, 1, r * 2.4)
      }
      // soft caustic light drifting around the hub
      for (let i = 0; i < 3; i++) {
        const a = t * 0.07 + i * 2.1, RR = g.poolR * (0.45 + 0.2 * Math.sin(t * 0.11 + i))
        const x = hub.x + Math.cos(a) * RR, y = hub.y + Math.sin(a) * RR * g.tilt, rr = g.poolR * 0.35
        c.save(); c.translate(x, y); c.scale(1, g.tilt)
        const cg = c.createRadialGradient(0, 0, 0, 0, 0, rr); cg.addColorStop(0, 'rgba(120,240,160,0.07)'); cg.addColorStop(1, 'rgba(120,240,160,0)')
        c.fillStyle = cg; c.beginPath(); c.arc(0, 0, rr, 0, Math.PI * 2); c.fill(); c.restore()
      }
    }
    // dimmer toward the sides and the far water
    const eg = c.createLinearGradient(0, 0, W, 0)
    eg.addColorStop(0, 'rgba(2,10,5,0.6)'); eg.addColorStop(0.2, 'rgba(2,10,5,0)'); eg.addColorStop(0.8, 'rgba(2,10,5,0)'); eg.addColorStop(1, 'rgba(2,10,5,0.6)')
    c.fillStyle = eg; c.fillRect(0, yh - 30 * S, W, H - yh + 30 * S)
    const fg = c.createLinearGradient(0, yh, 0, hub.y)
    fg.addColorStop(0, 'rgba(2,10,5,0.35)'); fg.addColorStop(1, 'rgba(2,10,5,0)')
    c.fillStyle = fg; c.fillRect(0, yh + 2 * S, W, hub.y - yh)
  }
  /** Platform radius: big and heavy, but always well inside the ring of moored pads. */
  platR(g: Geom) { return Math.min(g.hub.r * 1.75, (g.poolR / 1.18) * 0.36) }
  /* ---------- the hub: a heavy two-tier metal platform with a glowing water basin ---------- */
  private metal(c: CanvasRenderingContext2D, x: number, R: number, dim = 1) {
    const m = c.createLinearGradient(x - R, 0, x + R, 0)
    m.addColorStop(0, '#07100B'); m.addColorStop(0.14, `rgba(42,60,50,${dim})`); m.addColorStop(0.3, `rgba(118,142,128,${dim})`); m.addColorStop(0.44, '#26362D')
    m.addColorStop(0.7, '#141F19'); m.addColorStop(0.86, `rgba(60,78,68,${dim})`); m.addColorStop(1, '#060D09')
    return m
  }
  /** A vertical wall between two tilted ellipses (front half visible). */
  private wall(c: CanvasRenderingContext2D, x: number, yTop: number, yBot: number, R: number, tilt: number) {
    c.beginPath(); c.ellipse(x, yBot, R, R * tilt, 0, 0, Math.PI); c.lineTo(x - R, yTop); c.ellipse(x, yTop, R, R * tilt, 0, Math.PI, 0, true); c.closePath()
  }
  private drawPlatform(c: CanvasRenderingContext2D, g: Geom) {
    const { hub, tilt } = g, S = this.scale(), x = hub.x, R = this.platR(g), t = this.reduced ? 0 : this.t
    const y0 = hub.y + R * 0.38, y1 = hub.y + R * 0.1, y2 = hub.y // waterline, deck, basin rim
    const R2 = R * 0.8, R3 = R * 0.62, glow = 0.45 + 0.55 * this.hubGlow, lite = this.lite
    c.save()
    // contact shadow and the glow it throws on the water
    c.beginPath(); c.ellipse(x, y0, R * 1.12, R * 1.12 * tilt, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,8,3,0.55)'; c.fill()
    c.save(); c.translate(x, y0 + R * tilt * 0.6); c.scale(1, 0.32)
    const rg = c.createRadialGradient(0, 0, R * 0.3, 0, 0, R * 1.6); rg.addColorStop(0, `rgba(62,214,122,${0.22 * glow})`); rg.addColorStop(1, 'rgba(62,214,122,0)')
    c.fillStyle = rg; c.beginPath(); c.arc(0, 0, R * 1.6, 0, Math.PI * 2); c.fill(); c.restore()
    // lower tier: heavy metal wall rising out of the water, with a glowing light strip
    this.wall(c, x, y1, y0, R, tilt); c.fillStyle = this.metal(c, x, R); c.fill()
    const sy = (y0 + y1) / 2
    c.beginPath(); c.ellipse(x, sy, R * 1.002, R * tilt, 0, Math.PI * 0.04, Math.PI * 0.96)
    c.strokeStyle = `rgba(120,250,165,${0.55 + 0.4 * glow})`; c.lineWidth = Math.max(1.5, 2.4 * S)
    if (!lite) { c.shadowColor = 'rgba(62,214,122,0.9)'; c.shadowBlur = 12 * S } c.stroke(); c.shadowBlur = 0
    // segment lights travelling round the strip
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (0.1 + (0.8 * i) / 10), k = 0.5 + 0.5 * Math.sin(t * 1.6 - i * 0.8)
      c.fillStyle = `rgba(215,255,228,${0.35 + 0.6 * k * glow})`; c.beginPath(); c.ellipse(x + Math.cos(a) * R, sy + Math.sin(a) * R * tilt, 3 * S + 1, 1.3 * S + 0.6, 0, 0, Math.PI * 2); c.fill()
    }
    // deck (top of the lower tier): brushed metal ring with bolts
    c.beginPath(); c.ellipse(x, y1, R, R * tilt, 0, 0, Math.PI * 2)
    const dg = c.createLinearGradient(0, y1 - R * tilt, 0, y1 + R * tilt); dg.addColorStop(0, '#4C6156'); dg.addColorStop(0.5, '#25342B'); dg.addColorStop(1, '#3A4C41')
    c.fillStyle = dg; c.fill(); c.strokeStyle = 'rgba(190,230,205,0.35)'; c.lineWidth = 1; c.stroke()
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, rr = (R + R2) / 2; c.fillStyle = 'rgba(200,230,210,0.45)'; c.fillRect(x + Math.cos(a) * rr - 1, y1 + Math.sin(a) * rr * tilt - 0.5, 2, 1.2) }
    // upper tier: a raised rim around the basin
    this.wall(c, x, y2, y1, R2, tilt); c.fillStyle = this.metal(c, x, R2, 0.85); c.fill()
    c.beginPath(); c.ellipse(x, y2, R2, R2 * tilt, 0, 0, Math.PI * 2)
    const ug = c.createLinearGradient(0, y2 - R2 * tilt, 0, y2 + R2 * tilt); ug.addColorStop(0, '#5D7468'); ug.addColorStop(0.5, '#2A3A31'); ug.addColorStop(1, '#475B50')
    c.fillStyle = ug; c.fill()
    // inner glowing water basin
    c.beginPath(); c.ellipse(x, y2 + 1, R3, R3 * tilt, 0, 0, Math.PI * 2)
    const wg = c.createRadialGradient(x - R3 * 0.15, y2 - R3 * tilt * 0.2, 1, x, y2, R3)
    wg.addColorStop(0, `rgba(200,255,220,${0.55 + 0.35 * this.hubGlow})`); wg.addColorStop(0.35, 'rgba(70,225,130,0.85)'); wg.addColorStop(0.8, 'rgba(18,130,62,0.95)'); wg.addColorStop(1, 'rgba(6,60,28,1)')
    c.fillStyle = wg; c.fill()
    if (!lite) { c.shadowColor = `rgba(62,214,122,${glow})`; c.shadowBlur = 16 * S }
    c.strokeStyle = `rgba(150,255,190,${0.6 + 0.35 * glow})`; c.lineWidth = Math.max(1.2, 1.8 * S); c.stroke(); c.shadowBlur = 0
    // basin ripples and a specular arc
    if (!this.reduced) for (let k = 0; k < 2; k++) { const u = ((this.t * 0.3) + k / 2) % 1, rr = R3 * 0.9 * u + 2; c.beginPath(); c.ellipse(x, y2 + 1, rr, rr * tilt, 0, 0, Math.PI * 2); c.strokeStyle = `rgba(225,255,235,${0.3 * (1 - u)})`; c.lineWidth = 1; c.stroke() }
    c.beginPath(); c.ellipse(x, y2 + 1, R3 * 0.86, R3 * 0.86 * tilt, 0, Math.PI * 1.08, Math.PI * 1.45); c.strokeStyle = 'rgba(240,255,245,0.55)'; c.lineWidth = 1.5; c.stroke()
    // highlight on the outer rim lip
    c.beginPath(); c.ellipse(x, y1, R, R * tilt, 0, Math.PI * 1.05, Math.PI * 1.6); c.strokeStyle = 'rgba(225,245,232,0.5)'; c.lineWidth = 1.2; c.stroke()
    // water lapping around the base (front half drawn over the wall foot)
    const ph = t * 0.8
    if (lite) { c.beginPath(); c.ellipse(x, y0 + 1, R * 1.04, R * 1.04 * tilt, 0, 0, Math.PI); c.strokeStyle = 'rgba(180,255,210,0.4)'; c.lineWidth = 1.4; c.stroke() }
    else this.irregular(c, x, y0 + 1, R * 1.04, tilt, [ph, ph * 0.7 + 1, ph * 1.3 + 2], 0.012, '180,255,210', 0.55, 1.6)
    if (!lite) this.irregular(c, x, y0 + 3, R * (1.14 + 0.03 * Math.sin(t * 0.9)), tilt, [ph * 0.6 + 3, ph + 1, 2 - ph], 0.02, '160,250,195', 0.28, 1.2)
    c.restore()
  }
  /** After the crown: a clear column rises from the centre and throws off a droplet, then sinks back (splash reference). */
  private drawJet(c: CanvasRenderingContext2D, g: Geom) {
    const j = this.jet!, age = this.t - j.t0 - 0.22, S = this.scale()
    if (age > 1.1) { this.jet = null; return }
    if (age <= 0) return
    const u = age / 1.1, h = g.hub.r * 1.5 * Math.sin(Math.PI * Math.min(1, u)), w0 = g.hub.r * 0.2, x = g.hub.x, y = g.hub.y
    if (!j.shed && u > 0.42) { j.shed = true; this.drops.push({ kind: 'bead', x, y: y - h - 4 * S, vx: (Math.random() - 0.5) * 30 * S, vy: -260 * S, r: 3.2 * S + 1, age: 0, land: y, trail: [] }) }
    c.save()
    c.beginPath()
    c.moveTo(x - w0, y)
    c.bezierCurveTo(x - w0 * 0.35, y - h * 0.25, x - w0 * 0.22, y - h * 0.8, x - w0 * 0.2, y - h)
    c.arc(x, y - h, w0 * 0.2, Math.PI, 0)
    c.bezierCurveTo(x + w0 * 0.22, y - h * 0.8, x + w0 * 0.35, y - h * 0.25, x + w0, y)
    c.closePath()
    const jg = c.createLinearGradient(x - w0, 0, x + w0, 0)
    jg.addColorStop(0, 'rgba(10,70,32,0.75)'); jg.addColorStop(0.4, 'rgba(170,250,200,0.75)'); jg.addColorStop(0.6, 'rgba(62,214,122,0.55)'); jg.addColorStop(1, 'rgba(6,50,22,0.8)')
    c.globalAlpha = Math.min(1, (1 - u) * 3); c.fillStyle = jg; c.shadowColor = 'rgba(62,214,122,0.6)'; c.shadowBlur = this.lite ? 0 : (10 * S); c.fill()
    c.restore()
  }
  /**
   * A roughly circular ring  /**
   * A roughly circular ring on the tilted surface: a slightly uneven radius, and peaks and troughs along it (crest
   * brightness and thickness rise and fall around the ring), so it reads as a real ripple, not a perfect circle.
   */
  private irregular(c: CanvasRenderingContext2D, x: number, y: number, R: number, tilt: number, ph: number[], wob: number, rgb: string, alpha: number, lw: number) {
    const N = this.lite ? 24 : 40
    const pt = (i: number) => { const a = (i / N) * Math.PI * 2; const rr = R * (1 + wob * (Math.sin(3 * a + ph[0]) + 0.5 * Math.sin(5 * a + ph[1]))); return [x + rr * Math.cos(a), y + rr * Math.sin(a) * tilt, a] }
    let prev = pt(0)
    for (let i = 1; i <= N; i++) {
      const q = pt(i), a = (prev[2] + q[2]) / 2
      const peak = 0.5 + 0.5 * Math.sin(4 * a + ph[2]) * Math.sin(2 * a + ph[0] * 0.7) // 0 trough … 1 peak
      c.beginPath(); c.moveTo(prev[0], prev[1]); c.lineTo(q[0], q[1])
      c.strokeStyle = `rgba(${rgb},${alpha * (0.25 + 0.75 * peak)})`; c.lineWidth = lw * (0.6 + 0.9 * peak); c.stroke()
      prev = q
    }
  }
  private drawRipple(c: CanvasRenderingContext2D, g: Geom, r: Rip) {
    for (let e = 0; e < r.echo; e++) {
      const age = this.t - r.t0 - e * (r.small ? 0.18 : 0.35)
      if (age <= 0) continue
      const p = age / r.life, R = r.v * age + (r.small ? 2 : g.hub.r * 0.35)
      const a = r.a * (1 - p) * (1 - e * 0.28)
      if (a <= 0.01) continue
      const wob = r.small ? 0.03 : 0.025
      if (!this.lite) this.irregular(c, r.x, r.y + 1.5, R * 0.965, g.tilt, r.ph, wob, '2,14,7', a * 0.6, 2.2) // the trough behind the crest
      this.irregular(c, r.x, r.y, R, g.tilt, r.ph, wob, '190,250,215', a, 1.6) // crest
    }
  }
  private drawRing(c: CanvasRenderingContext2D, g: Geom, r: Ring) {
    if (r.age < 0) return
    const p = r.age / r.life, R = lerp(r.r0, r.max, 1 - Math.pow(1 - p, 3))
    this.irregular(c, r.x, r.y, R, g.tilt, [r.x % 6, r.y % 6, 1], 0.03, '190,250,215', r.a * (1 - p), 1.2)
  }
  private drawCrown(c: CanvasRenderingContext2D, g: Geom) {
    const cr = this.crown!, hub = g.hub, S = this.scale()
    const p = cr.age / cr.life, rise = Math.sin(Math.PI * Math.min(1, p)), rad = hub.r * lerp(0.25, 0.75, Math.sqrt(p))
    const H = hub.r * 0.75 * rise
    const N = 14
    const tip = (i: number) => { const a = (i / N) * Math.PI * 2; const b = this.plane(Math.cos(a) * rad, Math.sin(a) * rad); return { b, top: { x: b.x, y: b.y - H * (0.75 + 0.25 * Math.sin(i * 2.3)) }, front: Math.sin(a) } }
    c.save()
    // back half first, then front half, so the rim reads as a raised 3D wall
    for (const front of [false, true]) {
      c.beginPath()
      let first = true
      for (let i = 0; i <= N; i++) {
        const q = tip(i)
        if ((q.front > 0) !== front) { first = true; continue }
        if (first) { c.moveTo(q.b.x, q.b.y); first = false }
        c.lineTo(q.top.x, q.top.y)
      }
      for (let i = N; i >= 0; i--) { const q = tip(i); if ((q.front > 0) === front) c.lineTo(q.b.x, q.b.y) }
      const wg = c.createLinearGradient(0, hub.y - H, 0, hub.y + rad * g.tilt)
      wg.addColorStop(0, `rgba(190,255,215,${0.55 * (1 - p)})`); wg.addColorStop(0.5, `rgba(45,190,99,${0.35 * (1 - p)})`); wg.addColorStop(1, `rgba(6,40,18,${0.2 * (1 - p)})`)
      c.fillStyle = wg; c.fill()
      c.strokeStyle = `rgba(220,255,235,${0.5 * (1 - p)})`; c.lineWidth = 1; c.stroke()
    }
    // beads on the spikes
    if (p < 0.55) for (let i = 0; i < N; i += 2) { const q = tip(i); c.beginPath(); c.arc(q.top.x, q.top.y - 2 * S, (2 + 1.5 * rise) * S, 0, Math.PI * 2); this.liquidFill(c, q.top.x, q.top.y - 2 * S, (2 + 1.5 * rise) * S, 0.6) }
    c.restore()
  }

  private bez(a: Pt, b: Pt, bow: number) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1
    return { x: mx - (dy / L) * bow, y: my + (dx / L) * bow }
  }
  /** Where each moored node floats this frame: an independent bob and sway, plus swells and droplet dips. */
  private float(g: Geom) {
    const S = this.scale(), t = this.t, hub = g.hub
    this.posCache = g.nodes.map((n, i) => {
      const ph = i * 2.399, w = 0.85 + ((i * 0.618) % 1) * 0.45
      let disp = this.reduced ? 0 : 2.2 * S * n.s * (Math.sin(t * w + ph) + 0.35 * Math.sin(t * w * 2.3 + ph * 1.7))
      let sx = this.reduced ? 0 : 1.8 * S * n.s * Math.sin(t * 0.55 + ph * 1.3)
      const d = Math.hypot(n.x - hub.x, (n.y - hub.y) / g.tilt)
      for (const wv of this.waves) { const tau = t - wv.t0 - d / wv.v; if (tau > 0) { const e = Math.exp(-tau * 1.3); disp += wv.amp * n.s * e * Math.sin(tau * 6.5); sx += wv.amp * 0.3 * e * Math.sin(tau * 4) } }
      const dip = this.dips.get(i)
      if (dip != null) { const tau = t - dip; if (tau > 4) this.dips.delete(i); else disp += 6 * S * n.s * Math.exp(-tau * 2) * Math.cos(tau * 8) }
      return { x: n.x + sx, y: n.y + disp, wx: n.x + sx * 0.6, wy: n.y, disp }
    })
  }
  private line(n: NodeG, i: number, hub: Pt) {
    // a slack mooring line: it sags and swings gently, following the node
    const p = this.posCache[i], S = this.scale(), t = this.t, ph = i * 2.399
    const g = this.g!, Rp = this.platR(g) * 1.01, ang = Math.atan2((p.wy - hub.y) / g.tilt, p.wx - hub.x)
    const b = { x: hub.x + Math.cos(ang) * Rp, y: hub.y + Math.sin(ang) * Rp * g.tilt + Rp * 0.19 } // tied to the platform's lower wall
    const a = { x: p.wx, y: p.y - padR(g, n.s) * 0.2 } // tied to the pad, so it moves with the bob
    const ctl = this.bez(a, b, (12 + (this.reduced ? 0 : 6 * Math.sin(t * 0.5 + ph))) * S * n.s)
    return { a, ctl: { x: ctl.x, y: ctl.y + 6 * S }, b }
  }
  private rope(c: CanvasRenderingContext2D, n: NodeG, i: number, hub: Pt, S: number) {
    const L = this.line(n, i, hub)
    c.beginPath(); c.moveTo(L.a.x, L.a.y); c.quadraticCurveTo(L.ctl.x, L.ctl.y, L.b.x, L.b.y)
    c.strokeStyle = 'rgba(28,34,16,0.9)'; c.lineWidth = (1.8 + 1.4 * n.s) * S + 0.6; c.stroke()
    if (!this.lite) { c.setLineDash([2.5 * S + 1, 2.5 * S + 1]); c.strokeStyle = n.lit ? 'rgba(200,210,130,0.6)' : 'rgba(150,150,100,0.32)'; c.lineWidth = (0.9 + 0.7 * n.s) * S; c.stroke(); c.setLineDash([]) }
    // fixed beads of light along the rope, twinkling in turn
    for (let k = 1; k <= 4; k++) {
      const u = k / 5, x = (1 - u) * (1 - u) * L.a.x + 2 * (1 - u) * u * L.ctl.x + u * u * L.b.x, y = (1 - u) * (1 - u) * L.a.y + 2 * (1 - u) * u * L.ctl.y + u * u * L.b.y
      const tw = this.reduced ? 0.7 : 0.5 + 0.5 * Math.sin(this.t * 2.2 - k * 1.1 + i)
      c.beginPath(); c.arc(x, y, (n.lit ? 1.9 : 1.3) * S + 0.4, 0, Math.PI * 2); c.fillStyle = `rgba(150,255,190,${(n.lit ? 0.5 : 0.18) + (n.lit ? 0.45 : 0.15) * tw})`; c.fill()
    }
  }
  private drawCouncil(c: CanvasRenderingContext2D, g: Geom, dt: number) {
    const hub = g.hub, S = this.scale(), t = this.t
    this.float(g)
    // mooring lines to the back of the platform go behind it, lines to the front go over its wall
    g.nodes.forEach((n, i) => { if (n.y < hub.y) this.rope(c, n, i, hub, S) })
    this.drawPlatform(c, g)
    g.nodes.forEach((n, i) => { if (n.y >= hub.y) this.rope(c, n, i, hub, S) })
    if (!this.reduced) for (const d of this.dots) {
      const n = g.nodes[d.n]; if (!n) continue
      d.u = (d.u + dt * (n.lit ? d.s * 1.6 : d.s * 0.45)) % 1
      if (this.lite && !n.lit) continue
      const k = d.u, L = this.line(n, d.n, hub)
      const x = (1 - k) * (1 - k) * L.a.x + 2 * (1 - k) * k * L.ctl.x + k * k * L.b.x, y = (1 - k) * (1 - k) * L.a.y + 2 * (1 - k) * k * L.ctl.y + k * k * L.b.y
      const edge = Math.min(1, k * 8, (1 - k) * 6)
      c.beginPath(); c.arc(x, y, (n.lit ? 2.2 : 1.4) * lerp(n.s, 1, k), 0, Math.PI * 2); c.fillStyle = `rgba(110,245,160,${(n.lit ? 0.8 : 0.25) * edge})`; c.fill()
    }
    // floating pads (back to front): heavy metal pucks riding the swell, glowing green on top when lit
    const order = g.nodes.map((_, i) => i).sort((a, b) => g.nodes[a].y - g.nodes[b].y)
    for (const i of order) {
      const n = g.nodes[i], p = this.posCache[i], r = padR(g, n.s), hp = r * 0.42, tl = g.tilt
      const f = this.flash.has(i) ? Math.max(0, 1 - (this.t - this.flash.get(i)!) / 1.2) : 0
      if (f <= 0) this.flash.delete(i)
      const lit = n.lit || f > 0, top = p.y - hp, wl = p.y + hp * 0.25
      // surface ripples spreading from the pad, and its reflection on the water
      const nr = this.reduced ? 2 : this.lite ? (n.lit ? 1 : 0) : 2
      for (let k = 0; k < nr; k++) {
        const u = this.reduced ? 0.3 + 0.35 * k : ((t * 0.32 + i * 0.37 + k / nr) % 1), rr = r * (1.25 + 1.5 * u)
        c.beginPath(); c.ellipse(p.wx, wl, rr, rr * tl, 0, 0, Math.PI * 2); c.strokeStyle = `rgba(170,250,205,${(lit ? 0.42 : 0.2) * (1 - u)})`; c.lineWidth = 1; c.stroke()
      }
      c.beginPath(); c.ellipse(p.wx, wl, r * 1.1, r * 1.1 * tl, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,8,3,0.5)'; c.fill()
      if (lit) { const sg = c.createLinearGradient(0, wl, 0, wl + r * 1.3); sg.addColorStop(0, `rgba(80,230,140,${0.35 + 0.3 * f})`); sg.addColorStop(1, 'rgba(80,230,140,0)'); c.fillStyle = sg; c.fillRect(p.wx - r * 0.45, wl, r * 0.9, r * 1.3) }
      // metal body with a light strip
      c.save()
      this.wall(c, p.x, top, p.y, r, tl); c.fillStyle = this.lite ? '#26352C' : this.metal(c, p.x, r); c.fill()
      c.beginPath(); c.ellipse(p.x, p.y - hp * 0.45, r * 1.002, r * tl, 0, Math.PI * 0.06, Math.PI * 0.94)
      c.strokeStyle = lit ? `rgba(130,255,175,${0.75 + 0.25 * f})` : 'rgba(70,150,100,0.45)'; c.lineWidth = Math.max(1, 1.5 * S * n.s)
      if (lit && !this.lite) { c.shadowColor = 'rgba(62,214,122,0.9)'; c.shadowBlur = 8 * S } c.stroke(); c.shadowBlur = 0
      // rim (brushed metal) and the glowing top
      c.beginPath(); c.ellipse(p.x, top, r, r * tl, 0, 0, Math.PI * 2)
      if (this.lite) c.fillStyle = '#3A4C42'
      else { const rg = c.createLinearGradient(0, top - r * tl, 0, top + r * tl); rg.addColorStop(0, '#5A7064'); rg.addColorStop(0.55, '#24332A'); rg.addColorStop(1, '#40544A'); c.fillStyle = rg }
      c.fill()
      c.beginPath(); c.ellipse(p.x, top + 0.5, r * 0.74, r * 0.74 * tl, 0, 0, Math.PI * 2)
      if (lit) {
        const tg = c.createRadialGradient(p.x - r * 0.15, top - r * tl * 0.2, 1, p.x, top, r * 0.74)
        tg.addColorStop(0, `rgba(215,255,228,${0.85 + 0.15 * f})`); tg.addColorStop(0.45, 'rgba(80,235,140,0.95)'); tg.addColorStop(1, 'rgba(20,140,66,1)')
        c.fillStyle = tg; if (!this.lite) { c.shadowColor = `rgba(62,214,122,${0.8 + 0.2 * f})`; c.shadowBlur = (12 + 16 * f) * S } c.fill(); c.shadowBlur = 0
      } else {
        const tg = c.createRadialGradient(p.x - r * 0.15, top - r * tl * 0.2, 1, p.x, top, r * 0.74)
        tg.addColorStop(0, '#1C3A27'); tg.addColorStop(1, '#0A1810'); c.fillStyle = tg; c.fill()
        c.strokeStyle = 'rgba(90,190,125,0.4)'; c.lineWidth = 1; c.stroke()
      }
      c.beginPath(); c.ellipse(p.x, top, r, r * tl, 0, Math.PI * 1.08, Math.PI * 1.55); c.strokeStyle = 'rgba(230,250,238,0.45)'; c.lineWidth = 1; c.stroke()
      c.restore()
      if (n.usage > 0) { c.beginPath(); c.ellipse(p.x, top + 0.5, r * 0.56, r * 0.56 * tl, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * n.usage); c.strokeStyle = lit ? 'rgba(4,30,14,0.7)' : 'rgba(237,245,239,0.55)'; c.lineWidth = 1.3; c.stroke() }
    }
  }

}
