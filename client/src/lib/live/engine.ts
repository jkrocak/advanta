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
  constructor(private canvas: HTMLCanvasElement, private reduced: boolean) { this.ctx = canvas.getContext('2d')! }

  setGeom(g: Geom) {
    this.g = g
    const px = g.w * g.h
    this.dpr = Math.min(px > 3e6 ? 1.25 : 2, window.devicePixelRatio || 1) // big TVs: fewer pixels, steadier frame rate
    this.canvas.width = Math.round(g.w * this.dpr); this.canvas.height = Math.round(g.h * this.dpr)
    this.canvas.style.width = g.w + 'px'; this.canvas.style.height = g.h + 'px'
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
    const active = this.phase !== 'form' || this.drops.length > 0 || this.rings.length > 0 || this.ripples.length > 0 || !!this.crown
    if (!active && (this.frameSkip++ & 1)) return // calm: ~30 fps
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    const t0 = performance.now()
    this.draw(dt)
    this.cost = this.cost * 0.95 + (performance.now() - t0) * 0.05
    if (!this.lite && this.cost > 9) this.lite = true
    else if (this.lite && this.cost < 3) this.lite = false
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
    this.drawPool(c, g)
    for (const r of this.rings) this.drawRing(c, g, r)
    for (const r of this.ripples) this.drawRipple(c, g, r)
    this.drawCouncil(c, g, dt)
    if (this.crown) this.drawCrown(c, g)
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
    // a small crown with beads on its tips
    this.crown = { age: 0, life: 0.9 }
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
    c.shadowColor = 'rgba(205,255,225,0.55)'; c.shadowBlur = 2.5 * S
    c.fillStyle = wg; c.fill(path, 'nonzero')
    c.shadowColor = 'rgba(31,166,78,0.4)'; c.shadowBlur = 8 * S; c.fill(path, 'nonzero'); c.shadowBlur = 0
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
    c.shadowColor = `rgba(31,166,78,${0.35 * glow})`; c.shadowBlur = R * 0.8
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
    if (d.kind === 'sat') { c.shadowColor = 'rgba(62,214,122,0.8)'; c.shadowBlur = 6 + 6 * (1 - (d.to?.s ?? 1)) } // farther = softer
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
    // the hub: a calm glassy mound of water
    const glow = 0.1 + 0.45 * this.hubGlow
    c.save()
    c.beginPath(); c.ellipse(hub.x, hub.y, hub.r * 0.8, hub.r * 0.8 * tilt, 0, 0, Math.PI * 2)
    c.shadowColor = `rgba(31,166,78,${glow})`; c.shadowBlur = 30 * S
    const hg = c.createRadialGradient(hub.x - hub.r * 0.25, hub.y - hub.r * tilt * 0.35, 1, hub.x, hub.y, hub.r * 0.8)
    hg.addColorStop(0, `rgba(200,255,225,${0.22 + 0.3 * this.hubGlow})`); hg.addColorStop(0.5, 'rgba(62,214,122,0.16)'); hg.addColorStop(1, 'rgba(20,90,45,0.10)')
    c.fillStyle = hg; c.fill(); c.shadowBlur = 0
    c.beginPath(); c.ellipse(hub.x, hub.y, hub.r * 0.72, hub.r * 0.72 * tilt, 0, Math.PI * 1.1, Math.PI * 1.55)
    c.strokeStyle = 'rgba(235,255,242,0.35)'; c.lineWidth = 1.5; c.stroke()
    c.restore()
  }
  /**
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
    const ctl = this.bez({ x: p.wx, y: p.wy }, hub, (12 + (this.reduced ? 0 : 6 * Math.sin(t * 0.5 + ph))) * S * n.s)
    return { a: { x: p.wx, y: p.wy }, ctl: { x: ctl.x, y: ctl.y + 4 * S }, b: hub }
  }
  private drawCouncil(c: CanvasRenderingContext2D, g: Geom, dt: number) {
    const hub = g.hub, S = this.scale()
    this.float(g)
    g.nodes.forEach((n, i) => {
      const L = this.line(n, i, hub)
      c.beginPath(); c.moveTo(L.a.x, L.a.y); c.quadraticCurveTo(L.ctl.x, L.ctl.y, L.b.x, L.b.y)
      c.strokeStyle = n.lit ? `rgba(62,214,122,${0.14 + 0.08 * n.s})` : 'rgba(40,70,50,0.6)'; c.lineWidth = 0.8 + 0.5 * n.s; c.stroke()
    })
    if (!this.reduced) for (const d of this.dots) {
      const n = g.nodes[d.n]; if (!n) continue
      d.u = (d.u + dt * (n.lit ? d.s * 1.6 : d.s * 0.45)) % 1
      if (this.lite && !n.lit) continue
      const k = d.u, L = this.line(n, d.n, hub)
      const x = (1 - k) * (1 - k) * L.a.x + 2 * (1 - k) * k * L.ctl.x + k * k * L.b.x, y = (1 - k) * (1 - k) * L.a.y + 2 * (1 - k) * k * L.ctl.y + k * k * L.b.y
      const edge = Math.min(1, k * 8, (1 - k) * 6)
      c.beginPath(); c.arc(x, y, (n.lit ? 2 : 1.3) * lerp(n.s, 1, k), 0, Math.PI * 2); c.fillStyle = `rgba(62,214,122,${(n.lit ? 0.7 : 0.22) * edge})`; c.fill()
    }
    // floating nodes (back to front): a waterline ring on the surface and a glassy sphere riding the swell
    const order = g.nodes.map((_, i) => i).sort((a, b) => g.nodes[a].y - g.nodes[b].y)
    for (const i of order) {
      const n = g.nodes[i], p = this.posCache[i], r = (7 * S + 2) * n.s
      const f = this.flash.has(i) ? Math.max(0, 1 - (this.t - this.flash.get(i)!) / 1.2) : 0
      if (f <= 0) this.flash.delete(i)
      const sub = Math.max(-0.35, Math.min(0.35, p.disp / (r * 2))) // how deep it sits this moment
      c.beginPath(); c.ellipse(p.wx, p.wy, r * (1.35 + sub * 0.6), r * (1.35 + sub * 0.6) * g.tilt, 0, 0, Math.PI * 2)
      c.fillStyle = n.lit ? 'rgba(62,214,122,0.12)' : 'rgba(150,220,180,0.05)'; c.fill()
      c.strokeStyle = n.lit ? 'rgba(190,250,215,0.35)' : 'rgba(190,250,215,0.12)'; c.lineWidth = 1; c.stroke()
      const y = p.y - r * 0.75
      c.save(); c.beginPath(); c.arc(p.x, y, r * (1 + 0.3 * f), 0, Math.PI * 2)
      if (n.lit || f) { c.shadowColor = `rgba(62,214,122,${0.55 + 0.4 * f})`; c.shadowBlur = 12 + 18 * f; this.liquidFill(c, p.x, y, r * (1 + 0.3 * f), 0.8) }
      else { if (this.lite) c.fillStyle = 'rgba(80,130,100,0.32)'; else { const gg = c.createRadialGradient(p.x - r * 0.3, y - r * 0.35, r * 0.1, p.x, y, r); gg.addColorStop(0, 'rgba(200,240,215,0.28)'); gg.addColorStop(1, 'rgba(30,70,45,0.35)'); c.fillStyle = gg } c.fill(); c.strokeStyle = 'rgba(190,250,215,0.25)'; c.lineWidth = 1; c.stroke() }
      c.restore()
      if (n.usage > 0) { c.beginPath(); c.ellipse(p.wx, p.wy, r * 1.9, r * 1.9 * g.tilt, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * n.usage); c.strokeStyle = 'rgba(237,245,239,0.45)'; c.lineWidth = 1.3; c.stroke() }
    }
  }

}
