// LQUID floor v11c (Dec 21, 2026): fit one camera + one vertical cylinder to the blank EXDAP backdrop's measured glass
// edges (backdrop-and-geometry-spec.md, section 3), so every live item can sit ON the curved monitor and follow it.
// Model (radius 1): a point at angle t on the glass: X = sin t, depth d = a + cos t (the axis at depth a, the glass
// wrapping toward the viewer); image u = 0.5 + fx * X / d, v = vh - fx * (16 / 9) * Y / d for a height Y (eye = 0).
// Fitted: fx (focal, in image widths), vh (the horizon's v), a, Y1 (glass top), Y0 (glass bottom). Prints the result.
const TOP = { 0.10: 0.1514, 0.11: 0.1528, 0.12: 0.1569, 0.13: 0.1625, 0.14: 0.1653, 0.15: 0.1708, 0.16: 0.1750, 0.17: 0.1778, 0.18: 0.1819, 0.19: 0.1861, 0.20: 0.1889, 0.21: 0.1917, 0.22: 0.1958, 0.23: 0.1986, 0.24: 0.2028, 0.25: 0.2069, 0.26: 0.2083, 0.27: 0.2111, 0.28: 0.2139, 0.29: 0.2181, 0.30: 0.2194, 0.31: 0.2222, 0.32: 0.2250, 0.33: 0.2278, 0.34: 0.2278, 0.35: 0.2306, 0.36: 0.2319, 0.37: 0.2333, 0.38: 0.2361, 0.39: 0.2361, 0.40: 0.2389, 0.41: 0.2389, 0.42: 0.2403, 0.43: 0.2417, 0.44: 0.2417, 0.45: 0.2417, 0.46: 0.2417, 0.47: 0.2431, 0.48: 0.2431, 0.49: 0.2431, 0.50: 0.2431, 0.51: 0.2431, 0.52: 0.2431, 0.53: 0.2431, 0.54: 0.2417, 0.55: 0.2417, 0.56: 0.2417, 0.57: 0.2403, 0.58: 0.2403, 0.59: 0.2375, 0.60: 0.2361, 0.61: 0.2361, 0.62: 0.2347, 0.63: 0.2333, 0.64: 0.2306, 0.65: 0.2292, 0.66: 0.2278, 0.67: 0.2250, 0.68: 0.2222, 0.69: 0.2208, 0.70: 0.2181, 0.71: 0.2153, 0.72: 0.2139, 0.73: 0.2111, 0.74: 0.2083, 0.75: 0.2069, 0.76: 0.2042, 0.77: 0.2000, 0.78: 0.1972, 0.79: 0.1944, 0.80: 0.1903, 0.81: 0.1875, 0.82: 0.1847, 0.83: 0.1806, 0.84: 0.1778, 0.85: 0.1736, 0.86: 0.1708, 0.87: 0.1653, 0.88: 0.1625, 0.89: 0.1569, 0.90: 0.1542, 0.91: 0.1528 }
const BOT = { 0.10: 0.6958, 0.11: 0.6958, 0.12: 0.6944, 0.13: 0.6931, 0.14: 0.6917, 0.15: 0.6889, 0.16: 0.6889, 0.17: 0.6847, 0.18: 0.6833, 0.19: 0.6833, 0.20: 0.6806, 0.21: 0.6806, 0.22: 0.6792, 0.23: 0.6764, 0.24: 0.6764, 0.25: 0.6708, 0.26: 0.6722, 0.27: 0.6708, 0.28: 0.6708, 0.29: 0.6681, 0.30: 0.6667, 0.31: 0.6667, 0.32: 0.6667, 0.33: 0.6667, 0.34: 0.6639, 0.35: 0.6639, 0.36: 0.6625, 0.37: 0.6639, 0.38: 0.6625, 0.39: 0.6625, 0.40: 0.6611, 0.41: 0.6611, 0.42: 0.6611, 0.43: 0.6597, 0.44: 0.6611, 0.45: 0.6597, 0.46: 0.6597, 0.47: 0.6611, 0.48: 0.6583, 0.49: 0.6597, 0.50: 0.6583, 0.51: 0.6583, 0.52: 0.6597, 0.53: 0.6583, 0.54: 0.6597, 0.55: 0.6583, 0.56: 0.6583, 0.57: 0.6611, 0.58: 0.6597, 0.59: 0.6611, 0.60: 0.6611, 0.61: 0.6625, 0.62: 0.6625, 0.63: 0.6625, 0.64: 0.6639, 0.65: 0.6639, 0.66: 0.6625, 0.67: 0.6653, 0.68: 0.6653, 0.69: 0.6667, 0.70: 0.6667, 0.71: 0.6681, 0.72: 0.6667, 0.73: 0.6694, 0.74: 0.6708, 0.75: 0.6708, 0.76: 0.6722, 0.77: 0.6736, 0.78: 0.6764, 0.79: 0.6778, 0.80: 0.6778, 0.81: 0.6792, 0.82: 0.6819, 0.83: 0.6833, 0.84: 0.6847, 0.85: 0.6861, 0.86: 0.6889, 0.87: 0.6889, 0.88: 0.6917, 0.89: 0.6931, 0.90: 0.6958, 0.91: 0.6958 }
const AR = 16 / 9

export function angleAt(u, p) { // the angle whose image u is u (u grows with t while d > 0)
  let lo = -Math.PI / 2 + 1e-4, hi = Math.PI / 2 - 1e-4
  const uOf = (t) => 0.5 + (p.fx * Math.sin(t)) / (p.a + Math.cos(t))
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (uOf(m) < u) lo = m; else hi = m }
  return (lo + hi) / 2
}
export const vAt = (t, Y, p) => p.vh - (p.fx * AR * Y) / (p.a + Math.cos(t))
function cost(x) {
  const [fx, vh, a, Y1, Y0] = x, p = { fx, vh, a, Y1, Y0 }
  if (fx <= 0.05 || a <= -0.95 || Y1 <= Y0) return 1e9
  let s = 0
  const even = (k) => Math.round(+k * 100) % 2 === 0
  for (const [k, v] of Object.entries(TOP)) { if (!even(k)) continue; const t = angleAt(+k, p); const d = a + Math.cos(t); if (d <= 0.01) return 1e9; s += (vAt(t, Y1, p) - v) ** 2 }
  for (const [k, v] of Object.entries(BOT)) { if (!even(k)) continue; const t = angleAt(+k, p); s += (vAt(t, Y0, p) - v) ** 2 }
  return s
}
function nelder(f, x0, step, iters = 2500) {
  const n = x0.length
  let pts = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + step[i] : v)))].map((x) => ({ x, f: f(x) }))
  for (let it = 0; it < iters; it++) {
    pts.sort((p, q) => p.f - q.f)
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += pts[i].x[j] / n
    const w = pts[n], r = c.map((v, j) => v + (v - w.x[j])), fr = f(r)
    if (fr < pts[0].f) { const e = c.map((v, j) => v + 2 * (v - w.x[j])), fe = f(e); pts[n] = fe < fr ? { x: e, f: fe } : { x: r, f: fr } }
    else if (fr < pts[n - 1].f) pts[n] = { x: r, f: fr }
    else { const k = c.map((v, j) => v + 0.5 * (w.x[j] - v)), fk = f(k); if (fk < w.f) pts[n] = { x: k, f: fk }; else pts = pts.map((p, i) => (i === 0 ? p : { x: p.x.map((v, j) => pts[0].x[j] + 0.5 * (v - pts[0].x[j])), f: 0 })).map((p, i) => (i === 0 ? p : { x: p.x, f: f(p.x) })) }
  }
  pts.sort((p, q) => p.f - q.f)
  return pts[0]
}
if (import.meta.url === `file://${process.argv[1]}`) {
  let best = null
  for (const fx0 of [0.4, 0.8]) for (const a0 of [-0.3, 0.8]) {
    const r = nelder(cost, [fx0, 0.45, a0, 0.3, -0.3], [0.1, 0.05, 0.3, 0.1, 0.1])
    if (!best || r.f < best.f) best = r
  }
  const [fx, vh, a, Y1, Y0] = best.x, p = { fx, vh, a, Y1, Y0 }
  const n = Object.keys(TOP).length
  console.log(JSON.stringify({ fx, vh, a, Y1, Y0, rmsV: Math.sqrt(best.f / n), tx: 0.5 / fx, tL: angleAt(0.0883, p), tR: angleAt(0.9203, p) }, null, 1))
  for (const u of [0.1, 0.2, 0.3, 0.5, 0.7, 0.9]) { const t = angleAt(u, p); console.log(u, 'top', vAt(t, Y1, p).toFixed(4), TOP[u.toFixed(2)] ?? '', 'bot', vAt(t, Y0, p).toFixed(4), BOT[u.toFixed(2)] ?? '') }
}
