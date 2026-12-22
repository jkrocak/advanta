// LQUID floor v11c (Dec 21, 2026; Jeremy: "one large curved monitor ... all the items need to follow that curve"): the
// manifest for the blank EXDAP backdrop (room11b-plate.webp) with the curved LED wall modelled as ONE vertical cylinder,
// fitted to the glass's measured edges (scripts/floor/fit_cylinder_r11.mjs: rms 0.0013 of the height). The camera is
// the one that fits the picture (horizontal half-tangent TX, horizon at image v = VH), and every live zone of the
// geometry spec (ribbon, centre, wings, strip) becomes a patch ON the cylinder (angle range x height range), so the page
// lays its items on the same curved glass. Run: node scripts/floor/build_manifest_r11c.mjs > client/public/floor/manifest-r11c.json
import { angleAt } from './fit_cylinder_r11.mjs'

// the fit (fit_cylinder_r11.mjs output, radius 1): focal fx (image widths), horizon vh, axis depth a, glass top / bottom
const FIT = { fx: 0.598968442888221, vh: 0.537229567319353, a: 0.5056549324005319, Y1: 0.4154827405576975, Y0: -0.17103990762586657 }
const AR = 16 / 9
const R = 6.5, EYE = 2.75 // metres (any scale projects the same; these keep the room's proportions)
const TX = 0.5 / FIT.fx, VT = (2 * TX) / AR // tangent per image width / height
const tOf = (u) => angleAt(u, FIT)
/** height (metres above the floor) of image point (u, v) on the glass */
const yOf = (u, v) => { const t = tOf(u); return EYE + (((FIT.vh - v) * (FIT.a + Math.cos(t))) / (FIT.fx * AR)) * R }
const sym = (u0, u1) => (Math.abs(tOf(u0)) + Math.abs(tOf(u1))) / 2
const r4 = (x) => +x.toFixed(4)
/** a point on the glass (three.js: x right, y up, z = -depth), pulled `off` metres toward the axis (in front of the glass) */
const onGlass = (t, y, off = 0.01) => [r4((R - off) * Math.sin(t)), r4(y), r4(-(FIT.a * R + (R - off) * Math.cos(t)))]
const patch = (t0, t1, y0, y1) => ({ t0: r4(t0), t1: r4(t1), y0: r4(y0), y1: r4(y1) })
/** a patch's corners in the manifest's quad order: bottom-left, bottom-right, top-right, top-left (as seen) */
const corners = (p) => [onGlass(p.t0, p.y0), onGlass(p.t1, p.y0), onGlass(p.t1, p.y1), onGlass(p.t0, p.y1)]

const glassT = (Math.abs(tOf(0.0883)) + Math.abs(tOf(0.9203))) / 2
const uOf = (t) => 0.5 + (FIT.fx * Math.sin(t)) / (FIT.a + Math.cos(t)) // image u of the glass at angle t
const vAtY = (t, y) => FIT.vh - (FIT.fx * AR * ((y - EYE) / R)) / (FIT.a + Math.cos(t)) // image v of height y (m) at angle t
/**
 * LQ-13 (Dec 22, Jeremy: "everything on the left and right side should align ... the padding we have at the top should be
 * on the sides as well, the same equal distance"): one left and one right edge for every section (news ribbon, wings,
 * stock strip), set so the gap from the edge to the glass's side equals the gap from the ribbon's top to the glass's top,
 * as seen (on screen, at the ribbon's top corner). Both in image heights.
 */
function sideEdge(topY) {
  const gaps = (t) => ({ side: (uOf(glassT) - uOf(t)) * AR, top: vAtY(t, topY) - vAtY(t, EYE + FIT.Y1 * R) })
  let lo = 0, hi = glassT
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2, g = gaps(m); if (g.side > g.top) lo = m; else hi = m }
  return (lo + hi) / 2
}
const ribTop = yOf(0.5, 0.252), edgeT = sideEdge(ribTop)
const wallT = sym(0.294, 0.707), stripT = edgeT
const wingOut = edgeT, wingIn = sym(0.285, 0.715)
const wingTop = (yOf(0.108, 0.252) + yOf(0.285, 0.296)) / 2, wingBot = (yOf(0.108, 0.552) + yOf(0.285, 0.548)) / 2
// Dec 21 (Jeremy): the wings and the centre panels share one top and one bottom (they line up along the curve), and the
// news ribbon runs the full width, over the wings
const panelTop = yOf(0.5, 0.302), panelBot = (yOf(0.5, 0.540) + wingBot) / 2
const zones = {
  ribbon: patch(-wingOut, wingOut, yOf(0.5, 0.294), ribTop),
  wall: patch(-wallT, wallT, panelBot, panelTop),
  wait: patch(-wingOut, -wingIn, panelBot, panelTop),
  trades: patch(wingIn, wingOut, panelBot, panelTop),
  strip: patch(-stripT, stripT, yOf(0.5, 0.650), yOf(0.5, 0.566)),
}
// the console desk's front (flat, frontal): image box -> a plane facing the camera at depth D
const D = 6
const frontal = (u, v) => [r4((u - 0.5) * 2 * TX * D), r4(EYE + (FIT.vh - v) * VT * D), -D]
const box = (u0, u1, v0, v1) => [frontal(u0, v1), frontal(u1, v1), frontal(u1, v0), frontal(u0, v0)]
const path = []
for (let k = 0; k <= 200; k++) { const t = -stripT + (2 * stripT * k) / 200, p = onGlass(t, 0); path.push([p[0], p[2]]) }
const plate = { w: 1920, h: 1080, left: r4(-TX), right: r4(TX), top: r4(FIT.vh * VT), bottom: r4((FIT.vh - 1) * VT) }

const man = {
  units: 'm', version: 'r11c', file: 'room11b-plate.webp',
  source: 'exdap-room-blank-v2.webp; cylinder fitted to its glass edges (fit_cylinder_r11.mjs); zones from backdrop-and-geometry-spec.md',
  frame: { tx: r4(TX), top: plate.top, minBottom: r4((FIT.vh - 0.86) * VT) },
  plate,
  camera: { pos: [0, EYE, 0], fwd: [0, 0, -1], up: [0, 1, 0] },
  order: [], monitors: [],
  // the curved LED wall: a vertical cylinder (axis at x = 0, z = axisZ; radius R), the glass between angles -glassT..glassT
  // (0 straight ahead, + to the right) and heights glassY; each zone is an angle range x height range on it
  cyl: { axisZ: r4(-FIT.a * R), R, glassT: r4(glassT), glassY: [r4(EYE + FIT.Y0 * R), r4(EYE + FIT.Y1 * R)], zones },
  ribbon: corners(zones.ribbon),
  wall: corners(zones.wall),
  sideWait: corners(zones.wait),
  sideTrades: corners(zones.trades),
  console: box(0.300, 0.700, 0.704, 0.798),
  strip: { path, y0: zones.strip.y0, y1: zones.strip.y1, u0: r4(uOf(-stripT)), u1: r4(uOf(stripT)), fade: 0.07 }, // the strip's ends are the shared edges (LQ-13)
}
process.stdout.write(JSON.stringify(man, null, 1) + '\n')
