/**
 * Live Floor canvas engine (v4, 2.5D). The hub-and-spoke "council" lies flat on a tilted pool; strategy nodes stand
 * on it with depth scaling. The clock drop forms out of the header: a thin film along its bottom edge grows beads
 * that draw together into one bulge, stretch into a teardrop and fall into the pool. Every landing sends ripple rings
 * and a few directional wave fronts across the surface; when there are new Potential buys a glassy crown rises and
 * satellite droplets arc across the surface to the strategies that produced them. Canvas 2D, ~30 fps when calm,
 * pauses when hidden (caller), and a still picture under reduced motion.
 */
export interface Pt { x: number; y: number }
export interface NodeG extends Pt { lit: number; usage: number; s: number } // s = depth scale (front > back)
export interface Geom { w: number; h: number; anchor: Pt; filmW: number; rMax: number; hub: Pt & { r: number }; poolR: number; tilt: number; nodes: NodeG[] }
interface Drop { kind: 'main' | 'mist' | 'bead' | 'sat'; x: number; y: number; vx: number; vy: number; r: number; age: number; from?: Pt; to?: Pt & { key: string; s: number }; T?: number; lift?: number; land?: number; onHit?: (k: string) => void; trail: Pt[] }
interface Ring { x: number; y: number; r0: number; max: number; age: number; life: number; a: number; a0?: number; span?: number }

const G_ACC = 3200
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }

export class LiveEngine {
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
  private hubGlow = 0
  private pending: (Pt & { key: string })[] = []
  private onHit: (k: string) => void = () => {}
  private onImpact: () => void = () => {}
  private quiet = false
  private dots: { n: number; u: number; s: number }[] = []
  private flash = new Map<number, number>()
  private frameSkip = 0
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
    const active = this.phase !== 'form' || this.drops.length > 0 || this.rings.length > 0 || this.fronts.length > 0 || !!this.crown
    if (!active && (this.frameSkip++ & 1)) return // calm: ~30 fps
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.draw(dt)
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
    for (const f of this.fronts) this.drawFront(c, g, f)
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
        this.phase = 'fall'; this.vol = 0.03; this.recoil = 0; this.recoilV = -3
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
          if (i >= 0) this.flash.set(i, this.t)
          this.rings.push({ x: d.to.x, y: d.to.y, r0: 3, max: 26 * S * d.to.s, age: 0, life: 0.8, a: 0.6 })
          d.onHit?.(d.to.key)
        }
        continue
      }
      d.vy += grav * dt * (d.kind === 'mist' ? 0.9 : 1)
      d.x += d.vx * dt; d.y += d.vy * dt
      if ((d.kind === 'main' || d.kind === 'mist') && d.y >= g.hub.y) { d.age = -1; if (d.kind === 'main') this.splash(); else this.rings.push({ x: g.hub.x, y: g.hub.y, r0: 3, max: g.hub.r * 0.8, age: 0, life: 0.7, a: 0.25 }) }
      if (d.kind === 'bead' && d.land != null && d.vy > 0 && d.y >= d.land) { d.age = -1; this.rings.push({ x: d.x, y: d.land, r0: 1, max: 9 * S, age: 0, life: 0.5, a: 0.35 }) }
      if (d.y > g.h + 40) d.age = -1
    }
    this.drops = this.drops.filter((d) => d.age >= 0)
    if (this.phase === 'fall' && !this.drops.some((d) => d.kind === 'main')) this.phase = 'form'
    for (const r of this.rings) r.age += dt
    for (const f of this.fronts) f.age += dt
    this.rings = this.rings.filter((r) => r.age < r.life)
    this.fronts = this.fronts.filter((f) => f.age < f.life)
    if (this.crown) { this.crown.age += dt; if (this.crown.age > this.crown.life) this.crown = null }
  }

  private splash() {
    const g = this.g!, S = this.scale(), hub = g.hub
    this.hubGlow = this.quiet ? 0.35 : 1
    // every landing: ripple rings and a few directional wave fronts across the tilted surface
    const n = this.quiet ? 2 : 3
    for (let i = 0; i < n; i++) this.rings.push({ x: hub.x, y: hub.y, r0: hub.r * 0.3, max: g.poolR * (0.55 + i * 0.22), age: -i * 0.22, life: 2.2 + i * 0.3, a: (this.quiet ? 0.28 : 0.45) - i * 0.08 })
    const k = this.quiet ? 4 : 6
    for (let i = 0; i < k; i++) this.fronts.push({ x: hub.x, y: hub.y, r0: hub.r * 0.5, max: g.poolR * (0.9 + Math.random() * 0.3), age: -Math.random() * 0.3, life: 2.4 + Math.random() * 0.8, a: this.quiet ? 0.3 : 0.5, a0: Math.random() * Math.PI * 2, span: 0.35 + Math.random() * 0.4 })
    if (this.quiet) { this.pending = []; this.onImpact(); return }
    // the crown: a raised rim with beads on its spikes; the beads get thrown up and fall back
    this.crown = { age: 0, life: 1.1 }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, p = this.plane(Math.cos(a) * hub.r * 0.55, Math.sin(a) * hub.r * 0.55)
      const sp = (160 + Math.random() * 140) * S
      this.drops.push({ kind: 'bead', x: p.x, y: p.y - hub.r * 0.45, vx: Math.cos(a) * sp * 0.5, vy: -(260 + Math.random() * 200) * S, r: 1.6 + Math.random() * 1.8, age: 0, land: p.y + Math.sin(a) * hub.r * 0.4 * g.tilt, trail: [] })
    }
    // satellites: arcs across the surface to each strategy node that produced a new buy
    this.pending.slice(0, 14).forEach((T, i) => {
      const node = g.nodes.find((nn) => Math.abs(nn.x - T.x) < 1 && Math.abs(nn.y - T.y) < 1)
      const from = { x: hub.x, y: hub.y - hub.r * 0.3 }
      const dist = Math.hypot(T.x - from.x, T.y - from.y)
      this.drops.push({ kind: 'sat', x: from.x, y: from.y, vx: 0, vy: 0, r: 3, age: -i * 0.06, from, to: { ...T, s: node?.s ?? 1 }, T: 0.85 + dist / (1900 * S), lift: (110 + dist * 0.28) * S, onHit: this.onHit, trail: [] })
    })
    this.pending = []
    this.onImpact()
  }

  /* ---------- the drop condensing on the header ---------- */
  /**
   * Condensation: tiny beads cling to the header's bottom edge; neighbours touch and merge, the merged beads merge
   * again, and they group into one droplet that grows, stretches into a teardrop and falls. No film line.
   * Stage s (continuous 0..3) follows the fill; between stages each bead glides to its group's volume-weighted centre
   * and takes the group's merged radius, so overlapping beads read as one bigger bead.
   */
  private beadBase: { o: number; r: number }[] = [-1, -0.8, -0.58, -0.36, -0.12, 0.1, 0.34, 0.57, 0.79, 1].map((o, i) => ({ o: o + Math.sin(i * 12.9898) * 0.05, r: 0.55 + ((Math.sin(i * 78.233) + 1) / 2) * 0.65 }))
  private static BEAD_GROUPS = [
    [[0], [1], [2], [3], [4], [5], [6], [7], [8], [9]],
    [[0, 1], [2, 3], [4, 5], [6], [7, 8, 9]],
    [[0, 1, 2, 3], [4, 5, 6, 7, 8, 9]],
    [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]],
  ]
  private beadsAt(st: number, ax: number, half: number, S: number) {
    const G = LiveEngine.BEAD_GROUPS[st], B = this.beadBase
    return B.map((b, i) => {
      const g = G.find((gg) => gg.includes(i))!
      const vol = g.reduce((a, j) => a + B[j].r ** 3, 0)
      const o = st === 3 ? 0 : g.reduce((a, j) => a + B[j].o * B[j].r ** 3, 0) / vol
      return { x: ax + o * half * 0.85, r: Math.cbrt(vol) * 2.2 * S }
    })
  }
  private drawFilm(c: CanvasRenderingContext2D, g: Geom) {
    const S = this.scale(), ax = g.anchor.x, ay = g.anchor.y, half = g.filmW / 2, t = this.t
    const v = this.phase === 'pinch' ? 1 : this.vol
    const MERGED = 0.62 // fill at which the beads have grouped into one droplet
    const sv = Math.min(3, (Math.max(0, v - 0.04) / (MERGED - 0.04)) * 3)
    const swell = 0.7 + 0.5 * Math.min(1, v / MERGED)
    c.save()
    c.beginPath(); c.rect(0, ay, g.w, g.h - ay); c.clip() // beads cling to the edge: nothing above it
    if (sv < 3 && this.phase === 'form') {
      const s0 = Math.floor(sv), f = smooth(0.55, 1, sv - s0) // beads hold still, then slide together at the end of a stage
      const A = this.beadsAt(s0, ax, half, S), Bn = this.beadsAt(Math.min(3, s0 + 1), ax, half, S)
      A.forEach((a, i) => {
        const b = Bn[i], x = lerp(a.x, b.x, f), r = lerp(a.r, b.r, f) * swell
        const y = ay + r * 0.45
        c.save(); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2)
        this.liquidFill(c, x, y, r, 0.45); c.restore()
      })
      c.restore()
      return
    }
    // one droplet: grows to full size and stretches into a teardrop (x = sin a · |sin(a/2)|^m, y = (1 − cos a)/2 · L)
    const k = clamp01((v - MERGED) / (1 - MERGED))
    const pinch = this.phase === 'pinch' ? Math.min(1, this.pinchT / 0.07) : 0
    const R0 = this.beadsAt(3, ax, half, S)[0].r * swell
    const R = lerp(R0, g.rMax, Math.cbrt(Math.max(k, pinch)))
    const wob = this.reduced ? 0 : (0.01 + (this.ripe ? 0.025 : 0)) * Math.sin(t * 6.5)
    const L = R * lerp(1.45, 2.5, Math.max(k, pinch)) * (1 + 0.15 * pinch) * (1 - wob) * (1 - 0.15 * this.recoil)
    const Wd = R * (1 + wob * 0.8) * (1 - 0.1 * pinch)
    const m = lerp(0.15, 1.7, Math.max(k, pinch)) + 0.5 * pinch
    c.beginPath()
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2
      const x = ax + Wd * Math.sin(a) * Math.pow(Math.abs(Math.sin(a / 2)), m)
      const y = ay + ((1 - Math.cos(a)) / 2) * L
      i ? c.lineTo(x, y) : c.moveTo(x, y)
    }
    c.closePath()
    this.liquidFill(c, ax, ay + L * 0.66, R, 0.45 + 0.55 * k)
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

  /* ---------- the tilted pool ---------- */
  private drawPool(c: CanvasRenderingContext2D, g: Geom) {
    const { hub, poolR, tilt } = g, S = this.scale()
    c.save()
    const pg = c.createRadialGradient(hub.x, hub.y - poolR * tilt * 0.4, poolR * 0.1, hub.x, hub.y, poolR * 1.05)
    pg.addColorStop(0, 'rgba(22,138,60,0.10)'); pg.addColorStop(0.65, 'rgba(12,40,22,0.18)'); pg.addColorStop(1, 'rgba(7,17,10,0)')
    c.beginPath(); c.ellipse(hub.x, hub.y, poolR * 1.05, poolR * 1.05 * tilt, 0, 0, Math.PI * 2); c.fillStyle = pg; c.fill()
    // faint depth rings on the surface (thinner and dimmer toward the back)
    for (let k = 1; k <= 4; k++) {
      const r = (poolR * k) / 4
      c.beginPath(); c.ellipse(hub.x, hub.y, r, r * tilt, 0, 0, Math.PI * 2)
      c.strokeStyle = `rgba(62,214,122,${0.05 + 0.015 * (4 - k)})`; c.lineWidth = 1; c.stroke()
    }
    // hub: a glassy pool with a glowing rim that flares on impact
    const glow = 0.12 + 0.5 * this.hubGlow
    c.beginPath(); c.ellipse(hub.x, hub.y, hub.r, hub.r * tilt, 0, 0, Math.PI * 2)
    c.shadowColor = `rgba(31,166,78,${glow})`; c.shadowBlur = 36 * S
    const hg = c.createRadialGradient(hub.x - hub.r * 0.3, hub.y - hub.r * tilt * 0.4, 1, hub.x, hub.y, hub.r)
    hg.addColorStop(0, `rgba(110,231,160,${0.08 + 0.3 * this.hubGlow})`); hg.addColorStop(0.5, '#0B1A10'); hg.addColorStop(1, '#07110A')
    c.fillStyle = hg; c.fill(); c.shadowBlur = 0
    c.lineWidth = 1.2; c.strokeStyle = `rgba(110,231,160,${0.22 + 0.45 * this.hubGlow})`; c.stroke()
    // a specular streak across the near rim
    c.beginPath(); c.ellipse(hub.x, hub.y, hub.r * 0.92, hub.r * tilt * 0.92, 0, Math.PI * 0.15, Math.PI * 0.55)
    c.strokeStyle = 'rgba(220,255,235,0.18)'; c.lineWidth = 2; c.stroke()
    c.restore()
  }
  private drawRing(c: CanvasRenderingContext2D, g: Geom, r: Ring) {
    if (r.age < 0) return
    const p = r.age / r.life, e = 1 - Math.pow(1 - p, 3), R = lerp(r.r0, r.max, e)
    c.beginPath(); c.ellipse(r.x, r.y, R, R * g.tilt, 0, 0, Math.PI * 2)
    c.strokeStyle = `rgba(110,231,160,${r.a * (1 - p)})`; c.lineWidth = 1.6; c.stroke()
    // a darker trough just inside the crest reads as a wave, not a line
    c.beginPath(); c.ellipse(r.x, r.y + 1.5, R * 0.97, R * 0.97 * g.tilt, 0, 0, Math.PI * 2)
    c.strokeStyle = `rgba(2,12,6,${r.a * 0.6 * (1 - p)})`; c.lineWidth = 2; c.stroke()
  }
  private drawFront(c: CanvasRenderingContext2D, g: Geom, f: Ring) {
    if (f.age < 0) return
    const p = f.age / f.life, R = lerp(f.r0, f.max, 1 - Math.pow(1 - p, 2)), a0 = f.a0 ?? 0, span = f.span ?? 0.5
    const alpha = f.a * Math.sin(Math.PI * Math.min(1, p * 1.2)) * (1 - p)
    c.beginPath(); c.ellipse(f.x, f.y, R, R * g.tilt, 0, a0 - span / 2, a0 + span / 2)
    c.strokeStyle = `rgba(160,245,195,${alpha})`; c.lineWidth = 2.2; c.lineCap = 'round'; c.stroke()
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
  private drawCouncil(c: CanvasRenderingContext2D, g: Geom, dt: number) {
    const hub = g.hub, S = this.scale()
    g.nodes.forEach((n) => {
      const ctl = this.bez(n, hub, 14 * S * n.s)
      c.beginPath(); c.moveTo(n.x, n.y); c.quadraticCurveTo(ctl.x, ctl.y, hub.x, hub.y)
      c.strokeStyle = n.lit ? `rgba(62,214,122,${0.12 + 0.08 * n.s})` : 'rgba(28,51,36,0.85)'; c.lineWidth = 0.8 + 0.5 * n.s; c.stroke()
    })
    if (!this.reduced) for (const d of this.dots) {
      const n = g.nodes[d.n]; if (!n) continue
      d.u = (d.u + dt * (n.lit ? d.s * 1.6 : d.s * 0.45)) % 1
      const k = d.u, ctl = this.bez(n, hub, 14 * S * n.s)
      const x = (1 - k) * (1 - k) * n.x + 2 * (1 - k) * k * ctl.x + k * k * hub.x, y = (1 - k) * (1 - k) * n.y + 2 * (1 - k) * k * ctl.y + k * k * hub.y
      const edge = Math.min(1, k * 8, (1 - k) * 6)
      c.beginPath(); c.arc(x, y, (n.lit ? 2 : 1.3) * lerp(n.s, 1, k), 0, Math.PI * 2); c.fillStyle = `rgba(62,214,122,${(n.lit ? 0.7 : 0.22) * edge})`; c.fill()
    }
    // nodes stand on the plane: a contact shadow on the surface, an orb above it (back to front)
    const order = g.nodes.map((n, i) => i).sort((a, b) => g.nodes[a].y - g.nodes[b].y)
    for (const i of order) {
      const n = g.nodes[i], r = (7 * S + 2) * n.s, lift = r * 1.3
      const f = this.flash.has(i) ? Math.max(0, 1 - (this.t - this.flash.get(i)!) / 1.2) : 0
      if (f <= 0) this.flash.delete(i)
      c.beginPath(); c.ellipse(n.x, n.y, r * 1.3, r * 1.3 * g.tilt, 0, 0, Math.PI * 2); c.fillStyle = n.lit ? 'rgba(31,166,78,0.25)' : 'rgba(0,0,0,0.35)'; c.fill()
      const y = n.y - lift - (f ? 6 * S * Math.sin(Math.PI * f) : 0)
      c.save(); c.beginPath(); c.arc(n.x, y, r * (1 + 0.35 * f), 0, Math.PI * 2)
      if (n.lit || f) { c.shadowColor = `rgba(62,214,122,${0.6 + 0.4 * f})`; c.shadowBlur = 12 + 18 * f; this.liquidFill(c, n.x, y, r * (1 + 0.35 * f), 0.8) }
      else { c.fillStyle = '#0D1A12'; c.fill(); c.strokeStyle = '#2A4632'; c.lineWidth = 1; c.stroke() }
      c.restore()
      if (n.usage > 0) { c.beginPath(); c.ellipse(n.x, n.y, r * 1.9, r * 1.9 * g.tilt, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * n.usage); c.strokeStyle = 'rgba(237,245,239,0.5)'; c.lineWidth = 1.4; c.stroke() }
    }
  }
}
