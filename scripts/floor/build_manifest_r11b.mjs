// LQUID floor v11b (Dec 21, 2026): the manifest for the EXDAP blank backdrop (room11b-plate.webp, 1920x1080, the
// approved v2 room with both screens blank; /home/dev/incoming/lquid-curved-floor-v2/backdrop-and-geometry-spec.md).
// No Blender: every live area comes from the image's measured normalised coordinates (u right, v down) and is put back
// into the same camera as r10/r11 (pos [0, 2.75, 0], looking down -z) on a plane facing the camera, so the page's
// projection code (Cam9, quadMatrix3d, the CSS 3D strip) keeps working unchanged:
//   tangent tx = -1 + 2u, ty = 0.38 - 1.125v;  world X = tx * D, Y = 2.75 + ty * D, Z = -D  (D any depth)
// The strip is the exception: its depth follows the wall's measured bottom curve, so cards sit a little lower and taller
// toward the wings, as on the curved glass. Run: node scripts/floor/build_manifest_r11b.mjs > client/public/floor/manifest-r11b.json
const EYE = 2.75, TOP = 0.38, H = 1.125, D = 10
const world = (u, v, d = D) => [+((-1 + 2 * u) * d).toFixed(4), +(EYE + (TOP - H * v) * d).toFixed(4), +(-d).toFixed(4)]
/** quad in the manifest's order: bottom-left, bottom-right, top-right, top-left (as seen) */
const quad = (tl, tr, br, bl) => [world(...bl), world(...br), world(...tr), world(...tl)]
const box = (u0, u1, v0, v1) => quad([u0, v0], [u1, v0], [u1, v1], [u0, v1])

// the glass's measured bottom edge (spec section 3, every 0.01 of width), for the strip's curve
const BOT = { 0.09: 0.6861, 0.10: 0.6958, 0.11: 0.6958, 0.12: 0.6944, 0.13: 0.6931, 0.14: 0.6917, 0.15: 0.6889, 0.16: 0.6889, 0.17: 0.6847, 0.18: 0.6833, 0.19: 0.6833, 0.20: 0.6806, 0.21: 0.6806, 0.22: 0.6792, 0.23: 0.6764, 0.24: 0.6764, 0.25: 0.6708, 0.26: 0.6722, 0.27: 0.6708, 0.28: 0.6708, 0.29: 0.6681, 0.30: 0.6667, 0.31: 0.6667, 0.32: 0.6667, 0.33: 0.6667, 0.34: 0.6639, 0.35: 0.6639, 0.36: 0.6625, 0.37: 0.6639, 0.38: 0.6625, 0.39: 0.6625, 0.40: 0.6611, 0.41: 0.6611, 0.42: 0.6611, 0.43: 0.6597, 0.44: 0.6611, 0.45: 0.6597, 0.46: 0.6597, 0.47: 0.6611, 0.48: 0.6583, 0.49: 0.6597, 0.50: 0.6583, 0.51: 0.6583, 0.52: 0.6597, 0.53: 0.6583, 0.54: 0.6597, 0.55: 0.6583, 0.56: 0.6583, 0.57: 0.6611, 0.58: 0.6597, 0.59: 0.6611, 0.60: 0.6611, 0.61: 0.6625, 0.62: 0.6625, 0.63: 0.6625, 0.64: 0.6639, 0.65: 0.6639, 0.66: 0.6625, 0.67: 0.6653, 0.68: 0.6653, 0.69: 0.6667, 0.70: 0.6667, 0.71: 0.6681, 0.72: 0.6667, 0.73: 0.6694, 0.74: 0.6708, 0.75: 0.6708, 0.76: 0.6722, 0.77: 0.6736, 0.78: 0.6764, 0.79: 0.6778, 0.80: 0.6778, 0.81: 0.6792, 0.82: 0.6819, 0.83: 0.6833, 0.84: 0.6847, 0.85: 0.6861, 0.86: 0.6889, 0.87: 0.6889, 0.88: 0.6917, 0.89: 0.6931, 0.90: 0.6958, 0.91: 0.6958 }
const keys = Object.keys(BOT).map(Number).sort((a, b) => a - b)
/** measured bottom, smoothed: symmetric (mirror average) and a 5-point running mean, then linear between samples */
function botAt(u) {
  const raw = (x) => { const k = Math.max(keys[0], Math.min(keys.at(-1), x)); let i = keys.findIndex((t) => t >= k); if (i <= 0) return BOT[keys[0]]; const a = keys[i - 1], b = keys[i], f = (k - a) / (b - a); return BOT[a] + (BOT[b] - BOT[a]) * f }
  const sym = (x) => (raw(x) + raw(1 - x)) / 2
  let s = 0; for (const d of [-0.02, -0.01, 0, 0.01, 0.02]) s += sym(u + d); return s / 5
}
const INSET = 0.010 // the strip's bottom sits this far (of height) above the glass edge
const S_TOP_C = 0.566, U0 = 0.104, U1 = 0.896
// the strip's world heights from the centre (D = 10): top at v 0.566, bottom on the curve
const vbC = botAt(0.5) - INSET
const y1 = EYE + (TOP - H * S_TOP_C) * D, y0 = EYE + (TOP - H * vbC) * D
const path = []
for (let u = U0; u <= U1 + 1e-9; u += 0.004) {
  const vb = botAt(u) - INSET
  const d = (EYE - y0) / (H * vb - TOP) // the depth at which the strip's bottom lands on the curve here
  path.push([+((-1 + 2 * u) * d).toFixed(4), +(-d).toFixed(4)])
}

const man = {
  units: 'm', version: 'r11b', file: 'room11b-plate.webp',
  source: 'exdap-room-blank-v2.webp (approved v2 room, screens blank); zones from backdrop-and-geometry-spec.md',
  frame: { tx: 1.0, top: TOP, minBottom: -0.56 },
  plate: { w: 1920, h: 1080, left: -1, right: 1, top: TOP, bottom: +(TOP - H).toFixed(4) },
  camera: { pos: [0, EYE, 0], fwd: [0, 0, -1], up: [0, 1, 0] },
  order: [], monitors: [],
  // the ribbon starts just under the glass's top edge at the centre (0.243): 0.250..0.294
  ribbon: box(0.226, 0.775, 0.250, 0.294),
  wall: box(0.294, 0.707, 0.302, 0.540),
  sideWait: quad([0.108, 0.252], [0.285, 0.296], [0.285, 0.548], [0.108, 0.552]),
  sideTrades: quad([0.712, 0.296], [0.895, 0.252], [0.895, 0.552], [0.712, 0.548]),
  console: box(0.300, 0.700, 0.704, 0.798),
  strip: { path, y0: +y0.toFixed(4), y1: +y1.toFixed(4), u0: U0, u1: U1, fade: 0.07 },
}
process.stdout.write(JSON.stringify(man, null, 1) + '\n')
