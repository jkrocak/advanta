/**
 * v11 (Dec 21): the rolling stock strip follows the curved wall's plan (a flat centre, rounded corners, angled wings),
 * not a cylinder. The path is a polyline in plan (x, z; three.js units relative to the camera, left to right). A card at
 * arc length s stands at pose(s): its centre point and the turn about the vertical axis that lays it flat on the wall
 * (CSS rotateY: the card's x axis along the path, its face toward the room). Pure maths, display only.
 */
export interface PathTable { pts: [number, number][]; cum: number[]; len: number }
export interface StripPose { x: number; z: number; rot: number }

export function pathTable(pts: [number, number][]): PathTable {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return { pts, cum, len: cum[cum.length - 1] ?? 0 }
}

/**
 * the pose at arc length s; rot: CSS rotateY radians so the card's x axis follows the path. Outside the path it is
 * clamped to the end, or with `extend` carried on straight along the end segment (LQ-13: a card slides in past the
 * glass's end, where its edge mask keeps it invisible, instead of appearing at the end).
 */
export function poseAt(t: PathTable, s: number, extend = false): StripPose {
  const { pts, cum } = t
  if (pts.length < 2) return { x: pts[0]?.[0] ?? 0, z: pts[0]?.[1] ?? 0, rot: 0 }
  const q = extend ? s : Math.max(0, Math.min(t.len, s))
  let lo = 0, hi = cum.length - 1
  if (q <= 0) hi = 1
  else if (q >= t.len) lo = cum.length - 2
  else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= q) lo = m; else hi = m }
  const seg = cum[hi] - cum[lo] || 1, f = (q - cum[lo]) / seg
  const [x0, z0] = pts[lo], [x1, z1] = pts[hi]
  const dx = (x1 - x0) / seg, dz = (z1 - z0) / seg
  // CSS rotateY(r) maps the x axis to (cos r, 0, -sin r): along the path when cos r = dx and -sin r = dz
  return { x: x0 + (x1 - x0) * f, z: z0 + (z1 - z0) * f, rot: Math.atan2(-dz, dx) }
}

/** the arc length where the path crosses x = 0 (the middle of the wall, straight ahead) */
export function middleOf(t: PathTable): number {
  const { pts, cum } = t
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1][0], b = pts[i][0]
    if ((a <= 0 && b >= 0) || (a >= 0 && b <= 0)) return cum[i - 1] + (b === a ? 0 : (-a / (b - a)) * (cum[i] - cum[i - 1]))
  }
  return t.len / 2
}

export const smoothstep = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x) }
/**
 * v11b: a strip card's opacity at the ends of the glass (Jeremy: cards fade in on the right and out on the left). In the
 * plate's own width (0..1): the card's outer edges against the glass's left and right ends (u0, u1), over a fade zone w,
 * smoothstep, so there is no edge line and no card is ever visible outside the glass. pose: the card's centre relative to
 * the camera (x, z with z < 0), its turn, and its width in metres; l, r: the plate's tangent span.
 */
export function edgeAlpha(p: StripPose, widthM: number, f: { u0: number; u1: number; w: number; l: number; r: number }): number {
  const d = -p.z
  if (!(d > 0)) return 0
  const span = f.r - f.l
  const uc = (p.x / d - f.l) / span, half = ((widthM / 2) * Math.abs(Math.cos(p.rot))) / d / span
  return Math.min(smoothstep((uc - half - f.u0) / f.w), smoothstep((f.u1 - (uc + half)) / f.w))
}

/**
 * LQ-13 (Dec 21, Jeremy: cards fade in and out at the edges, not whole): how see-through each part of a strip card is.
 * n samples evenly across the card, its left edge to its right (the card's own x axis), each by where that point falls
 * on the glass: 0 at a glass end, 1 a fade zone w inside it, smoothstep between. A card entering on the right shows its
 * leading (left) edge first; leaving on the left, its trailing (right) side goes last.
 */
export function edgeMask(p: StripPose, widthM: number, f: { u0: number; u1: number; w: number; l: number; r: number }, n = 9): number[] {
  const span = f.r - f.l, cx = Math.cos(p.rot), cz = -Math.sin(p.rot), out: number[] = []
  for (let i = 0; i < n; i++) {
    const s = (i / (n - 1) - 0.5) * widthM, X = p.x + s * cx, d = -(p.z + s * cz)
    if (!(d > 0)) { out.push(0); continue }
    const u = (X / d - f.l) / span
    out.push(Math.min(smoothstep((u - f.u0) / f.w), smoothstep((f.u1 - u) / f.w)))
  }
  return out
}

/** the CSS mask for edgeMask's samples: '' when the whole card shows; else a left-to-right gradient, solid to clear */
export function maskCss(a: number[]): string {
  if (a.every((v) => v >= 0.995)) return ''
  const n = a.length - 1
  return `linear-gradient(90deg,${a.map((v, i) => `rgba(0,0,0,${(Math.round(v * 100) / 100).toString()}) ${(Math.round((i / n) * 1000) / 10).toString()}%`).join(',')})`
}
