/**
 * Live Floor renderer: one canvas, requestAnimationFrame, paused when the tab is hidden.
 * Draws the hanging droplet (surface tension, neck, wobble), its fall (gravity, stretch, a pinch-off satellite),
 * the splash (crown + ripples) and ballistic satellite drops that hit newly added Waiting items, drips into the
 * ticker, and the strategy council (nodes, curved paths, flowing dots). Presentation only.
 */
export interface Pt { x: number; y: number }
export interface NodeG extends Pt { lit: number; usage: number }
export interface Geom { w: number; h: number; anchor: Pt; rMax: number; ledge: number; hub: Pt & { r: number }; nodes: NodeG[]; river: { x0: number; x1: number; y: number } | null }
interface Drop { x: number; y: number; vx: number; vy: number; r: number; age: number; osc: number; trail: Pt[]; target?: Pt & { key: string }; onHit?: (k: string) => void; kind: 'main' | 'sat' | 'crown' | 'drip' | 'mist' | 'river'; land?: number; onLand?: () => void; stage?: 'fall' | 'flow' | 'rise'; to?: Pt }
interface Ring { x: number; y: number; r0: number; age: number; life: number; max: number; a: number }

const G_ACC = 3000 // px/s² at 1080 px height; scaled by layout
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smax = (a: number, b: number, k: number) => Math.log(Math.exp(k * a) + Math.exp(k * b)) / k

export class LiveEngine {
  private ctx: CanvasRenderingContext2D
  private g: Geom | null = null
  private dpr = 1
  private raf = 0
  private last = 0
  private t = 0
  private running = false
  private fill = 0 // target volume 0..1
  private vol = 0.08 // displayed volume
  private ripe = false
  private phase: 'hang' | 'pinch' | 'fall' = 'hang'
  private pinchT = 0
  private recoil = 0 // residual bead spring after detach
  private recoilV = 0
  private drops: Drop[] = []
  private rings: Ring[] = []
  private hubGlow = 0
  private pending: (Pt & { key: string })[] = []
  private onHit: (k: string) => void = () => {}
  private onImpact: () => void = () => {}
  private dots: { n: number; u: number; s: number }[] = []
  private frameSkip = 0
  constructor(private canvas: HTMLCanvasElement, private reduced: boolean) {
    this.ctx = canvas.getContext('2d')!
  }
  setGeom(g: Geom) {
    this.g = g
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.canvas.width = Math.round(g.w * this.dpr)
    this.canvas.height = Math.round(g.h * this.dpr)
    this.canvas.style.width = g.w + 'px'
    this.canvas.style.height = g.h + 'px'
    if (this.dots.length === 0 || this.dots.length !== g.nodes.length * 3) {
      this.dots = []
      g.nodes.forEach((_, n) => { for (let k = 0; k < 3; k++) this.dots.push({ n, u: Math.random(), s: 0.08 + Math.random() * 0.05 }) })
    }
    if (!this.running) this.draw(0)
  }
  setFill(frac: number, ripe: boolean) { this.fill = frac; this.ripe = ripe }
  get busy() { return this.phase !== 'hang' || this.drops.some((d) => d.kind === 'main') }
  /** Detach the droplet; on impact it splashes and sends one satellite to each target. */
  release(targets: (Pt & { key: string })[], onHit: (k: string) => void, onImpact: () => void) {
    this.pending = targets; this.onHit = onHit; this.onImpact = onImpact
    if (this.reduced || !this.g) { targets.forEach((t) => onHit(t.key)); onImpact(); this.vol = 0.08; return }
    if (this.phase === 'hang') { this.phase = 'pinch'; this.pinchT = 0 }
  }
  /** A drop swells under an item and falls into the ticker. */
  drip(from: Pt, toY: number, onLand: () => void) {
    if (this.reduced) { onLand(); return }
    this.drops.push({ kind: 'drip', x: from.x, y: from.y, vx: 0, vy: -40, r: 6, age: 0, osc: 0.25, trail: [], land: toY, onLand })
  }
  /** A confirmed buy: drips from its card into the river, flows left to right, then rises where its trade card appears. */
  riverDrip(from: Pt, to: Pt, onArrive: () => void) {
    if (this.reduced || !this.g?.river) { onArrive(); return }
    this.drops.push({ kind: 'river', stage: 'fall', x: from.x, y: from.y, vx: 0, vy: -30, r: 7, age: 0, osc: 0.25, trail: [], to, onLand: onArrive })
  }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.loop) }
  stop() { this.running = false; cancelAnimationFrame(this.raf) }
  private loop = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.loop)
    const active = this.phase !== 'hang' || this.drops.length > 0 || this.rings.length > 0
    // calm frames use ~30 fps (half the work for an always-on screen); motion uses full rate
    if (!active && (this.frameSkip++ & 1)) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.draw(dt)
  }
  private scale() { return this.g ? this.g.h / 1080 : 1 }

  private draw(dt: number) {
    const g = this.g
    if (!g) return
    const c = this.ctx
    this.t += dt
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    c.clearRect(0, 0, g.w, g.h)
    this.step(dt)
    this.drawRiver(c, g)
    this.drawCouncil(c, g, dt)
    this.drawLedge(c, g)
    this.drawHanging(c, g)
    for (const r of this.rings) this.drawRing(c, r)
    for (const d of this.drops) this.drawDrop(c, d)
  }

  private step(dt: number) {
    const g = this.g!
    const S = this.scale()
    // volume eases toward the clock
    this.vol += ((Math.max(0.06, this.fill)) - this.vol) * Math.min(1, dt * 1.5)
    this.hubGlow *= Math.exp(-dt * 1.6)
    // residual bead spring (after detach the leftover snaps up and rings)
    const k = 260, damp = 9
    this.recoilV += (-k * this.recoil - damp * this.recoilV) * dt
    this.recoil += this.recoilV * dt
    if (this.phase === 'pinch') {
      this.pinchT += dt
      if (this.pinchT > 0.2) {
        const { cy, R } = this.shape(g, 1)
        this.drops.push({ kind: 'main', x: g.anchor.x, y: cy, vx: 0, vy: 30 * S, r: R, age: 0, osc: 0.22, trail: [] })
        // Rayleigh–Plateau satellite: a tiny bead from the broken neck
        this.drops.push({ kind: 'mist', x: g.anchor.x, y: g.anchor.y + R * 0.9, vx: 0, vy: 10 * S, r: Math.max(1.5, R * 0.14), age: 0, osc: 0.3, trail: [] })
        this.phase = 'fall'
        this.vol = 0.05
        this.recoil = 0.0; this.recoilV = -3.2
      }
    }
    const grav = G_ACC * S
    const rv = g.river
    for (const d of this.drops) {
      d.age += dt
      if (d.kind === 'river' && rv && d.to) {
        if (d.stage === 'fall') {
          d.vy += grav * dt; d.y += d.vy * dt
          if (d.y >= rv.y) { d.y = rv.y; d.stage = 'flow'; d.vy = 0; this.rings.push({ x: d.x, y: rv.y, r0: 2, age: 0, life: 0.9, max: 26 * S, a: 0.5 }) }
        } else if (d.stage === 'flow') {
          d.vx = lerp(d.vx, 520 * S, Math.min(1, dt * 2)); d.x += d.vx * dt; d.y = rv.y + this.wave(d.x) - d.r * 0.2
          if (d.x >= d.to.x) { d.x = d.to.x; d.stage = 'rise'; d.vx = 0; d.vy = -40 * S; this.rings.push({ x: d.x, y: rv.y, r0: 2, age: 0, life: 0.9, max: 26 * S, a: 0.5 }) }
        } else {
          d.vy = lerp(d.vy, -620 * S, Math.min(1, dt * 3)); d.y += d.vy * dt
          if (d.y <= d.to.y) { d.age = -1; this.rings.push({ x: d.x, y: d.to.y, r0: 3, age: 0, life: 0.9, max: 30 * S, a: 0.55 }); d.onLand?.() }
        }
        d.trail.push({ x: d.x, y: d.y }); if (d.trail.length > 9) d.trail.shift()
        continue
      }
      d.vy += grav * dt * (d.kind === 'mist' ? 0.9 : 1)
      d.x += d.vx * dt; d.y += d.vy * dt
      if (d.kind === 'sat' || d.kind === 'drip') { d.trail.push({ x: d.x, y: d.y }); if (d.trail.length > 7) d.trail.shift() }
    }
    // collisions
    const hub = g.hub
    for (const d of this.drops) {
      if (d.kind === 'river') continue
      if ((d.kind === 'main' || d.kind === 'mist') && d.y + d.r >= hub.y - hub.r * 0.15) {
        d.age = -1
        if (d.kind === 'main') this.splash()
        else this.rings.push({ x: hub.x, y: hub.y, r0: hub.r * 0.3, age: 0, life: 0.7, max: hub.r * 0.9, a: 0.25 })
      }
      if (d.kind === 'crown' && d.land != null && d.vy > 0 && d.y > d.land + 24) d.age = -1
      if (d.kind === 'sat' && d.target) {
        const T = d.target
        if ((d.vy > 0 && d.y >= T.y - 2) || d.age > 2.5) {
          d.age = -1
          this.rings.push({ x: T.x, y: T.y, r0: 3, age: 0, life: 0.8, max: 26 * S, a: 0.6 })
          for (let i = 0; i < 4; i++) this.drops.push({ kind: 'crown', x: T.x, y: T.y, vx: (Math.random() - 0.5) * 160 * S, vy: -(120 + Math.random() * 120) * S, r: 1.6, age: 0.3, osc: 0, trail: [], land: T.y })
          d.onHit?.(T.key)
        }
      }
      if (d.kind === 'crown' && d.age > 0.95) d.age = -1
      if (d.kind === 'drip' && d.land != null && d.y >= d.land) {
        d.age = -1
        this.rings.push({ x: d.x, y: d.land, r0: 3, age: 0, life: 0.9, max: 34 * S, a: 0.55 })
        d.onLand?.()
      }
      if (d.y > g.h + 40) d.age = -1
    }
    this.drops = this.drops.filter((d) => d.age >= 0)
    if (this.phase === 'fall' && !this.drops.some((d) => d.kind === 'main')) this.phase = 'hang'
    for (const r of this.rings) r.age += dt
    this.rings = this.rings.filter((r) => r.age < r.life)
  }

  private splash() {
    const g = this.g!, S = this.scale(), hub = g.hub
    this.hubGlow = 1
    for (let i = 0; i < 3; i++) this.rings.push({ x: hub.x, y: hub.y, r0: hub.r * (0.5 + i * 0.1), age: -i * 0.18, life: 1.6, max: hub.r * (2.2 + i * 0.5), a: 0.45 - i * 0.1 })
    // crown: droplets thrown up and out, falling back under gravity
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (i / 15 - 0.5) * 2.3
      const sp = (260 + Math.random() * 220) * S
      this.drops.push({ kind: 'crown', x: hub.x + Math.cos(a) * hub.r * 0.25, y: hub.y - hub.r * 0.2, vx: Math.cos(a) * sp * 0.75, vy: Math.sin(a) * sp, r: 1.4 + Math.random() * 2.2, age: 0, osc: 0, trail: [], land: hub.y - hub.r * 0.2 })
    }
    // satellites: ballistic arcs that land on each newly added item
    const grav = G_ACC * S
    this.pending.slice(0, 14).forEach((T, i) => {
      const x0 = hub.x, y0 = hub.y - hub.r * 0.3
      const dist = Math.hypot(T.x - x0, T.y - y0)
      const Tf = 0.75 + Math.min(0.55, dist / (2400 * S)) + i * 0.04
      const vx = (T.x - x0) / Tf
      const vy = (T.y - y0 - 0.5 * grav * Tf * Tf) / Tf
      this.drops.push({ kind: 'sat', x: x0, y: y0, vx, vy, r: 3.2 * S + 1, age: 0, osc: 0, trail: [], target: T, onHit: this.onHit })
    })
    this.pending = []
    this.onImpact()
  }

  /** Hanging profile: bulb radius, center and neck from the volume. */
  private shape(g: Geom, v: number) {
    const R = g.rMax * Math.cbrt(0.06 + 0.94 * v)
    const neckLen = R * (0.12 + 1.05 * Math.pow(v, 3.2)) * (this.ripe ? 1.12 : 1)
    const cy = g.anchor.y + neckLen + R * 0.92
    return { R, cy, neckLen }
  }

  private wave(x: number) { const S = this.scale(); return Math.sin(x * 0.018 - this.t * 2.2) * 2.2 * S + Math.sin(x * 0.007 - this.t * 0.9) * 1.6 * S }
  private drawRiver(c: CanvasRenderingContext2D, g: Geom) {
    const rv = g.river
    if (!rv) return
    const grd = c.createLinearGradient(rv.x0, 0, rv.x1, 0)
    grd.addColorStop(0, 'rgba(31,166,78,0)'); grd.addColorStop(0.08, 'rgba(31,166,78,0.38)'); grd.addColorStop(0.92, 'rgba(31,166,78,0.38)'); grd.addColorStop(1, 'rgba(31,166,78,0)')
    c.beginPath()
    for (let x = rv.x0; x <= rv.x1; x += 8) { const y = rv.y + this.wave(x); x === rv.x0 ? c.moveTo(x, y) : c.lineTo(x, y) }
    c.strokeStyle = grd; c.lineWidth = 2; c.stroke()
    // slow glints drifting left to right (the current)
    if (!this.reduced) for (let k = 0; k < 9; k++) {
      const u = ((this.t * 0.045 + k / 9) % 1)
      const x = lerp(rv.x0, rv.x1, u)
      const a = Math.sin(Math.PI * u) * 0.5
      c.beginPath(); c.ellipse(x, rv.y + this.wave(x), 10, 1.2, 0, 0, Math.PI * 2)
      c.fillStyle = `rgba(110,231,160,${a})`; c.fill()
    }
  }

  private drawLedge(c: CanvasRenderingContext2D, g: Geom) {
    const { x, y } = g.anchor
    const S = this.scale()
    // a thin stem from the top edge ending in a small tip: the drop hangs from a point
    const stem = c.createLinearGradient(0, y - 40 * S, 0, y)
    stem.addColorStop(0, 'rgba(28,51,36,0)'); stem.addColorStop(1, 'rgba(62,214,122,0.55)')
    c.fillStyle = stem
    c.fillRect(x - 1.2, y - 40 * S, 2.4, 40 * S)
    c.beginPath(); c.ellipse(x, y, 5 * S + 1, 2.2 * S + 0.6, 0, 0, Math.PI * 2)
    c.fillStyle = '#1C3324'; c.fill(); c.strokeStyle = 'rgba(62,214,122,0.5)'; c.lineWidth = 1; c.stroke()
  }

  private drawHanging(c: CanvasRenderingContext2D, g: Geom) {
    const v = this.phase === 'pinch' ? 1 : this.vol
    const { R, cy, neckLen } = this.shape(g, v)
    const ax = g.anchor.x, ay = g.anchor.y
    const t = this.t
    const ripeAmp = this.ripe && this.phase === 'hang' ? 0.03 : 0
    const amp = this.reduced ? 0 : 0.012 + 0.045 * Math.pow(v, 4) + ripeAmp
    const sx = 1 + amp * Math.sin(t * 7.3) + 0.25 * this.recoil
    const sy = 1 - amp * Math.sin(t * 7.3) * 0.9 - 0.2 * this.recoil
    const sway = this.reduced ? 0 : (0.6 + 3 * Math.pow(v, 3)) * Math.sin(t * 1.3) + (this.ripe ? 0.8 * Math.sin(t * 11) : 0)
    const pinch = this.phase === 'pinch' ? Math.min(1, this.pinchT / 0.2) : 0
    const w0 = Math.max(4, Math.min(R * 0.42, 9 * this.scale() + 3))
    const waist = R * Math.max(0.04, (0.55 - 0.42 * Math.pow(v, 2)) * (1 - pinch))
    const stretch = 1 + pinch * 0.25
    const bottom = cy + R * sy * stretch
    const N = 42
    const left: Pt[] = [], right: Pt[] = []
    for (let i = 0; i <= N; i++) {
      const y = ay + (bottom - ay) * (i / N)
      const dyn = (y - ay) / Math.max(1, neckLen + R * 0.4)
      const neck = waist + (w0 - waist) * Math.exp(-dyn * 3.2)
      const dc = (y - cy) / (sy * stretch)
      const bulb = dc * dc < R * R ? Math.sqrt(R * R - dc * dc) * sx : 0
      const r = bulb > 0 ? smax(neck, bulb, 0.35) - 0.35 : neck * Math.max(0, 1 - Math.max(0, y - cy) / R)
      const off = sway * ((y - ay) / (bottom - ay))
      left.push({ x: ax - r + off, y }); right.push({ x: ax + r + off, y })
    }
    c.save()
    c.beginPath()
    c.moveTo(left[0].x, left[0].y)
    for (let i = 1; i < left.length; i++) c.lineTo(left[i].x, left[i].y)
    for (let i = right.length - 1; i >= 0; i--) c.lineTo(right[i].x, right[i].y)
    c.closePath()
    this.liquidFill(c, ax + sway, cy, R, 0.35 + 0.65 * v)
    c.restore()
  }

  /** Shaded liquid: deep core, lighter rim, a specular glint and a soft caustic. */
  private liquidFill(c: CanvasRenderingContext2D, x: number, y: number, R: number, glow: number) {
    c.shadowColor = `rgba(31,166,78,${0.35 * glow})`
    c.shadowBlur = R * 0.9
    const grd = c.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R * 1.25)
    grd.addColorStop(0, '#7BEBA9'); grd.addColorStop(0.35, '#23B257'); grd.addColorStop(0.8, '#0E6E31'); grd.addColorStop(1, '#0A4F24')
    c.fillStyle = grd
    c.fill()
    c.shadowBlur = 0
    c.clip()
    // caustic: brighter band near the bottom (light focused through the drop)
    const cg = c.createRadialGradient(x + R * 0.15, y + R * 0.65, 0, x + R * 0.15, y + R * 0.65, R * 0.6)
    cg.addColorStop(0, 'rgba(160,255,200,0.35)'); cg.addColorStop(1, 'rgba(160,255,200,0)')
    c.fillStyle = cg
    c.fillRect(x - R * 2, y - R * 2, R * 4, R * 4)
    // specular glint
    c.beginPath()
    c.ellipse(x - R * 0.38, y - R * 0.3, R * 0.16, R * 0.3, -0.5, 0, Math.PI * 2)
    c.fillStyle = 'rgba(255,255,255,0.5)'
    c.fill()
  }

  private drawDrop(c: CanvasRenderingContext2D, d: Drop) {
    const sp = Math.hypot(d.vx, d.vy)
    if (d.kind === 'main' || d.kind === 'drip' || d.kind === 'mist' || d.kind === 'river') {
      // fall stretch along velocity plus a decaying shape oscillation from the pinch-off
      const osc = d.osc * Math.exp(-d.age * 5) * Math.cos(d.age * 34)
      const st = Math.min(0.32, sp / 5000)
      const ry = d.r * (1 + st + osc), rx = d.r * (1 - st * 0.6 - osc * 0.7)
      c.save()
      if (d.trail.length > 1) this.trail(c, d)
      c.beginPath()
      // teardrop: a slightly pointed top while falling
      c.moveTo(d.x, d.y - ry * (1.15 + st))
      c.bezierCurveTo(d.x + rx * 0.55, d.y - ry * 0.75, d.x + rx, d.y - ry * 0.2, d.x + rx, d.y + ry * 0.1)
      c.arc(d.x, d.y + ry * 0.1, rx, 0, Math.PI, false)
      c.bezierCurveTo(d.x - rx, d.y - ry * 0.2, d.x - rx * 0.55, d.y - ry * 0.75, d.x, d.y - ry * (1.15 + st))
      c.closePath()
      this.liquidFill(c, d.x, d.y, Math.max(rx, 2), 1)
      c.restore()
      return
    }
    // small satellites and crown beads
    c.save()
    if (d.trail.length > 1) this.trail(c, d)
    const a = d.kind === 'crown' ? Math.max(0, 1 - d.age / 0.95) : 1
    c.globalAlpha = a
    c.translate(d.x, d.y)
    c.rotate(Math.atan2(d.vy, d.vx) - Math.PI / 2)
    const st = Math.min(0.6, sp / 1400)
    c.beginPath()
    c.ellipse(0, 0, d.r * (1 - st * 0.3), d.r * (1 + st), 0, 0, Math.PI * 2)
    c.fillStyle = '#3ED67A'
    c.shadowColor = 'rgba(62,214,122,0.7)'
    c.shadowBlur = 8
    c.fill()
    c.restore()
  }

  private trail(c: CanvasRenderingContext2D, d: Drop) {
    c.beginPath()
    c.moveTo(d.trail[0].x, d.trail[0].y)
    for (const p of d.trail) c.lineTo(p.x, p.y)
    c.strokeStyle = 'rgba(62,214,122,0.22)'
    c.lineWidth = Math.max(1, d.r * 0.8)
    c.lineCap = 'round'
    c.stroke()
  }

  private drawRing(c: CanvasRenderingContext2D, r: Ring) {
    if (r.age < 0) return
    const p = r.age / r.life
    const e = 1 - Math.pow(1 - p, 3)
    c.beginPath()
    c.arc(r.x, r.y, lerp(r.r0, r.max, e), 0, Math.PI * 2)
    c.strokeStyle = `rgba(62,214,122,${r.a * (1 - p)})`
    c.lineWidth = 1.5
    c.stroke()
  }

  private bez(a: Pt, b: Pt, bow: number) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1
    return { x: mx - (dy / L) * bow, y: my + (dx / L) * bow }
  }

  private drawCouncil(c: CanvasRenderingContext2D, g: Geom, dt: number) {
    const hub = g.hub
    const S = this.scale()
    // paths node → hub
    g.nodes.forEach((n) => {
      const ctl = this.bez(n, hub, 22 * S)
      c.beginPath(); c.moveTo(n.x, n.y); c.quadraticCurveTo(ctl.x, ctl.y, hub.x, hub.y)
      c.strokeStyle = n.lit ? 'rgba(62,214,122,0.16)' : 'rgba(28,51,36,0.9)'
      c.lineWidth = 1.1
      c.stroke()
    })
    // flowing dots (information travelling to the hub); lit strategies flow faster and brighter
    if (!this.reduced) for (const d of this.dots) {
      const n = g.nodes[d.n]
      if (!n) continue
      const speed = n.lit ? d.s * 1.6 : d.s * 0.45
      d.u = (d.u + dt * speed) % 1
      const k = d.u, ctl = this.bez(n, hub, 22 * S)
      const x = (1 - k) * (1 - k) * n.x + 2 * (1 - k) * k * ctl.x + k * k * hub.x
      const y = (1 - k) * (1 - k) * n.y + 2 * (1 - k) * k * ctl.y + k * k * hub.y
      const edge = Math.min(1, k * 8, (1 - k) * 6)
      c.beginPath(); c.arc(x, y, n.lit ? 2.1 : 1.4, 0, Math.PI * 2)
      c.fillStyle = `rgba(62,214,122,${(n.lit ? 0.7 : 0.22) * edge})`
      c.fill()
    }
    // hub: a dark pool with a glowing rim that flares on impact
    const glow = 0.12 + 0.5 * this.hubGlow
    c.save()
    c.beginPath(); c.arc(hub.x, hub.y, hub.r, 0, Math.PI * 2)
    c.shadowColor = `rgba(31,166,78,${glow})`; c.shadowBlur = 40 * S
    const hg = c.createRadialGradient(hub.x - hub.r * 0.3, hub.y - hub.r * 0.35, 1, hub.x, hub.y, hub.r)
    hg.addColorStop(0, `rgba(62,214,122,${0.05 + 0.25 * this.hubGlow})`); hg.addColorStop(0.45, '#0B1A10'); hg.addColorStop(1, '#07110A')
    c.fillStyle = hg; c.fill()
    c.shadowBlur = 0
    c.lineWidth = 1; c.strokeStyle = `rgba(62,214,122,${0.18 + 0.4 * this.hubGlow})`; c.stroke()
    // gentle surface shimmer only right after an impact
    if (this.hubGlow > 0.05) {
    c.beginPath()
    const amp = (2 + 6 * this.hubGlow) * S
    for (let i = 0; i <= 40; i++) {
      const x = hub.x - hub.r * 0.7 + (hub.r * 1.4 * i) / 40
      const y = hub.y + hub.r * 0.15 + Math.sin(i * 0.5 + this.t * 2.2) * amp * Math.sin((Math.PI * i) / 40)
      i ? c.lineTo(x, y) : c.moveTo(x, y)
    }
    c.strokeStyle = `rgba(62,214,122,${0.4 * this.hubGlow})`; c.lineWidth = 1.2; c.stroke()
    }
    c.restore()
    // nodes: orb + a thin usage ring (share of the strategy's money cap in use)
    for (const n of g.nodes) {
      const r = 7 * S + 2
      c.beginPath(); c.arc(n.x, n.y, r, 0, Math.PI * 2)
      if (n.lit) {
        c.save(); c.shadowColor = 'rgba(31,166,78,0.7)'; c.shadowBlur = 14 + 4 * Math.sin(this.t * 2 + n.x)
        c.fillStyle = '#1FA64E'; c.fill(); c.restore()
        c.strokeStyle = '#3ED67A'
      } else { c.fillStyle = '#0D1A12'; c.fill(); c.strokeStyle = '#2A4632' }
      c.lineWidth = 1; c.stroke()
      c.beginPath(); c.arc(n.x, n.y, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, n.usage))
      c.strokeStyle = 'rgba(237,245,239,0.55)'; c.lineWidth = 1.5; if (n.usage > 0) c.stroke()
    }
  }
}
