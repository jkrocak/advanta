/**
 * Clinging water: one continuous thin wavy layer along an edge (y = 0, water hangs toward +y) that slowly pulls its
 * water toward one spot and bulges into a single drop, with a smaller neighbour drop that slides in and merges.
 * Everything is ONE outline (film + drop + neighbour unioned with the nonzero fill rule), so it reads as one body of
 * water, never several half-formed drops. Used by the card news water (SVG) and the header drop (canvas Path2D).
 * At s = 1 the drop outline is exactly the existing final teardrop (m 1.7, length 2.5 R).
 */
export interface FilmIn {
  W: number // film width
  mx: number // where the drop forms (x)
  th: number // flat film thickness
  amp: number // wave amplitude
  t: number // seconds (wave phase)
  taper: number // 0..1 the layer has pulled its water toward the drop (thin on the far side, narrower)
  s: number // 0..1 drop progress (0 = no drop, 1 = final teardrop)
  n: number // 0..1 neighbour progress (<= 0 none; 1 = merged in)
  R1: number // final teardrop radius
  Lr?: number // final length / radius (2.5)
  m1?: number // final neck exponent (1.7)
}
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const f = (v: number) => (Math.round(v * 100) / 100).toString()

/** The drop outline at progress s (also used to place highlights and the glassy final drop). */
export function dropDims(p: FilmIn) {
  const s = p.s, R = p.R1 * lerp(0.28, 1, s), L = R * lerp(0.95, p.Lr ?? 2.5, Math.pow(s, 1.4)), m = lerp(0.25, p.m1 ?? 1.7, s)
  return { R, L, m }
}
function area(pts: number[][]) { let a = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1 } return a }
function poly(pts: number[][]) { if (area(pts) > 0) pts.reverse(); return 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z' } // one winding for all parts → nonzero = union

export function filmPath(p: FilmIn): string {
  const { W, mx, th, amp, t, taper } = p
  // the layer narrows from the left toward the drop as it gives up its water; it never goes away
  const xL = lerp(1, Math.min(mx - 6, W * 0.32), taper * 0.8), xR = W - 1
  const out: number[][] = [[xL, 0]]
  const N = Math.max(12, Math.round((xR - xL) / 1.6))
  for (let i = 0; i <= N; i++) {
    const x = xL + ((xR - xL) * i) / N
    const env = sm(0, 3.5, x - xL) * sm(0, 3.5, xR - x)
    const pull = x < mx ? 1 - taper * 0.6 * (1 - (x - xL) / Math.max(1, mx - xL)) : 1 - taper * 0.35 * Math.min(1, (x - mx) / Math.max(1, xR - mx))
    const wave = amp * (0.6 * Math.sin(x * 0.42 + t * 1.25) + 0.4 * Math.sin(x * 0.93 - t * 0.8 + 1.3)) * (1 - 0.4 * taper)
    out.push([x, Math.max(0.25, (th * lerp(1, 0.6, taper) * pull + wave) * env)])
  }
  out.push([xR, 0])
  let d = poly(out)
  if (p.s > 0.01) {
    const { R, L, m } = dropDims(p), pts: number[][] = []
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push([mx + R * Math.sin(a) * Math.pow(Math.abs(Math.sin(a / 2)), m), ((1 - Math.cos(a)) / 2) * L]) }
    d += poly(pts)
  }
  if (p.n > 0 && p.n < 1) {
    const R = p.s > 0.01 ? dropDims(p).R : 0
    const nr = p.R1 * 0.36 * (1 - sm(0.72, 1, p.n)), nx = lerp(mx - Math.max(8, p.R1 * 2.6), mx - R * 0.55, sm(0, 1, p.n))
    if (nr > 0.3) { const pts: number[][] = []; for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; pts.push([nx + nr * Math.cos(a), Math.max(0, nr * 0.35 + nr * Math.sin(a))]) } d += poly(pts) }
  }
  return d
}

/**
 * The card cycle for one stock (pure function of time since the cycle started, so paging/remounts resume).
 * Importance sets how far it grows: basic news = the layer gathers a slight bulge; more = a small drop with a
 * neighbour merging in; big = a full teardrop that trembles, falls, and the layer re-forms flat over 30 s, then repeats.
 */
export const CARD_T = { grow: 45, ripe: 4, fall: 0.7, reform: 30 }
export function cardCycle(heat: number, e: number): { s: number; taper: number; n: number; phase: 'grow' | 'ripe' | 'fall' | 'reform'; fallU: number } {
  const target = heat >= 3 ? 1 : heat === 2 ? 0.62 : 0.3
  const T = CARD_T
  if (heat < 3) { const s = target * sm(0, 1, e / (T.grow * target)); return { s, taper: s * 0.85, n: target > 0.5 ? sm(0.18, 0.62, s) : 0, phase: 'grow', fallU: 0 } }
  const cyc = T.grow + T.ripe + T.fall + T.reform, x = e % cyc
  if (x < T.grow) { const s = sm(0, 1, x / T.grow); return { s, taper: s * 0.85, n: sm(0.2, 0.8, s), phase: 'grow', fallU: 0 } }
  if (x < T.grow + T.ripe) return { s: 1, taper: 0.85, n: 1, phase: 'ripe', fallU: 0 }
  if (x < T.grow + T.ripe + T.fall) return { s: 0, taper: 0.85, n: 0, phase: 'fall', fallU: (x - T.grow - T.ripe) / T.fall }
  const u = (x - T.grow - T.ripe - T.fall) / T.reform
  return { s: 0, taper: 0.85 * (1 - sm(0, 1, u)), n: 0, phase: 'reform', fallU: 0 }
}
