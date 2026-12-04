/**
 * Live Floor sound cues: synthesized water drips (Web Audio, no files, no network).
 * A drip is a short sine "bubble" whose pitch sweeps up fast (the resonance of a drop hitting water) with an
 * exponential decay, plus a faint filtered-noise tick for the impact. Muted until the user turns it on;
 * the choice and volume are remembered in localStorage.
 */
export type Cue = 'newsBull' | 'newsBear' | 'buy' | 'win' | 'loss' | 'confirm'
const KEY = 'lq.live.sound'
/**
 * Bursts (round 7, Jeremy): when several buy / win / loss events arrive together, ONE cue plays, BURST_MS after the
 * last event of the burst (each cue kind on its own timer, so a buy burst and a win burst are separate). A trickle
 * that never goes quiet still plays after MAX_WAIT_MS from its first event. Other cues play at once, as before.
 */
export const BURST_MS = 1800
export const MAX_WAIT_MS = 6000
const BURSTY: ReadonlySet<Cue> = new Set<Cue>(['buy', 'win', 'loss'])

export class Drips {
  on = false
  vol = 0.5
  chosen = false
  private ctx: AudioContext | null = null
  private pending = new Map<Cue, { timer: ReturnType<typeof setTimeout>; first: number }>()
  constructor(private reduced = false) {
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) { this.on = !!s.on; this.vol = Math.min(1, Math.max(0, +s.vol || 0.5)); this.chosen = true } } catch { /* ignore */ }
  }
  private save() { this.chosen = true; try { localStorage.setItem(KEY, JSON.stringify({ on: this.on, vol: this.vol })) } catch { /* ignore */ } }
  /** Must run inside a user gesture (browsers block audio until then). */
  unlock() {
    if (!this.on) return
    if (!this.ctx) { const C = window.AudioContext || (window as any).webkitAudioContext; if (!C) return; this.ctx = new C() }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
  }
  get ready() { return !!this.ctx && this.ctx.state === 'running' }
  set(on: boolean, vol = this.vol) { this.on = on; this.vol = vol; this.save(); if (on) this.unlock(); else this.cancel() }
  /** Drop cues still waiting for their burst to end (muted, or the page is going away). */
  cancel() { for (const p of this.pending.values()) clearTimeout(p.timer); this.pending.clear() }
  private drip(at: number, f0: number, gain: number, len = 0.16) {
    const c = this.ctx!, t = c.currentTime + at, g = c.createGain(), o = c.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f0 * 2.3, t + 0.045) // the "bloop" upward sweep
    o.frequency.exponentialRampToValueAtTime(f0 * 2.0, t + len)
    const peak = Math.max(0.0001, gain * this.vol * 0.32)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(c.destination)
    o.start(t); o.stop(t + len + 0.02)
    // impact tick: 12 ms of band-passed noise
    const n = c.createBufferSource(), b = c.createBuffer(1, Math.ceil(c.sampleRate * 0.012), c.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f0 * 3; bp.Q.value = 1.4
    const ng = c.createGain(); ng.gain.value = peak * 0.35
    n.buffer = b; n.connect(bp).connect(ng).connect(c.destination); n.start(t)
  }
  play(cue: Cue) {
    if (!this.on) return
    this.unlock()
    if (!BURSTY.has(cue)) { this.fire(cue); return }
    const now = Date.now(), prev = this.pending.get(cue), first = prev?.first ?? now
    if (prev) clearTimeout(prev.timer)
    const wait = Math.max(0, Math.min(BURST_MS, first + MAX_WAIT_MS - now))
    this.pending.set(cue, { first, timer: setTimeout(() => { this.pending.delete(cue); this.fire(cue) }, wait) })
  }
  private fire(cue: Cue) {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return
    const two = !this.reduced // reduced motion: single, softer cues
    switch (cue) {
      case 'newsBear': this.drip(0, 300, 0.8, 0.22); break // lower, heavier
      case 'newsBull': this.drip(0, 760, 0.7, 0.14); break // brighter
      case 'confirm': this.drip(0, 980, 0.3, 0.1); break // quiet
      case 'buy': this.drip(0, 560, 0.85); if (two) this.drip(0.15, 560, 0.75); break // drip-drip
      case 'win': this.drip(0, 520, 0.85); if (two) this.drip(0.14, 780, 0.85); break // rising drip-drip
      case 'loss': this.drip(0, 600, 0.5, 0.18); if (two) this.drip(0.2, 420, 0.42, 0.2); break // softer, descending
    }
  }
}
