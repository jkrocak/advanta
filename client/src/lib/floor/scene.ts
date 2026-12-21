/**
 * The 3D trading floor (Three.js, loaded lazily): a fixed, slightly elevated camera on an executive trading room.
 * Desks (one per strategy) in tidy rows facing a market wall (its live content is crisp HTML laid over the projected
 * screen, which is tilted to face the camera so the overlay lines up exactly), glass side walls and a ticker drum
 * hanging from the ceiling (market items: up outside, down inside). Desks with new opportunities flash their lights.
 * Presentation only: nothing here touches trading.
 */
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { TickerItem, TickerItems, TickerTone } from './ticker'
import { tickerKey } from './ticker'
import type { BeaconTone, SkyBuilding, SkyTone } from './skyline'
import { SKY_BUILDINGS, SKY_CITY, SKY_WINDOWS, skylineKey, windowOrder } from './skyline'
import type { DeskTone } from './deskTone'
import type { Towers } from './towers'
import { TOWER_GRID, TOWER_MESHES, towerKey, towerLabelQuads, towerTextureGrid } from './towers'
import { roomOptions, type RoomOptions } from './room'
/** The room switches (?room=baked|procedural|v5, ?roomDay) live in room.ts (no Three.js there); re-exported here. */
export { BAKED_ROOM_DEFAULT, roomOptions, type RoomOptions } from './room'
/**
 * Baked mode only: a wider view, so the room reads around the wall (the ceiling ticker whole, the corner pillars and their green
 * lines beside it) instead of the 21.6-wide wall filling the space between the rails. `h` is the least half-width of
 * the view as a tangent from the camera (the desks and wall need about 0.6; the windows start near 0.73 and only clear
 * the rails at about 0.82, where the wall type gets too small); `floor` is the share of the spare height shown below
 * the front row (the lit floor) instead of above the wall. The camera position never moves (the floor bake needs it).
 */
const BAKED_FIT = { h: 0.75, floor: 0.3 }
/**
 * v5 with the round-5 floor: its own fit (BAKED_FIT stays for ?room=baked). The bake's preview at BAKED_FIT (fov ~71,
 * pitch -0.14 on a TV) shows a lot of ceiling and small desks; the approved picture has the desks large, the drum just
 * under the top and the wall between the rails. So the view is sized to what is really there: the ten DESK_i boxes
 * (chairs and plants included) and their tags, the wall with its frame, and the drum's top front rim (`drum`: x, y, z),
 * with `h` only as a floor on the half-width (the wall frame needs about 0.58), `foot` (radians) kept below the front
 * chairs for the bottom pill, and `floor` of any spare height shown in front of the front row instead of all of it
 * above the drum. The camera position never moves (the floor bake needs
 * it): only the lens and the tilt change, and aim() still squares the wall slot to the camera for the HTML overlay.
 */
const V5_FIT = { h: 0.5, floor: 0.5, foot: 0.04, drum: [0, 10.75, -3.2] as const }
/**
 * The baked room's files (client/public/floor, round 3): the GLB carries the 2048 bright sheet and the city (skyline
 * panorama, data buildings); lite mode swaps in the 1k sheets.
 */
const BAKED_DIR = `${import.meta.env.BASE_URL ?? '/'}floor/`
const BAKED_FILES = { glb: 'lquid-room-r3.glb', full: { dark: 'room-dark.jpg', glow: 'room-glow.jpg' }, lite: { bright: 'room-bright-1k.jpg', dark: 'room-dark-1k.jpg', glow: 'room-glow-1k.jpg' } }
/**
 * The baked desk set: one kit (desk, drawer pedestal, monitor, keyboard, mouse, lamp, chair; its 2048 bright sheet is in
 * the GLB) cloned per desk, and room sheets re-rendered with exactly 10 desks on the floor (their contact shadows,
 * pools and reflections). Other desk counts keep the plain room sheets and put the kit's floor decal under each desk.
 * Lite mode uses the 1k copies of all of them.
 */
const KIT_FILES = { glb: 'lquid-desk-r3.glb', full: { dark: 'desk-dark.jpg', glow: 'desk-glow.jpg' }, lite: { bright: 'desk-bright-1k.jpg', dark: 'desk-dark-1k.jpg', glow: 'desk-glow-1k.jpg' } }
const D10_FILES = { full: { bright: 'room-d10-bright.jpg', dark: 'room-d10-dark.jpg', glow: 'room-d10-glow.jpg' }, lite: { bright: 'room-d10-bright-1k.jpg', dark: 'room-d10-dark-1k.jpg', glow: 'room-d10-glow-1k.jpg' } }
const D10_COUNT = 10
/**
 * v5 (the default; ?room=v5): the round-7 floor (final7 bake, manifest-r7b.json beside it, the realistic-skyline bake; round 7 = round 6 with wider desks and 3.5 x 0.9 m monitors; the const names keep R5_ from round 5): ONE GLB at the origin with the room, the
 * ten desks already standing in their slots (no desk plants, chairs facing the desks) and every live mesh (MON_i, UG_i, towers, drum, glass walls, city). Parts are found by name. Its two
 * bright sheets (room, desks) are in the GLB; the glow sheets load beside it. ONE look (no dark sheet, no d10 set, no
 * kit, no cloning, mirroring or decal). Lite mode swaps in the 1k copies of all four and frees the 2048 ones.
 */
const R5_FILES = { glb: 'lquid-floor-r7b.glb', glow: { room: 'room7-glow.jpg', desk: 'desks7-glow.jpg' }, lite: { room: 'room7-bright-1k.jpg', roomGlow: 'room7-glow-1k.jpg', desk: 'desks7-bright-1k.jpg', deskGlow: 'desks7-glow-1k.jpg' } }
/**
 * The round-5 desk slots (x, z), busiest first: front centre, left, right; middle centre, left, right; back inner left,
 * inner right, outer left, outer right. Ranked desk i stands at slot i (DESK_i, MON_i, UG_i); unused slots are hidden,
 * desks past ten have no slot (no furniture, no tag). Tag anchor (x, 1.83, z - 0.38) = ANCHOR() at the slot.
 */
const R5_SLOTS: readonly (readonly [number, number])[] = [[0, 0.9], [-5.0, 0.9], [5.0, 0.9], [0, -2.7], [-5.4, -2.7], [5.4, -2.7], [-2.75, -6.3], [2.75, -6.3], [-8.25, -6.3], [8.25, -6.3]] // round 7 (wider desks)
/**
 * Round 7 monitor MON_i: 3.5 x 0.9 m (3.889:1, UVs unchanged), centre (desk x, 1.42, desk z - 0.385). Measured from the GLB
 * when it loads (r5.mon), these are the fallback. `canvas` = the desk canvas width (1280 x 329: the same pixels per metre
 * as 1024 on round 6's 2.8 m screens). The desk tag sits `tag` m above the screen's top edge.
 */
const R5_MON = { w: 3.5, h: 0.9, cy: 1.42, z: -0.385, canvas: 1280, tag: 0.05 }
/** The far plane with the round-6 floor: its city backdrops' corners are about 1990 m out (the bake asks for at least 2100). */
const R5_FAR = 2100
/**
 * The round-5 towers: the window grid's light haze (its material colour; the facade is already hazed) and the roof
 * light per beaconTone (green #5cff98 when most of the tower's stocks are up, red #ff4d4d otherwise, dim: no data).
 */
/** Round 7: the sector code plates above the towers' columns (one mesh, one canvas, both towers): a soft green-white, readable but quiet. */
const R5_TLABEL = { cell: [256, 192] as const, color: '#c8f5d8', glow: '#5cff98', opacity: 0.8, fill: 0.9, order: 3 }
const R5_TOWER = { haze: 0.75, roof: { green: '#5cff98', red: '#ff4d4d', dim: '#55625b' } as Record<BeaconTone, string> }
/**
 * The round-5 drum (baked: rims, top cap and rods in SHELL, TICKER_rimled's LED lines as they are): the live strips go
 * on TICKER_outer (up items over the whole wall, r 3.0, 1.3 high) and TICKER_inner (down items, r 2.95, on an LED band
 * over its lower `band` share only, seen on the far side through the open bottom). Each strip is drawn by drawTickerFace
 * at the canvas height that keeps the type's shape on the drum (band height x TICKER.track / (2 pi r) px: no squeeze)
 * and wrapped with texture.repeat.x = (2 pi r / band height) / (canvas w / h), so the dots stay round; it scrolls with
 * offset.x at TICKER.speed (none under reduced motion). Above the inner band the texture clamps to the strip's top
 * row: `cap` px of it are painted dark metal.
 */
const R5_TICKER = { r: { outer: 3.0, inner: 2.95 }, ht: 1.3, band: 0.46, metal: '#0a120e', cap: 4 }
/**
 * The round-5 desk colour (UG_i, additive on the floor): the strategy's health on its current open trades (net open
 * P&L / cost, via setDeskTones + setDeskGlow; Jeremy, Dec 4, replaces 'follows the shown stock' for the glow only):
 * up #5cff98, down #ff4d4d, flat (nothing open) the same green, dim; the brightness comes from setDeskGlow. It eases to a new tone over about the
 * monitor's cross-fade (`ease` s; at once under reduced motion). `k` = the fallback brightness per tone (also the start value) until setDeskGlow gives the desk its own from healthGlow (0.65 .. 1.7 by the amount; nothing open 0.3), `lit` added while
 * the desk has opportunities; an event (potential buy, trade entry) adds `buy` / `deal` and blends the colour to green,
 * fully green from DESK_TONE.ev of its strength on (as the r3 desks), so the pulse always reads green.
 */
// round 6: the GLB's UG_i mask is already pre-scaled x0.65 (desk lights ~30% lower), so these app-side values are NOT scaled again
const R5_UG = { up: '#5cff98', down: '#ff4d4d', k: { up: 1, down: 1, flat: 0.55 } as Record<DeskTone, number>, lit: 0.1, buy: 0.9, deal: 1.4, ease: 0.1 }
/**
 * The round-6 glass walls (every GLASS_*: left, right, back): the bake has no glass look, and a plain alpha reads as open
 * air. A cheap fresnel term (as viewer/round6.html): almost clear facing the glass (alpha `face`), a faint cool tint
 * building to `edge` at grazing angles, no depth write, drawn after the room (the GLB has no normals: computed on load).
 */
const R5_GLASS = { tint: '#c9ddd3', face: 0.04, edge: 0.36, power: 3, k: 0.35, order: 10 }
const R5_GLASS_VS = 'varying vec3 vN; varying vec3 vV; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }'
const R5_GLASS_FS = 'uniform vec3 uTint; uniform vec4 uA; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uA.z); gl_FragColor = vec4(uTint * uA.w, uA.x + uA.y * f); }'
/** The decal's warm pool strength (its B channel is normalised; at full strength it washes the whole floor in front). */
const DECAL_WARM = 0.2
/**
 * A baked desk's green (uDeskK on its kit and floor decal; 1 = as baked): subtle at rest, a little more while it has
 * opportunities, a short pulse for a new potential buy, a stronger one for a trade entry. `under` = the underglow
 * strip's resting brightness (of its baked colour).
 */
const KIT_GLOW = { rest: 0.8, lit: 0.25, buy: 3, deal: 5.5, under: 0.45 }
/**
 * The desk's resting tone (item 4, from its strategy's open P&L): the colour of its desk green, underglow strip and
 * LED line at rest. flat (nothing open) = as before; up = the same green, a touch brighter; down = a soft red at about
 * the same quiet strength. `rest`/`under` are added to KIT_GLOW.rest / .under. An event (potential buy, trade entry)
 * blends the colour back to green: fully green from `ev` of the pulse's strength on, so the pulse always reads green.
 */
const DESK_TONE = {
  down: '#ff6262', rest: { up: 0.1, down: 0.1, flat: 0 }, under: { up: 0.08, down: 0.12, flat: 0 }, ev: 0.3,
} as const
/**
 * The baked shell's mixing shader: base = mix(dark, bright, uDay); the green glow mask (R: the side ceiling strips, aisle and
 * pillar lines; G: the wall display) is tinted and screen-blended on top. Everything is in display values and written
 * straight out (no tone mapping, no colour space conversion): what the bake shows is what ships.
 */
/**
 * Display-space brightness for the baked sheets at day = 1 (identity at day = 0, so the dark look and ?roomDay stay as
 * baked): a gentle lift of the mid and dark values (pow) and a small gain. Not tone mapping: the sheets stay display values.
 */
const BAKED_LIFT = { pow: 0.85, gain: 1.1 }
/**
 * The floor's share of the glow mask (R: strip, aisle and pillar light, G: the wall's green): the floor bake carries a broad
 * soft pool and streaks that, screen-blended at full strength, wash the whole front floor green (the haze).
 */
const FLOOR_GLOW = { r: 0.45, g: 0.3 } // round 7: g halved 0.6 -> 0.3 (Jeremy: the wall display's green rectangle on the floor 'more subtle'; floor only: the wall, pillars and the R channel are unchanged)
/**
 * The green inlay lines along the aisles (z = -4.1 and -0.9) stop at this |x| (both modes): at full length (±11) they ran
 * out past the desks and under the side rails as stray green lines. ±6.4 ends them behind the outer front desks (both fits).
 */
const AISLE = { half: 6.4, z: [-4.1, -0.9] }
/**
 * The ceiling ticker (market-state item 1; it replaces the concentric ceiling rings): an open cylinder hanging level
 * under the ring's place on two thin rods. Outside face = items that are up (green), inside face (seen on the far side
 * through the open bottom) = items that are down (red). `r`, `y0`..`y1` = radius and height; `track` = canvas pixels
 * once round the cylinder (so the type keeps its shape: `cond` squeezes it to the face's pixel ratio); `speed` = turns
 * per second (round 7: 0.028, 4x the old 0.007, so an item crosses the front face in about 8-15 s; none under reduced motion). The round-3.1 bake has a plain flat ceiling there (y 10.8; no ring,
 * coffer or cove), so nothing is patched at runtime. `z`: the drum sits 1.1 in front of the old ring's centre so its far
 * side stays in front of the back wall (z -9.66). `y1` sits just under the ceiling so the drum's far bottom edge clears the wall's green frame at the TV fit. `inside`: the inside face's type (seen about twice
 * as far, on the far side): font size (share of `h`), letter spacing, glow blur and a sharper mip (bias).
 */
const TICKER = { r: 4.4, z: -5.1, y0: 9.45, y1: 10.55, rodTop: 11.45, track: 4096, h: 128, speed: 0.028, inside: { size: 0.64, spacing: '-2px', blur: 5, bias: -0.6 } }
/**
 * v5 (?room=v5): a taller, solid drum at the same place (r, z, rods, scroll speed as TICKER). Outside: an opaque
 * cylinder with the up items, never see-through. Inside: a separate cylinder `gap` inside it (inward normals, u
 * flipped) with the down items on a red LED band over its lower `band` share only (the floor camera sees only the
 * lower far inner wall, through the open bottom), plain dark metal above; a dark cap closes the top, a green ring
 * closes the bottom gap between the two, and green rim rings run round the outside top and bottom edge.
 * Height: the approved ~1.9x (2.09) does not fit: the far bottom edge (z = -9.5, seen through the open bottom) must
 * stay above the wall frame's top (y 8.58 at z -8.4) as seen from the camera (0, 6.9, 10.8): along that line the far
 * edge may come down to y 8.68, so y0 = 8.8 keeps a small margin (2.09 under y1 would put it at 8.65 -> 8.555 on the
 * wall plane, over the frame). y1 = 10.74 sits just under the flat ceiling (10.8). Height 1.94, about 1.76x.
 * `h` = the outside canvas height (taller drum, taller strip, same type shape).
 */
const TICKER_V5 = { y0: 8.8, y1: 10.74, h: 192, gap: 0.06, band: 0.46, inH: 128, rim: { w: 0.05, out: 0.012, color: '#5cff98' }, metal: '#0a120e' }
/**
 * The city's data windows (market-state item 2, round-3 bake): 8 data buildings (L1..L4, R1..R4) each carry a mesh
 * SKY_WIN_<id> of window quads ("slots") whose UVs all point at the centre of one texel of a 32x8 grid: slot i
 * (row-major from the top-left) of building b (L1..L4 = rows 0..3, R1..R4 = rows 4..7).
 * Small offices (market-state skyline pass): each slot quad gets a second attribute aCell (0..1 across the quad, from
 * its own four corners, at load) and the SKY_WIN material draws it as a grid of SKY.cells small offices with
 * mullions. The shared DataTexture is 8x wider (texel (i * 8 + cell, b)): one market item lights ONE small office
 * (green up, red down, a step dimmer and less saturated than the wall; flat a dim neutral lit office), the sector's
 * stocks past the slot count (skylineBuildings' extra, up to 2 per slot) their own offices in the same slots; every other
 * office is an unlit pane (alpha 0 in the texture), a hair of variation each. Far away (cells under ~2 px) the grid
 * fades to its average so it never shimmers.
 * skylineBuildings (SKY_CITY) says which sector each building shows and which stock each slot. Beacons are item 3;
 * the panorama stays as exported.
 */
const SKY = {
  win: 'SKY_WIN_',
  colors: { up: '#5cff98', down: '#ff6b6b', flat: '#3a4440', unused: '#000000' }, // unused: alpha 0 = an unlit office (drawn by the shader)
  /** Small offices per slot quad (x across, y up; a slot is ~0.8 x 0.55 m, so an office ~0.2 x 0.27 m). */
  cells: { x: 4, y: 2 },
  /** The lit (up/down) tiles sit a step below the wall panel: display value x gain, pulled toward grey by 1 - sat. */
  lit: { gain: 0.72, sat: 0.85 },
  /**
   * The data buildings' shared facade (exported SKY_FACADE, all SKY_BLDG_*): its texture (big random warm/cool tiles)
   * is no longer sampled; the material draws a dense grid of small dim unlit offices from its UVs instead (the bake's
   * facade UVs are metric: 1 u = 12 m, 1 v = 24 m), the same office size as the data slots so the gaps between slots
   * read as more offices, with a very sparse dim warm/cool lit one. No data on the facade. Panorama, glass, wall untouched.
   */
  facadeMat: 'SKY_FACADE', facadeUv: [12, 24], office: [0.21, 0.275],
} as const
/** The window texel colours (display values, 0..255) per tone: SKY.colors, with up/down dimmed/desaturated by SKY.lit. */
const SKY_RGB = Object.fromEntries(Object.entries(SKY.colors).map(([k, hex]) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  if (k !== 'up' && k !== 'down') return [k, c]
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return [k, c.map((v) => Math.round(SKY.lit.gain * (y + SKY.lit.sat * (v - y))))]
})) as Record<keyof typeof SKY.colors, number[]>
/** Office tones shared by the slots and the facade (linear): unlit pane, its frame/slab, and the facade's rare lit ones. */
const SKY_GLSL_COMMON = /* glsl */ `
float skyHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
const vec3 SKY_PANE = vec3(0.0072, 0.0098, 0.0094);
const vec3 SKY_FRAME = vec3(0.0016, 0.0020, 0.0020);
// glass mask of one office cell: f = position in the cell (0..1), fr = frame share per side, w = fwidth of the cell coords
float skyGlass(vec2 f, vec2 fr, vec2 w) {
  vec2 a = smoothstep(fr - w * 0.5, fr + w * 0.5, f) * (1.0 - smoothstep(1.0 - fr - w * 0.5, 1.0 - fr + w * 0.5, f));
  return a.x * a.y;
}
`
/** SKY_WIN: the slot quad as SKY.cells small offices; the data texel per office (alpha 0 = unlit pane). */
const SKY_WIN_FRAG = /* glsl */ `
{
  const vec2 CN = vec2(${SKY.cells.x}.0, ${SKY.cells.y}.0);
  vec2 g = vCell * CN, w = fwidth(g);
  vec2 id = clamp(floor(g), vec2(0.0), CN - 1.0), f = g - id;
  float slot = floor(vMapUv.x * ${SKY_WINDOWS}.0);
  vec4 tc = texture2D(map, vec2((slot * CN.x * CN.y + id.x + id.y * CN.x + 0.5) / ${SKY_WINDOWS * SKY.cells.x * SKY.cells.y}.0, vMapUv.y));
  float h = skyHash(vec2(slot * 8.0 + id.x + id.y * 4.0, vMapUv.y * 61.0));
  vec3 pane = SKY_PANE * (fract(h * 7.0) < 0.14 ? 0.45 : 0.7 + 0.6 * h) * (0.85 + 0.3 * f.y);
  vec3 lit = tc.rgb * (0.88 + 0.18 * f.y);
  vec3 cell = mix(pane, lit, tc.a);
  vec2 fr = vec2(0.13, 0.17);
  float gm = skyGlass(f, fr, w);
  vec3 col = mix(SKY_FRAME, cell, gm);
  float far = smoothstep(0.35, 0.9, max(w.x, w.y));
  diffuseColor.rgb *= mix(col, mix(SKY_FRAME, cell, (1.0 - 2.0 * fr.x) * (1.0 - 2.0 * fr.y)), far);
}
`
/** SKY_FACADE: a dense grid of small dim unlit offices from the metric facade UVs; a rare dim warm/cool lit one. */
const SKY_FACADE_FRAG = /* glsl */ `
{
  vec2 g = vMapUv * vec2(${SKY.facadeUv[0] / SKY.office[0]}, ${SKY.facadeUv[1] / SKY.office[1]}), w = fwidth(g);
  vec2 id = floor(g), f = fract(g);
  float h = skyHash(id), h2 = skyHash(id + 17.3);
  vec3 pane = SKY_PANE * (h2 < 0.14 ? 0.45 : 0.7 + 0.6 * h) * (0.85 + 0.3 * (1.0 - f.y));
  vec3 lamp = h2 < 0.5 ? vec3(0.10, 0.055, 0.02) : vec3(0.03, 0.045, 0.065);
  vec3 cell = h < 0.010 ? lamp : pane;
  // a structural pier every 6 offices, a heavier slab every 4 floors
  vec2 fr = vec2(mod(id.x, 6.0) < 0.5 ? 0.3 : 0.13, mod(id.y, 4.0) < 0.5 ? 0.3 : 0.17);
  float gm = skyGlass(f, fr, w);
  vec3 col = mix(SKY_FRAME, cell, gm);
  float far = smoothstep(0.35, 0.9, max(w.x, w.y));
  diffuseColor.rgb *= mix(col, mix(SKY_FRAME, SKY_PANE, (1.0 - 2.0 * fr.x) * (1.0 - 2.0 * fr.y)), far);
}
`
/** Patch a MeshBasicMaterial's map step with `frag` (the map stays bound for its UVs; `cell`: also pass aCell). */
function skyPatch(m: THREE.MeshBasicMaterial, key: string, frag: string, cell: boolean) {
  m.onBeforeCompile = (sh) => {
    if (cell) sh.vertexShader = 'attribute vec2 aCell;\nvarying vec2 vCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvCell = aCell;')
    sh.fragmentShader = (cell ? 'varying vec2 vCell;\n' : '') + SKY_GLSL_COMMON + sh.fragmentShader.replace('#include <map_fragment>', frag)
  }
  m.customProgramCacheKey = () => key
  m.needsUpdate = true
}
/**
 * aCell for a slot mesh: per quad (4 own vertices, 2 triangles) 0..1 across its width (along its bottom edge) and up
 * its height (world y), from its corners. False (left as is) if the mesh isn't made of separate quads.
 */
function skyCells(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position'), n = p.count
  if (!p || n % 4 || (geo.index && geo.index.count !== (n / 4) * 6)) return false
  const a = new Float32Array(n * 2), v = [0, 1, 2, 3].map(() => new THREE.Vector3())
  for (let q = 0; q < n; q += 4) {
    v.forEach((x, k) => x.fromBufferAttribute(p, q + k))
    const ys = v.map((x) => x.y), y0 = Math.min(...ys), y1 = Math.max(...ys)
    const lo = v.filter((x) => x.y < (y0 + y1) / 2), dir = lo.length === 2 ? lo[1].clone().sub(lo[0]).setY(0).normalize() : null
    if (!dir || y1 - y0 < 1e-4) return false
    const t = v.map((x) => x.dot(dir)), t0 = Math.min(...t), t1 = Math.max(...t)
    v.forEach((x, k) => { a[(q + k) * 2] = (t[k] - t0) / (t1 - t0 || 1); a[(q + k) * 2 + 1] = (x.y - y0) / (y1 - y0) })
  }
  geo.setAttribute('aCell', new THREE.BufferAttribute(a, 2))
  return true
}
/**
 * The offices (0..7) a slot's items light, in order (slot i of building b): a fixed shuffle per slot (integer hash),
 * so the lit offices scatter with no diagonal pattern. [0] = the slot's own stock, [1..] = its extra stocks.
 */
const skyCells8 = (b: number, i: number) => {
  const c = Array.from({ length: SKY.cells.x * SKY.cells.y }, (_, k) => k)
  let h = (Math.imul(b + 1, 0x9e3779b1) ^ Math.imul(i + 7, 0x85ebca6b)) >>> 0
  for (let k = c.length - 1; k > 0; k--) { h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0; const j = h % (k + 1); [c[k], c[j]] = [c[j], c[k]] }
  return c
}
/**
 * The rooftop beacons (market-state item 3): one SKY_BEACON_<id> light per data building (exported unlit material
 * SKY_BEACON, shared). Each mesh gets its own clone, coloured by skylineBuildings' beacon (green: more than half of
 * the sector's tracked stocks up; red otherwise; dim: no data) and blinked aircraft-style by scaling that colour
 * once a frame: a slow 2.4 s cycle, a short bright flash then a long low glow, each building a little offset. Dim
 * beacons stay steady. Under reduced motion every beacon holds a steady mid intensity. No lights, no textures.
 */
const BEACON = {
  prefix: 'SKY_BEACON_',
  colors: { green: '#5cff98', red: '#ff6b6b', dim: '#55625b' } as Record<BeaconTone, string>,
  period: 2.4, offset: 0.13, low: 0.14, still: 0.7, dimK: 0.8,
} as const
const BAKED_VS = 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
const BAKED_FS = `uniform sampler2D tBright, tDark, tGlow; uniform float uDay, uRingK, uWallK, uDeskK, uGlowR, uGlowG; uniform vec3 uRing, uWall, uDesk; varying vec2 vUv; varying vec3 vW;
  #ifdef FLOOR
  uniform vec3 uDeskP[${D10_COUNT}], uTone; // per desk: x, z, its red weight (item 4); the red tone
  #endif
  void main(){
    vec3 base = mix(texture2D(tDark, vUv).rgb, texture2D(tBright, vUv).rgb, uDay), m = texture2D(tGlow, vUv).rgb, dc = uDesk;
    #ifdef FLOOR
    // the 10-desk floor's baked desk pools: each takes its nearest desk's resting tone (soft blend between neighbours)
    float ws = 1e-4, wr = 0.0;
    for (int i = 0; i < ${D10_COUNT}; i++) { vec2 q = (vW.xz - uDeskP[i].xy) * vec2(0.55, 1.0); float w = exp(-dot(q, q) * 1.6); ws += w; wr += w * uDeskP[i].z; }
    dc = mix(uDesk, uTone, wr / ws);
    #endif
    #ifdef FLOOR
    m.r *= 1.0 - smoothstep(${AISLE.half.toFixed(2)}, ${(AISLE.half + 0.4).toFixed(2)}, abs(vW.x)) * (1.0 - smoothstep(0.08, 0.2, min(abs(vW.z - (${AISLE.z[0].toFixed(2)})), abs(vW.z - (${AISLE.z[1].toFixed(2)}))))); // the aisle lines end with the EMIS lines
    #endif
    base = min(vec3(1.0), pow(base, vec3(mix(1.0, ${BAKED_LIFT.pow.toFixed(2)}, uDay))) * mix(1.0, ${BAKED_LIFT.gain.toFixed(2)}, uDay));
    vec3 g = clamp(m.r * uRing * uRingK * uGlowR + m.g * uWall * uWallK * uGlowG + m.b * dc * uDeskK, 0.0, 1.0);
    gl_FragColor = vec4(1.0 - (1.0 - base) * (1.0 - g), 1.0);
  }`
/**
 * The desk's floor decal: R = shadow multiplier, G = the desk's green (pulses with uDeskK), B = the lamp's warm pool.
 * Blended as floor * alpha + rgb (alpha = the shadow), fading out toward the decal's edges. Desk counts other than 10
 * show it whole; on the 10-desk floor (which already holds the shadows and pools) it shows only during an event, as
 * glow only: the green above the desk's resting level (uGlowOnly = 1, uRestK = that level).
 */
const DECAL_FS = `uniform sampler2D tDecal; uniform float uDeskK, uRestK, uShadow, uGlowOnly; uniform vec3 uDesk, uWarm; varying vec2 vUv;
  void main(){
    vec3 d = texture2D(tDecal, vUv).rgb; vec2 e = smoothstep(0.0, 0.2, vUv) * smoothstep(0.0, 0.2, 1.0 - vUv); float k = e.x * e.y, base = 1.0 - uGlowOnly;
    gl_FragColor = vec4((d.g * uDesk * max(0.0, uDeskK - uGlowOnly * uRestK) + d.b * uWarm * base) * k, mix(1.0, d.r, uShadow * k * base));
  }`

/**
 * A ticker face: its canvas strip wrapped round the cylinder `uRep` times, scrolled by `uOff` (turns; no canvas redraw
 * per frame), mirrored on the inside face (read from within), shaded toward the silhouette so it reads as a drum.
 * Display values straight out, like the baked room (no tone mapping, no fog).
 */
const TICKER_VS = 'varying vec2 vUv; varying float vShade; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelMatrix) * normal); vShade = abs(dot(n, normalize(cameraPosition - w.xyz))); gl_Position = projectionMatrix * viewMatrix * w; }'
const TICKER_FS = `uniform sampler2D tMap; uniform float uRep, uOff, uDir, uBias; varying vec2 vUv; varying float vShade;
  void main(){ vec3 c = texture2D(tMap, vec2((uDir * vUv.x + uOff) * uRep, vUv.y), uBias).rgb; gl_FragColor = vec4(c * (0.45 + 0.55 * vShade), 1.0); }`
/** v5 inner face: the strip over the lower uBand of the wall only, plain dark metal (uMetal) above. */
const TICKER_BAND_FS = `uniform sampler2D tMap; uniform float uRep, uOff, uDir, uBias, uBand; uniform vec3 uMetal; varying vec2 vUv; varying float vShade;
  void main(){ float v = vUv.y / uBand; vec3 t = texture2D(tMap, vec2((uDir * vUv.x + uOff) * uRep, clamp(v, 0.0, 1.0)), uBias).rgb;
    gl_FragColor = vec4(mix(t, uMetal, step(1.0, v)) * (0.45 + 0.55 * vShade), 1.0); }`
/**
 * Draw one ticker face (only when its items change): dark band, green rims (both faces; the rough-state red rim is a
 * later item), the items in their colours with a soft glow of their own, dots between them. The strip repeats to fill
 * the canvas; the canvas is 2048 wide (twice round) unless the items need 4096 (once round). Returns the repeat count.
 */
interface FaceDims { r: number; ht: number; h: number }
export function drawTickerFace(c: HTMLCanvasElement, items: TickerItem[], inside: boolean, dims: FaceDims = { r: TICKER.r, ht: TICKER.y1 - TICKER.y0, h: TICKER.h }): number {
  const H = dims.h, cond = (H / dims.ht) / (TICKER.track / (2 * Math.PI * dims.r)) // keep the type's shape on the drum (v5: its own size)
  // the inside face is seen on the far side (about twice as far): bigger, slightly tighter type with less glow keeps it crisp
  const font = `700 ${Math.round(H * (inside ? TICKER.inside.size : 0.52))}px Inter, system-ui, sans-serif`, gap = H * 1.0, spacing = inside ? TICKER.inside.spacing : '0px'
  const probe = (c.getContext('2d')!); probe.font = font; probe.letterSpacing = spacing
  let list = items.slice(), k = cond, widths = list.map((i) => probe.measureText(i.text).width)
  const len = () => widths.reduce((a, w) => a + w + gap, 0) * k
  if (len() > TICKER.track) k = Math.max(cond * 0.7, (cond * TICKER.track) / len()) // squeeze a long list a little
  while (list.length > 1 && len() > TICKER.track) { list = list.slice(0, -1); widths = widths.slice(0, -1) } // then drop the last items
  const L = len(), W = L > TICKER.track / 2 ? TICKER.track : TICKER.track / 2
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
  const x = c.getContext('2d')!
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#06100b'); bg.addColorStop(0.5, '#0a1610'); bg.addColorStop(1, '#06100b')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  x.fillStyle = '#5cff98'; x.shadowColor = 'rgba(92,255,152,0.8)'; x.shadowBlur = 6; x.fillRect(0, 0, W, 4); x.fillRect(0, H - 4, W, 4) // rims
  x.shadowBlur = 0
  if (list.length) {
    const n = Math.max(1, Math.floor(W / L)), extra = (W - n * L) / (n * list.length) // spread the spare room into the gaps (seamless wrap)
    const col: Record<TickerTone, [string, string]> = { up: ['#8dffb8', 'rgba(92,255,152,0.55)'], down: ['#ff7f7f', 'rgba(255,90,90,0.5)'], flat: ['#a3b5aa', 'rgba(0,0,0,0)'] }
    x.font = font; x.letterSpacing = spacing; x.textBaseline = 'middle'; x.textAlign = 'left'
    let px = 0
    for (let r = 0; r < n; r++) list.forEach((it, i) => {
      x.save(); x.translate(px, H / 2 + 2); x.scale(k, 1)
      const [ink, glow] = col[it.tone]
      x.fillStyle = ink; x.shadowColor = glow; x.shadowBlur = inside ? TICKER.inside.blur : 10; x.fillText(it.text, gap / 2, 0)
      x.shadowBlur = 0; x.fillStyle = inside ? 'rgba(255,127,127,0.45)' : 'rgba(141,255,184,0.45)'; x.beginPath(); x.arc(widths[i] + gap + extra / (2 * k), 0, H * 0.045, 0, Math.PI * 2); x.fill()
      x.restore(); px += (widths[i] + gap) * k + extra
    })
  }
  return TICKER.track / W
}

export interface Rect { left: number; top: number; width: number; height: number }
export interface Projected { wall: Rect; desks: Record<string, { x: number; y: number; s: number; w: number }>; ring: { x: number; y: number }; sides?: { wait: { x: number; y: number }[]; trades: { x: number; y: number }[]; band?: Rect; arc?: { ox: number; oy: number; f: number; c: [number, number]; r: number; y0: number; y1: number; a0: number; a1: number; eye: number; path?: [number, number][]; fade?: { u0: number; u1: number; w: number; l: number; r: number } }; ribbon?: { x: number; y: number }[]; console?: { x: number; y: number }[]; cyl?: import('./curve').CylView }; screens?: Record<string, { x: number; y: number }[]> }

/** The ceiling ring's centre (above the back row, in front of the wall). */
const BASIN = new THREE.Vector3(0, 0, -6.2)
const RING_Y = 10.4, RING_R = 3.0, CEIL = RING_Y + 0.4
const WALL = { cx: 0, cy: 5.7, z: -8.4, w: 21.6, h: 5.4 }
/** Half the room's width (the side glass walls). */
const RX = 14.6
/** A low camera near the floor, looking across the desks toward the wall (as in the reference). */
const CAM = new THREE.Vector3(0, 6.9, 10.8), LOOK = new THREE.Vector3(0, 1.8, -4)
const GREEN = new THREE.Color('#3ED67A')
/** One desk (local units, before the row scale): front-edge width, depth, top height, top thickness, front chamfer. */
const DESK = { W: 3.7, D: 1.4, H: 0.8, T: 0.12, C: 0.42 }
/**
 * The desk monitor: width, height, gap above the desk top, distance behind the desk centre (toward the wall), and the
 * slim LED readout strip along its bottom (the strategy's name and count).
 */
const MON = { W: 2.8, H: 0.72, lift: 0.05, z: -0.38, strip: 0.21 }
/** Where a desk's ticker pill sits (just above the monitor) and its event glow aims (local units). */
const ANCHOR = () => new THREE.Vector3(0, DESK.H + MON.lift + MON.strip + MON.H + 0.05, MON.z)
const TARGET = () => new THREE.Vector3(0, DESK.H + 0.05, 0.2)
/** The desk top's outline seen from above (x, z; the room side is +z), chamfered at the front corners. */
function deskOutline(inset = 0): [number, number][] {
  const w = DESK.W / 2 - inset, d = DESK.D / 2 - inset, c = DESK.C
  return [[-w, -d], [w, -d], [w, d - c], [w - c, d], [-w + c, d], [-w, d - c]]
}
/** A faint, tight green pool for the floor around a desk base, following the desk's outline (events scale it up). */
function deskGlowTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256
  const x = c.getContext('2d')!, pw = DESK.W + 1.8, pd = DESK.D + 1.8
  const P = (p: [number, number]) => [(p[0] / pw + 0.5) * 512, (p[1] / pd + 0.5) * 256] as const
  const path = (pts: [number, number][]) => { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...P(p)) : x.moveTo(...P(p)))); x.closePath() }
  x.filter = 'blur(14px)'; x.fillStyle = 'rgba(62,214,122,0.7)'; path(deskOutline(-0.07)); x.fill()
  x.filter = 'blur(5px)'; x.strokeStyle = 'rgba(120,255,170,0.9)'; x.lineWidth = 8; path(deskOutline(-0.03)); x.stroke()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
/**
 * The wall screen's neon frame glow: a soft green band around the frame line (transparent inside, so nothing shows
 * through the screen). The plane it maps onto is the screen plus `m` on every side.
 */
function frameGlowTex(w: number, h: number, m: number) {
  const W = 1024, H = Math.round(1024 * ((h + 2 * m) / (w + 2 * m))), sx = W / (w + 2 * m), sy = H / (h + 2 * m)
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d')!, fx = m * sx, fy = m * sy, fw = w * sx, fh = h * sy
  x.filter = 'blur(14px)'; x.strokeStyle = 'rgba(62,214,122,0.7)'; x.lineWidth = 26; x.strokeRect(fx, fy, fw, fh)
  x.filter = 'blur(4px)'; x.strokeStyle = 'rgba(92,255,152,0.85)'; x.lineWidth = 8; x.strokeRect(fx, fy, fw, fh)
  x.filter = 'none'; x.globalCompositeOperation = 'destination-out'; x.fillRect(fx + 2, fy + 2, fw - 4, fh - 4) // keep the screen itself clear
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
/** The wall frame's reflection on the polished floor: green streaks fading toward the room (cheap; works in lite mode too). */
function floorReflTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256
  const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, 'rgba(62,214,122,0.55)'); g.addColorStop(0.35, 'rgba(46,190,100,0.18)'); g.addColorStop(1, 'rgba(20,90,45,0)')
  x.fillStyle = g; x.filter = 'blur(10px)'; x.fillRect(24, 0, 464, 256)
  x.filter = 'blur(4px)'; for (const px of [30, 482]) { const v = x.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(141,255,184,0.9)'); v.addColorStop(1, 'rgba(62,214,122,0)'); x.fillStyle = v; x.fillRect(px - 4, 0, 8, 256) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
/** A short, faint vertical amber fade (brightest at the top), for the light just under the desk top's front lip. */
function lipTex() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64
  const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 64)
  g.addColorStop(0, 'rgba(255,196,120,0.8)'); g.addColorStop(0.2, 'rgba(255,170,90,0.25)'); g.addColorStop(0.6, 'rgba(255,150,70,0)')
  x.fillStyle = g; x.fillRect(0, 0, 4, 64)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

/**
 * The reflection environment: a near-black room with a few bright soft panels (the green-white market wall ahead, the
 * ceiling ring and strips, warm downlights, a soft key above the viewer, dim city glass at the back and sides). Glossy
 * surfaces then show crisp highlights on deep black instead of the uniform grey of a bright studio room. Built once
 * into a PMREM; no runtime cost.
 */
function darkEnv() {
  const s = new THREE.Scene()
  const room = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 34), new THREE.MeshBasicMaterial({ color: '#020302', side: THREE.BackSide }))
  room.position.y = 6; s.add(room)
  const panel = (w: number, h: number, hex: string, k: number, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide }))
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); s.add(m)
  }
  panel(16, 4.5, '#7fe0a4', 2.2, 0, 5.5, -16.5) // the market wall
  panel(30, 6, '#3a3a2c', 1.0, 0, 3, -16.8) // the city glass behind it (dim, warm)
  for (const x of [-16.8, 16.8]) panel(26, 6, '#2c3328', 0.8, x, 3, 0, 0, Math.PI / 2) // side glass
  panel(9, 9, '#b8ffcc', 0.9, 0, 12.9, -4, Math.PI / 2) // the ceiling ring (soft disc)
  for (const x of [-9, 9]) panel(0.6, 24, '#c8ffd8', 3, x, 12.9, 0, Math.PI / 2) // ceiling light strips
  for (let i = 0; i < 6; i++) panel(1.2, 0.6, '#ffd6a0', 6, (i - 2.5) * 3.2, 12.9, -12, Math.PI / 2) // warm downlights
  panel(12, 4, '#fff1de', 2.6, 0, 12.9, 10, Math.PI / 2) // a soft key above the viewer: the clear streak on glossy tops
  return s
}
function radialTex(stops: [number, string][], size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size
  const x = c.getContext('2d')!, g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [o, col] of stops) g.addColorStop(o, col)
  x.fillStyle = g; x.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
function cityTex(seed: number) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512
  const x = c.getContext('2d')!
  const sky = x.createLinearGradient(0, 0, 0, 512); sky.addColorStop(0, '#040706'); sky.addColorStop(0.6, '#0b1410'); sky.addColorStop(1, '#14201a')
  x.fillStyle = sky; x.fillRect(0, 0, 256, 512)
  let r = seed * 9301 + 49297
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280)
  for (let b = 0; b < 14; b++) {
    const bw = 22 + rnd() * 50, bx = rnd() * 256 - 10, top = 120 + rnd() * 260
    x.fillStyle = `rgb(${10 + rnd() * 8},${14 + rnd() * 8},${12 + rnd() * 8})`; x.fillRect(bx, top, bw, 512 - top)
    for (let wy = top + 6; wy < 500; wy += 9) for (let wx = bx + 4; wx < bx + bw - 4; wx += 7) {
      if (rnd() < 0.42) { const warm = rnd() < 0.7; x.fillStyle = warm ? `rgba(255,${200 + rnd() * 40},${140 + rnd() * 40},${0.35 + rnd() * 0.5})` : `rgba(${170 + rnd() * 50},255,${190 + rnd() * 40},${0.25 + rnd() * 0.4})`; x.fillRect(wx, wy, 3, 4) }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

/** A baked desk: its kit clone and the per-desk parts that pulse (the kit's desk green, the underglow strip, the decal). */
interface DeskKit { root: THREE.Object3D; k: { value: number }; rest: { value: number }; col: { value: THREE.Color }; under: THREE.MeshBasicMaterial; decal: THREE.Mesh | null; slots: THREE.Object3D[]; mats: THREE.Material[] }
interface Desk {
  id: string; g: THREE.Group; glow: THREE.Mesh | null; led: THREE.MeshBasicMaterial | null; kit: DeskKit | null; screens: THREE.Mesh[]; canv: HTMLCanvasElement[]; tex: THREE.CanvasTexture[]
  anchor: THREE.Vector3; lit: number; flash: number; deal: number; target: THREE.Vector3; tone: DeskTone
  /** v5 round-5 floor: its slot (DESK_i, MON_i, UG_i), -1 when it has none (past ten desks; flag off: always -1) */
  slot: number
}
/** The loaded desk kit, shared by every desk: the GLB scene and the uniforms all desk materials share with the room. */
interface Kit { scene: THREE.Object3D; u: Record<string, THREE.IUniform>; decal: THREE.Texture | null; under: THREE.Color; tex: THREE.Texture[] }
type RoomSet = 'room' | 'room-lite' | 'd10' | 'd10-lite'

export class FloorScene {
  static supported() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
  }
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam: THREE.PerspectiveCamera
  private clock = new THREE.Clock()
  private desks = new Map<string, Desk>()
  private deskOrder: string[] = []
  private mirror: Reflector | null = null
  private floorMat: THREE.MeshStandardMaterial | null = null
  private inset = 1
  private needH = 0
  private needV = 0
  private top = 0
  private bot = 0
  frames = 0
  /** The baked room, once loaded (null: loading, off, or failed and replaced by the procedural room). */
  private baked: {
    root: THREE.Object3D; mat: THREE.ShaderMaterial; floor: THREE.ShaderMaterial; slot: THREE.Object3D | null; panels: { m: THREE.MeshBasicMaterial; base: THREE.Color }[]; tex: THREE.Texture[]
    /** the room sheets shown (set) and asked for (want); r1Bright = the plain room's bright sheet from the GLB, kept for switching back */
    set: RoomSet; want: RoomSet; r1Bright: THREE.Texture | null
  } | null = null
  /**
   * v5: the round-5 floor once loaded (null: loading, flag off, or failed and replaced by the procedural room). room /
   * desk = the two mixing materials (one look; tBright and tDark share one uniform), slot = WALL_SLOT, desks / mons / ugs
   * = DESK_i / MON_i / UG_i by slot, tex = the sheets it owns (freed on the lite swap and on dispose).
   */
  private r5: {
    root: THREE.Object3D; room: THREE.ShaderMaterial; desk: THREE.ShaderMaterial; slot: THREE.Object3D | null
    desks: (THREE.Object3D | undefined)[]; mons: (THREE.Mesh | undefined)[]; ugs: (THREE.Mesh | undefined)[]; tex: THREE.Texture[]; lite: boolean
    /** each DESK_i's world box (the fit measures the real furniture) */
    boxes: (THREE.Box3 | null)[]
    /** each slot's (x, z) read from its MON_i in the GLB (screen centre at desk z - 0.385), so a new bake's layout drops in; R5_SLOTS when missing */
    spots: ([number, number] | null)[]
    /** the drum's top front rim for the fit, from TICKER_outer's box (+0.4 m headroom); V5_FIT.drum when missing */
    drum: THREE.Vector3 | null
    /** MON_i's measured size (world m) and top edge height, from the first monitor in the GLB; R5_MON when missing */
    mon: { w: number; h: number; top: number } | null
  } | null = null
  /** v5: the round-5 drum's two live strips (TICKER_outer: up, TICKER_inner: down) and the items last drawn. */
  private r5Tick: { key: string; items: TickerItems; faces: { tex: THREE.CanvasTexture; canvas: HTMLCanvasElement; inside: boolean; dims: FaceDims }[] } = { key: '', items: { up: [], down: [] }, faces: [] }
  /** v5: each slot's underglow colour and brightness as they ease (linear), and the two tone colours. */
  private ugCol = R5_SLOTS.map(() => new THREE.Color(R5_UG.up))
  private ugK = R5_SLOTS.map(() => R5_UG.k.flat)
  private ugUp = new THREE.Color(R5_UG.up)
  private ugDown = new THREE.Color(R5_UG.down)
  /** The baked desk kit once loaded; kitFailed: the desks are procedural (the kit or the room could not load). */
  private kit: Kit | null = null
  private kitFailed = false
  /** Resolves once the first non-empty desk list arrives (the desk count picks the first room sheets). */
  private desksSeen: () => void = () => {}
  private desksKnown = new Promise<void>((r) => (this.desksSeen = r))
  private disposed = false
  /** The ceiling ticker: its two faces (outside up, inside down), their canvases, and the items last drawn. */
  private ticker: { root: THREE.Group; faces: { mat: THREE.ShaderMaterial; tex: THREE.CanvasTexture; canvas: HTMLCanvasElement; dims?: FaceDims }[]; key: string; items: TickerItems } | null = null
  /**
   * The city's data windows: one shared (32 x 8 offices) x 8 texture of office colours (texel (i * 8 + c, b) = office c
   * of slot i of building b; alpha 0 = unlit), the SKY_WIN_* materials that show it, the items last written.
   */
  private sky: { data: THREE.DataTexture; mats: THREE.MeshBasicMaterial[]; key: string; items: SkyBuilding[] } = (() => {
    const W = SKY_WINDOWS * SKY.cells.x * SKY.cells.y
    const data = new THREE.DataTexture(new Uint8Array(W * SKY_BUILDINGS * 4), W, SKY_BUILDINGS, THREE.RGBAFormat)
    data.name = 'sky-data-windows'; data.colorSpace = THREE.SRGBColorSpace; data.magFilter = data.minFilter = THREE.NearestFilter; data.generateMipmaps = false; data.flipY = false; data.needsUpdate = true
    return { data, mats: [], key: '', items: [] }
  })()
  /** The rooftop beacons: per building its own material clone, building index b (SKY_CITY.ids), tone colour (linear). */
  private beacons: { mat: THREE.MeshBasicMaterial; b: number; base: THREE.Color; tone: BeaconTone }[] = []
  private wallG = new THREE.Group()
  private glowTex = radialTex([[0, 'rgba(62,214,122,0.9)'], [0.35, 'rgba(46,190,100,0.35)'], [1, 'rgba(20,90,45,0)']])
  private deskGlowTex = deskGlowTex()
  private lipTex = lipTex()
  private warmTex = radialTex([[0, 'rgba(255,214,150,0.95)'], [0.4, 'rgba(255,190,120,0.3)'], [1, 'rgba(255,170,100,0)']])
  private raf = 0
  private running = false
  private last = 0
  private gapAvg = 33
  private startedAt = 0
  private w = 1; private h = 1
  private t = 0
  lite = false
  onFrame: (() => void) | null = null

  constructor(private host: HTMLElement, private reduced: boolean, readonly room: RoomOptions = roomOptions()) {
    // always antialiased (MSAA): thin desk edges, LED lines and the ring shimmer badly without it
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.3
    this.renderer.setClearColor('#050906')
    this.renderer.domElement.className = 'tf-canvas'
    host.appendChild(this.renderer.domElement)
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.1, this.room.v5 ? R5_FAR : 240) // far: the baked city panorama is a 170 m cylinder round the camera (v5: the backdrops ~620 m out)
    this.cam.position.copy(CAM); this.cam.lookAt(LOOK)
    const pm = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pm.fromScene(darkEnv(), 0.03).texture
    pm.dispose()
    this.scene.fog = new THREE.Fog('#050906', 30, 70)
    this.scene.environmentIntensity = 1.0

    // light: contrast first (deep black room, bright accents): a modest neutral fill, a warm key from above for clear
    // highlights on the glossy desks and a soft fill from the front so desk faces are never lost; green from the ring.
    // No shadow maps.
    this.scene.add(new THREE.HemisphereLight('#e4f5ea', '#0c140f', 0.42))
    const key = new THREE.DirectionalLight('#fff1de', 1.6); key.position.set(4, 11, 9); this.scene.add(key)
    const fill = new THREE.DirectionalLight('#e6fff0', 0.38); fill.position.set(-3, 5, 14); this.scene.add(fill)
    const ringLight = new THREE.PointLight('#b8ffcc', 22, 16, 2); ringLight.position.set(0, RING_Y - 0.4, BASIN.z); this.scene.add(ringLight)

    if (this.room.v5) { // v5: the round-5 floor (room, desks, drum, towers in one GLB); the procedural room only if it fails
      this.wallG.position.set(WALL.cx, WALL.cy, WALL.z); this.scene.add(this.wallG)
      this.loadR5()
    } else if (this.room.baked) { // the baked shell loads lazily; the procedural room is never built unless that fails
      this.wallG.position.set(WALL.cx, WALL.cy, WALL.z); this.scene.add(this.wallG)
      this.loadBaked()
    } else this.buildProcedural(this.scene)
    // both rooms: the ticker replaces the ceiling rings. v5: the drum is baked (TICKER_*); the runtime v5 drum
    // (buildTickerV5) is built only if the round-5 floor fails to load
    if (!this.room.v5) this.buildTicker(this.scene)
  }
  /** The procedural room: floor mirror, walls, ceiling, wall frame and side glass (the ceiling ticker replaces the ring). */
  private buildProcedural(root: THREE.Object3D) {
    this.buildRoom(root)
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && ((m.material as THREE.Material).type === 'ShaderMaterial' || m === (this.mirror as unknown))) m.userData.keep = true })
    this.mergeStatic(root) // the room is static: fewer draw calls
  }

  /* ---------------- room ---------------- */
  private std(color: string, rough = 0.5, metal = 0.2, env = 0.35) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: env }) }
  private add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.scene) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m }
  private glowQuad(tex: THREE.Texture, sx: number, sz: number, opacity: number, color = '#ffffff') {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    m.rotation.x = -Math.PI / 2; return m
  }
  private buildRoom(root: THREE.Object3D) {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = root) => this.add(geo, mat, x, y, z, parent)
    // polished dark floor with fine inlay rings around the basin
    this.mirror = new Reflector(new THREE.PlaneGeometry(70, 70), { textureWidth: 512, textureHeight: 512, color: new THREE.Color('#8a948e'), clipBias: 0.003 })
    this.mirror.rotation.x = -Math.PI / 2; this.mirror.position.y = -0.002; root.add(this.mirror)
    const upd = this.mirror.onBeforeRender.bind(this.mirror)
    this.mirror.onBeforeRender = (...a: Parameters<typeof upd>) => { if (this.frames % 2 === 0 || !this.running) upd(...a) } // reflections refresh at half rate
    // deep black, polished (the mirror below gives the reflections; lite mode shows the fake wall reflection only)
    this.floorMat = new THREE.MeshStandardMaterial({ color: '#010201', roughness: 0.16, metalness: 0.9, envMapIntensity: 0.35, transparent: true, opacity: 0.8 })
    const floor = add(new THREE.PlaneGeometry(70, 70), this.floorMat); floor.rotation.x = -Math.PI / 2
    // fine green inlay lines running along the aisles between the rows (as in the reference)
    for (const z of AISLE.z) { const l = add(new THREE.PlaneGeometry(2 * AISLE.half, 0.05), new THREE.MeshBasicMaterial({ color: '#5cff98', transparent: true, opacity: 0.7, toneMapped: false }), 0, 0.004, z); l.rotation.x = -Math.PI / 2 }
    // back wall, ceiling
    add(new THREE.PlaneGeometry(2 * RX + 4, 13), this.std('#030504', 0.85, 0.1, 0.1), 0, 6, WALL.z - 1.3)
    // small warm downlights in the ceiling over the wall (as in the reference)
    const dl = new THREE.MeshBasicMaterial({ color: '#ffe3b8', toneMapped: false })
    for (let i = 0; i < 8; i++) { add(new THREE.BoxGeometry(0.5, 0.02, 0.2), dl, (i - 3.5) * (WALL.w / 7.6), CEIL - 0.02, WALL.z + 1.6) }
    for (let i = 0; i < 8; i++) { const q = this.glowQuad(this.warmTex, 1.6, 1.0, 0.35); q.rotation.x = Math.PI / 2; q.position.set((i - 3.5) * (WALL.w / 7.6), CEIL - 0.04, WALL.z + 1.6); root.add(q) }
    const ceil = add(new THREE.PlaneGeometry(2 * RX + 4, 40), this.std('#080c0a', 0.8, 0.1, 0.25), 0, CEIL, 0); ceil.rotation.x = Math.PI / 2
    // (the concentric ceiling coffers and the lit ring are gone: the ceiling ticker replaces them)
    // market wall frame (the live content is HTML on top of the screen)
    // (built in its own group at the screen centre; measureNeed tilts it to face the camera)
    const wg = this.wallG; wg.position.set(WALL.cx, WALL.cy, WALL.z); root.add(wg)
    const frame = this.std('#111614', 0.35, 0.7)
    add(new THREE.BoxGeometry(WALL.w + 0.36, WALL.h + 0.36, 0.16), frame, 0, 0, -0.1, wg)
    add(new THREE.PlaneGeometry(WALL.w, WALL.h), new THREE.MeshBasicMaterial({ color: '#06170e', toneMapped: false }), 0, 0, 0, wg)
    // a strong green neon frame line with a soft glow around it
    const edge = new THREE.MeshBasicMaterial({ color: '#3ED67A', toneMapped: false }), eT = 0.07
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(WALL.w + 0.24 + eT, eT, 0.02), edge, 0, s * (WALL.h / 2 + 0.12), 0.02, wg)
      add(new THREE.BoxGeometry(eT, WALL.h + 0.24 + eT, 0.02), edge, s * (WALL.w / 2 + 0.12), 0, 0.02, wg)
    }
    const fm = 0.6, fg = new THREE.Mesh(new THREE.PlaneGeometry(WALL.w + 0.24 + 2 * fm, WALL.h + 0.24 + 2 * fm), new THREE.MeshBasicMaterial({ map: frameGlowTex(WALL.w + 0.24, WALL.h + 0.24, fm), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    ;(fg.material as THREE.MeshBasicMaterial).opacity = 0.75
    fg.position.set(0, 0, 0.03); wg.add(fg)
    const halo = this.glowQuad(this.glowTex, WALL.w * 1.4, WALL.h * 2.0, 0.2); halo.rotation.x = 0; halo.position.set(0, 0, -0.2); wg.add(halo)
    this.mergeStatic(wg); wg.traverse((o) => (o.userData.keep = true))
    const refl = this.glowQuad(floorReflTex(), WALL.w + 0.6, 7.5, 0.62); refl.position.set(0, 0.005, WALL.z + 3.75); root.add(refl)
    // glass walls with city windows at the sides, between dark pillars with warm up-lights
    for (const s of [-1, 1]) {
      const city = cityTex(s > 0 ? 7 : 3)
      add(new THREE.PlaneGeometry(11, 4.6), this.std('#080a09', 0.8, 0.1, 0.1), s * (RX + 0.05), 9.7, -5.4).rotation.y = -s * Math.PI / 2 // wall above the windows
      for (let k = 0; k < 3; k++) {
        const z = -8.6 + k * 3.2, x = s * RX
        const win = add(new THREE.PlaneGeometry(3.0, 7.2), new THREE.MeshBasicMaterial({ map: city, toneMapped: false, color: '#5d6a62' }), x, 3.8, z); win.rotation.y = -s * Math.PI / 2
        const glass = add(new THREE.PlaneGeometry(3.0, 7.2), new THREE.MeshPhysicalMaterial({ color: '#0d1a14', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, envMapIntensity: 1.2 }), x - s * 0.04, 3.8, z); glass.rotation.y = -s * Math.PI / 2
        add(new THREE.BoxGeometry(0.5, 12, 0.5), this.std('#0e1210', 0.45, 0.5), x, 6, z + 1.6)
        const up = this.glowQuad(this.glowTex, 1.0, 2.8, 0.3); up.rotation.set(0, -s * Math.PI / 2, 0); up.position.set(x - s * 0.27, 1.6, z + 1.6); root.add(up)
      }
      // back corner glass panes beside the wall
      add(new THREE.BoxGeometry(2.6, 12, 0.2), this.std('#0b0e0c', 0.5, 0.4, 0.3), s * (RX - 1.2), 6, WALL.z - 0.7)
      add(new THREE.BoxGeometry(0.03, 6.4, 0.03), new THREE.MeshBasicMaterial({ color: '#5bf095', toneMapped: false, transparent: true, opacity: 0.55 }), s * (RX - 2.1), 3.6, WALL.z - 0.56)
      // the front side walls (solid, darker)
      add(new THREE.PlaneGeometry(14, 12), this.std('#080b09', 0.8, 0.1), s * (RX + 0.1), 6, 7).rotation.y = -s * Math.PI / 2
    }
    // ceiling light strips along the side walls
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.04, 18), new THREE.MeshBasicMaterial({ color: '#c8ffd8', toneMapped: false, transparent: true, opacity: 0.95 }), s * (RX - 1.8), CEIL - 0.06, -1)
  }
  /* ---------------- baked room ---------------- */
  /** A baked lighting sheet: glTF orientation (no flip), display values (no colour conversion). */
  private async sheet(file: string) {
    const t = await new THREE.TextureLoader().loadAsync(BAKED_DIR + file)
    return this.asSheet(t)
  }
  private asSheet(t: THREE.Texture) {
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true
    return t
  }
  /** Drop a texture that never needs to reach the GPU again (and free its decoded image). */
  private dropTex(t: THREE.Texture | null | undefined) { if (!t) return; t.dispose(); (t.image as ImageBitmap | undefined)?.close?.() }
  /**
   * Load the baked shell (only when the flag is on: nothing is fetched otherwise). SHELL and FLOOR (and any other BAKED_room mesh) get the mixing
   * shader; the EMIS_* glows stay their own unlit meshes; the live wall overlay lines up with WALL_SLOT (tilted with
   * wallG in aim()). Lite mode uses the 1k sheets. If anything fails, the procedural room is built instead.
   * The desk kit loads alongside and dresses the desks once the room is up; if only the kit fails, the desks are
   * procedural inside the baked room.
   */
  private loadBaked() {
    // the loader chunk, both GLBs and the sheets all download at once
    const bin = (f: string) => fetch(BAKED_DIR + f).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer() })
    const loader = import('three/examples/jsm/loaders/GLTFLoader.js')
    const roomGlb = bin(BAKED_FILES.glb), kitGlb = bin(KIT_FILES.glb)
    const kitP = Promise.all([loader, kitGlb, this.sheet(KIT_FILES.full.dark), this.sheet(KIT_FILES.full.glow)])
      .then(async ([{ GLTFLoader }, buf, dark, glow]) => ({ gltf: await new GLTFLoader().parseAsync(buf, BAKED_DIR), dark, glow }))
    kitP.catch(() => {}) // handled once the room is up
    ;(async () => {
      await Promise.race([this.desksKnown, roomGlb]) // the desk count picks the first room sheets (10 desks: the d10 set)
      const set = this.roomSet(true), f = this.roomFiles(set)
      const [{ GLTFLoader }, buf, dark, glow, bright] = await Promise.all([loader, roomGlb, this.sheet(f.dark), this.sheet(f.glow), f.bright ? this.sheet(f.bright) : Promise.resolve(null)])
      const gltf = await new GLTFLoader().parseAsync(buf, BAKED_DIR)
      if (this.disposed) { [dark, glow, bright].forEach((t) => this.dropTex(t)); return }
      const color = (hex: string) => new THREE.Color(hex).convertLinearToSRGB() // display values, as baked
      const mat = new THREE.ShaderMaterial({
        uniforms: { tBright: { value: bright }, tDark: { value: dark }, tGlow: { value: glow }, uDay: { value: this.room.day }, uRing: { value: color('#5cff98') }, uRingK: { value: 1 }, uWall: { value: color('#3ED67A') }, uWallK: { value: 1 }, uDesk: { value: color('#5cff98') }, uDeskK: { value: 1 }, uGlowR: { value: 1 }, uGlowG: { value: 1 } },
        vertexShader: BAKED_VS, fragmentShader: BAKED_FS,
      })
      // the floor: the same sheets and controls, less of the glow mask (no green wash over the front floor)
      const floorMat = new THREE.ShaderMaterial({ uniforms: { ...mat.uniforms, uGlowR: { value: FLOOR_GLOW.r }, uGlowG: { value: FLOOR_GLOW.g }, uDeskP: { value: Array.from({ length: D10_COUNT }, () => new THREE.Vector3(0, 1e3, 0)) }, uTone: { value: this.toneDesk } }, defines: { FLOOR: '' }, vertexShader: BAKED_VS, fragmentShader: BAKED_FS })
      let slot: THREE.Object3D | null = null, r1Bright: THREE.Texture | null = null
      const panels: { m: THREE.MeshBasicMaterial; base: THREE.Color }[] = []
      const beaconSrc = new Set<THREE.Material>()
      let facadeDone = false
      gltf.scene.traverse((o) => {
        if (o.name === 'WALL_SLOT') slot = o
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const om = m.material as THREE.MeshBasicMaterial
        if (om.name === 'BAKED_room') {
          if (om.map && om.map !== r1Bright) { if (r1Bright) this.dropTex(om.map); else r1Bright = this.asSheet(om.map) }
          om.dispose(); m.material = m.name === 'FLOOR' ? floorMat : mat; return
        }
        om.fog = false; om.toneMapped = false // the bake's colours as they are (the glass, the city panorama and buildings too)
        if (m.name.startsWith(SKY.win)) {
          if (!skyCells(m.geometry)) { console.warn('[floor] skyline slots not separate quads:', m.name); m.geometry.setAttribute('aCell', new THREE.BufferAttribute(new Float32Array(m.geometry.getAttribute('position').count * 2), 2)) }
          if (!this.sky.mats.includes(om)) { this.sky.mats.push(om); this.dropTex(om.map); om.map = this.sky.data; skyPatch(om, 'sky-win', SKY_WIN_FRAG, true) }
        }
        if (om.name === SKY.facadeMat && !facadeDone) { facadeDone = true; om.color.setScalar(1); skyPatch(om, 'sky-facade', SKY_FACADE_FRAG, false) } // shared by all SKY_BLDG_*
        if (m.name.startsWith(BEACON.prefix)) { // its own clone of the shared exported material (fog/tone mapping off as set above)
          const b = SKY_CITY.ids.indexOf(m.name.slice(BEACON.prefix.length))
          if (b >= 0) { beaconSrc.add(om); const c = om.clone(); c.name = m.name; m.material = c; this.beacons.push({ mat: c, b, base: c.color.clone(), tone: 'dim' }) }
        }
        if (m.name === 'EMIS_ceiling_panels') panels.push({ m: om, base: om.color.clone() })
        if (m.name === 'EMIS_aisle_lines') m.scale.x = AISLE.half / 11 // the GLB's lines are ±11 wide
      })
      beaconSrc.forEach((x) => x.dispose()) // the shared original: no mesh uses it any more
      if (this.sky.items.length) this.writeSky(false) // data that arrived before the city did
      else this.writeBeacons()
      if (!mat.uniforms.tBright.value) mat.uniforms.tBright.value = r1Bright
      if (r1Bright && this.lite && mat.uniforms.tBright.value !== r1Bright) { this.dropTex(r1Bright); r1Bright = null } // lite never needs the 2048 sheet
      this.baked = { root: gltf.scene, mat, floor: floorMat, slot, panels, tex: [mat.uniforms.tBright.value, dark, glow], set, want: set, r1Bright }
      this.scene.add(gltf.scene)
      this.setRoomDay(this.room.day)
      this.aim(THREE.MathUtils.degToRad(this.cam.fov / 2)) // re-square the wall (and its slot)
      this.renderOnce()
      // then the desks: the kit, or (if it fails) the procedural desks in the baked room
      try { this.useKit(await kitP) } catch (e) {
        if (this.disposed) return
        console.warn('[floor] baked desks unavailable, using the procedural desks', e)
        this.kitFailed = true
        for (const d of this.desks.values()) this.dressProcedural(d)
      }
      this.syncRoom()
      this.renderOnce()
    })().catch((e) => {
      if (this.disposed) return
      console.warn('[floor] baked room unavailable, using the procedural room', e)
      this.baked = null; this.room.baked = false // the procedural room, with its own fit
      kitP.then((k) => [k.dark, k.glow].forEach((t) => this.dropTex(t)), () => {})
      this.kitFailed = true
      const g = new THREE.Group(); this.scene.add(g); this.buildProcedural(g)
      for (const d of this.desks.values()) this.dressProcedural(d)
      this.measureNeed(); this.setSize(this.w, this.h)
    })
  }
  /**
   * v5: load the round-5 floor (only with ?room=v5: nothing of it is fetched otherwise). BAKED_room (SHELL, FLOOR) and
   * BAKED_desks (DESK_*) get the mixing shader with ONE look (the bright sheet bound as bright and dark, uDay 1; glow R
   * = floor curves, ceiling strips, pillar lines, the drum's light; G = the wall display and neon; B unused). Every other
   * mesh keeps its unlit material with fog and tone mapping off (the towers, backdrops and EMIS_* as baked); the glass
   * gets a faint physical material, each UG_i its own additive clone. The live wall overlay lines up with WALL_SLOT
   * (tilted with wallG in aim()). If anything fails: the procedural room, the runtime v5 drum and the procedural desks.
   */
  private loadR5() {
    const lite = this.lite, f = R5_FILES
    const buf = fetch(BAKED_DIR + f.glb).then((r) => { if (!r.ok) throw new Error(`${f.glb}: ${r.status}`); return r.arrayBuffer() })
    const sheets = Promise.all((lite ? [f.lite.room, f.lite.roomGlow, f.lite.desk, f.lite.deskGlow] : [f.glow.room, f.glow.desk]).map((x) => this.sheet(x)))
    ;(async () => {
      const [{ GLTFLoader }, b, sh] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), buf, sheets])
      const gltf = await new GLTFLoader().parseAsync(b, BAKED_DIR)
      if (this.disposed) { sh.forEach((t) => this.dropTex(t)); return }
      const color = (hex: string) => new THREE.Color(hex).convertLinearToSRGB() // display values, as baked
      // the controls both materials share (the events pulse uRingK / uWallK on the room and the desks together)
      const u = { uDay: { value: 1 }, uRing: { value: color('#5cff98') }, uRingK: { value: 1 }, uWall: { value: color('#3ED67A') }, uWallK: { value: 1 }, uDesk: { value: color('#5cff98') }, uDeskK: { value: 0 }, uGlowR: { value: 1 }, uGlowG: { value: 1 } }
      const mix = (bright: THREE.Texture | null, glow: THREE.Texture) => { const tb = { value: bright }; return new THREE.ShaderMaterial({ uniforms: { ...u, tBright: tb, tDark: tb, tGlow: { value: glow } }, vertexShader: BAKED_VS, fragmentShader: BAKED_FS }) }
      const [roomBright, roomGlow, deskBright, deskGlow] = lite ? sh : [null, sh[0], null, sh[1]]
      const room = mix(roomBright, roomGlow), desk = mix(deskBright, deskGlow)
      let slot: THREE.Object3D | null = null
      const ugSrc = new Set<THREE.Material>()
      gltf.scene.traverse((o) => {
        if (o.name === 'WALL_SLOT') slot = o
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const om = m.material as THREE.MeshBasicMaterial
        if (om.name === 'BAKED_room' || om.name === 'BAKED_desks') {
          const mat = om.name === 'BAKED_room' ? room : desk
          if (om.map && om.map !== mat.uniforms.tBright.value) { if (lite || mat.uniforms.tBright.value) this.dropTex(om.map); else mat.uniforms.tBright.value = this.asSheet(om.map) } // lite: the 1k sheet instead
          om.dispose(); m.material = mat; return
        }
        om.fog = false; om.toneMapped = false // the bake's colours as they are (towers, backdrops, EMIS_*, drum, monitors)
        if (m.name.startsWith('GLASS_')) {
          om.dispose(); if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals()
          m.renderOrder = R5_GLASS.order
          m.material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTint: { value: new THREE.Color(R5_GLASS.tint) }, uA: { value: new THREE.Vector4(R5_GLASS.face, R5_GLASS.edge, R5_GLASS.power, R5_GLASS.k) } }, vertexShader: R5_GLASS_VS, fragmentShader: R5_GLASS_FS })
        }
        else if (/^UG_\d$/.test(m.name)) { // each desk its own additive pool (UNDERGLOW's map is the intensity mask)
          ugSrc.add(om); const c = om.clone(); c.name = m.name; c.blending = THREE.AdditiveBlending; c.transparent = true; c.depthWrite = false; m.material = c
        }
      })
      ugSrc.forEach((x) => x.dispose())
      const by = <T extends THREE.Object3D>(p: string) => R5_SLOTS.map((_, i) => gltf.scene.getObjectByName(p + i) as T | undefined)
      const tex = [room.uniforms.tBright.value, roomGlow, desk.uniforms.tBright.value, deskGlow].filter(Boolean) as THREE.Texture[]
      const desks = by('DESK_')
      gltf.scene.updateMatrixWorld(true)
      const mons = by<THREE.Mesh>('MON_'), center = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
      const spots = mons.map((m) => { if (!m) return null; const c = center(m); return [c.x, c.z + 0.385] as [number, number] })
      const tick = gltf.scene.getObjectByName('TICKER_outer'), tb = tick ? new THREE.Box3().setFromObject(tick) : null
      const drum = tb && !tb.isEmpty() ? new THREE.Vector3((tb.min.x + tb.max.x) / 2, tb.max.y + 0.4, tb.max.z) : null
      const m0 = mons.find(Boolean), mb = m0 ? new THREE.Box3().setFromObject(m0) : null
      const mon = mb && !mb.isEmpty() ? { w: mb.max.x - mb.min.x, h: mb.max.y - mb.min.y, top: mb.max.y } : null
      this.r5 = { root: gltf.scene, room, desk, slot, desks, mons, ugs: by<THREE.Mesh>('UG_'), tex, lite, boxes: desks.map((o) => (o ? new THREE.Box3().setFromObject(o) : null)), spots, drum, mon }
      for (const d of this.desks.values()) if (d.slot >= 0) this.slotDesk(d, d.slot) // the GLB's own slot positions
      this.scene.add(gltf.scene)
      this.cloneRoofs(gltf.scene); this.buildTowerLabels(gltf.scene); this.bindTowers() // the towers' data that arrived before the floor did
      this.bindTicker(gltf.scene)
      this.syncR5()
      this.measureNeed(); this.setSize(this.w, this.h) // fit to the real desks (V5_FIT), re-square the wall (and its slot)
      if (this.lite && !lite) this.syncR5Lite() // lite mode came on while it loaded
      this.renderOnce()
    })().catch((e) => {
      if (this.disposed) return
      console.warn('[floor] round-5 floor unavailable, using the procedural room', e)
      sheets.then((t) => t.forEach((x) => this.dropTex(x)), () => {})
      this.r5 = null; this.room.baked = false // the procedural room, with its own fit and layout
      const g = new THREE.Group(); this.scene.add(g); this.buildProcedural(g)
      this.buildTickerV5(this.scene); this.setTicker(this.r5Tick.items)
      const pos = this.layout(this.deskOrder.length)
      this.deskOrder.forEach((id, i) => { const d = this.desks.get(id)!; d.slot = -1; d.g.visible = true; this.placeDesk(d, pos[i].x, pos[i].z, pos[i].s); this.dressProcedural(d) })
      this.measureNeed(); this.setSize(this.w, this.h)
    })
  }
  /** v5: the round-5 floor's furniture follows the ranked desks: slot i shows ranked desk i; unused slots are hidden. */
  private syncR5() {
    const r = this.r5
    if (!r) return
    const n = Math.min(this.deskOrder.length, R5_SLOTS.length)
    R5_SLOTS.forEach((_, i) => {
      for (const o of [r.desks[i], r.mons[i], r.ugs[i]]) if (o) o.visible = i < n
      // MON_i shows its desk's monitor canvas (drawDeskV5); glTF UVs: canvas row 0 = the top of the screen (flipY off)
      const mon = r.mons[i], d = i < n ? this.desks.get(this.deskOrder[i]) : undefined
      if (!mon || !d) return
      const map = d.tex[0], mm = mon.material as THREE.MeshBasicMaterial
      if (map.flipY) { map.flipY = false; map.needsUpdate = true }
      if (mm.map === map) return
      if (mm.map) { mm.map = map; mm.needsUpdate = true }
      else { mm.dispose(); mon.material = new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false }) } // its own (the GLB's MONITOR is shared)
    })
    if (!this.running) this.renderOnce()
  }
  /** v5 lite mode (once on; it never switches back): the four 1k sheets swapped in, the 2048 ones freed. */
  private syncR5Lite() {
    const r = this.r5, f = R5_FILES.lite
    if (!r || r.lite || !this.lite || this.disposed) return
    r.lite = true
    Promise.all([f.room, f.roomGlow, f.desk, f.deskGlow].map((x) => this.sheet(x))).then((t) => {
      if (this.disposed || this.r5 !== r) { t.forEach((x) => this.dropTex(x)); return }
      const [rb, rg, db, dg] = t, old = r.tex
      r.room.uniforms.tBright.value = rb; r.room.uniforms.tGlow.value = rg; r.desk.uniforms.tBright.value = db; r.desk.uniforms.tGlow.value = dg // tDark is the same uniform
      r.tex = t; old.forEach((x) => this.dropTex(x))
      if (!this.running) this.renderOnce()
    }).catch((e) => { r.lite = false; console.warn('[floor] round-5 1k sheets unavailable, keeping the current ones', e) })
  }
  /** Set the loaded kit up (materials sharing the room's uniforms) and dress every desk with it. */
  private useKit({ gltf, dark, glow }: { gltf: { scene: THREE.Object3D }; dark: THREE.Texture; glow: THREE.Texture }) {
    if (this.disposed || !this.baked) { [dark, glow].forEach((t) => this.dropTex(t)); return }
    const ru = this.baked.mat.uniforms
    let bright: THREE.Texture | null = null, decal: THREE.Texture | null = null, under: THREE.Color | null = null
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const om = m.material as THREE.MeshBasicMaterial
      if (m.name === 'DESK_KIT' && om.map) bright = this.asSheet(om.map)
      else if (m.name === 'DECAL_floor' && om.map) decal = this.asSheet(om.map)
      else if (m.name === 'EMIS_desk_underglow') under = om.color.clone()
      om.fog = false; om.toneMapped = false
    })
    if (!bright || !under) throw new Error('desk kit: missing DESK_KIT or EMIS_desk_underglow')
    // the kit shares the room's day, ring, wall and desk-green uniforms: one control for both
    const u: Record<string, THREE.IUniform> = { tBright: { value: bright }, tDark: { value: dark }, tGlow: { value: glow }, uDay: ru.uDay, uRing: ru.uRing, uRingK: ru.uRingK, uWall: ru.uWall, uWallK: ru.uWallK, uDesk: ru.uDesk, uGlowR: ru.uGlowR, uGlowG: ru.uGlowG, uWarm: { value: new THREE.Color('#ffc07a').convertLinearToSRGB().multiplyScalar(DECAL_WARM) }, uShadow: { value: 0.85 }, uGlowOnly: { value: 0 } }
    this.kit = { scene: gltf.scene, u, decal, under, tex: [bright, dark, glow, ...(decal ? [decal] : [])] }
    for (const d of this.desks.values()) this.dressKit(d)
    // compile the decal's program now (with 10 desks it first shows on an event: no hitch then)
    for (const d of this.desks.values()) if (d.kit?.decal) d.kit.decal.visible = true
    this.renderer.compile(this.scene, this.cam)
    this.syncDecals()
    this.syncKitLite() // lite mode came on while the kit loaded
  }
  /** Which room sheets go with the desks now: the 10-desk floor only when exactly 10 baked desks stand on it. */
  private roomSet(loading = false): RoomSet {
    const d10 = (loading || this.kit) && !this.kitFailed && this.desks.size === D10_COUNT
    return d10 ? (this.lite ? 'd10-lite' : 'd10') : this.lite ? 'room-lite' : 'room'
  }
  private roomFiles(set: RoomSet): { bright: string | null; dark: string; glow: string } {
    return set === 'd10' ? D10_FILES.full : set === 'd10-lite' ? D10_FILES.lite : set === 'room-lite' ? BAKED_FILES.lite : { bright: null, ...BAKED_FILES.full } // room: the bright sheet is in the GLB
  }
  /**
   * Keep the room sheets and the floor decals in step with the desks (the count can change at runtime, lite mode can
   * switch on): load the other sheets, swap them in, free the old ones. No reload, no runtime canvas work.
   */
  private syncRoom() {
    const b = this.baked
    if (!b || this.disposed) return
    if (this.lite && b.r1Bright && !b.tex.includes(b.r1Bright)) { this.dropTex(b.r1Bright); b.r1Bright = null } // lite never needs it again
    const want = this.roomSet()
    if (want !== b.want) {
      b.want = want
      const f = this.roomFiles(want)
      Promise.all([f.bright ? this.sheet(f.bright) : Promise.resolve(b.r1Bright), this.sheet(f.dark), this.sheet(f.glow)]).then(([br, dk, gl]) => {
        const mine = [f.bright ? br : null, dk, gl]
        if (this.disposed || this.baked !== b || b.want !== want || !br) { mine.forEach((t) => this.dropTex(t)); if (!br && b.want === want) b.want = b.set; return }
        for (const t of b.tex) { if (t === b.r1Bright) t.dispose(); else this.dropTex(t) } // the GLB's bright sheet is parked (GPU copy freed), not dropped
        const u = b.mat.uniforms
        ;[u.tBright.value, u.tDark.value, u.tGlow.value] = [br, dk, gl]; b.tex = [br, dk, gl]; b.set = want
        if (this.lite && b.r1Bright && b.r1Bright !== br) { this.dropTex(b.r1Bright); b.r1Bright = null }
        this.syncDecals(); if (!this.running) this.renderOnce()
      }).catch((e) => { if (b.want === want) b.want = b.set; console.warn('[floor] room sheets unavailable, keeping the current ones', e) })
    }
    this.syncDecals()
  }
  /** The kit's floor decal shows only on the plain room floor (the 10-desk sheets already carry the desks' shadows and pools). */
  private syncDecals() {
    if (!this.kit) return
    const d10 = this.baked?.set === 'd10' || this.baked?.set === 'd10-lite'
    this.kit.u.uGlowOnly.value = d10 ? 1 : 0
    for (const d of this.desks.values()) if (d.kit?.decal) d.kit.decal.visible = !d10 || d.kit.k.value > d.kit.rest.value + 0.02
  }
  /** Lite mode (a slow device): the room (plain or 10-desk) and the desk kit switch to their 1k sheets. */
  private bakedLite() { this.syncRoom(); this.syncKitLite(); this.syncR5Lite() }
  /** The desk kit's 1k sheets (once lite mode is on; it never switches back): swapped in, the 2048 ones freed. */
  private kitLite = false
  private syncKitLite() {
    const k = this.kit
    if (!k || this.kitLite || !this.lite || this.disposed) return
    this.kitLite = true
    const f = KIT_FILES.lite
    Promise.all([this.sheet(f.bright), this.sheet(f.dark), this.sheet(f.glow)]).then((t) => {
      if (this.disposed || this.kit !== k) { t.forEach((x) => this.dropTex(x)); return }
      const old = [k.u.tBright.value, k.u.tDark.value, k.u.tGlow.value] as THREE.Texture[]
      ;[k.u.tBright.value, k.u.tDark.value, k.u.tGlow.value] = t
      k.tex = [...t, ...k.tex.filter((x) => !old.includes(x))]; old.forEach((x) => this.dropTex(x))
      if (!this.running) this.renderOnce()
    }).catch((e) => { this.kitLite = false; console.warn('[floor] desk 1k sheets unavailable, keeping the current ones', e) })
  }
  /** The baked room's brightness: 1 = bright (default), about 0.15 = dark. No effect on the procedural room. */
  setRoomDay(v: number) {
    this.room.day = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1))
    const b = this.baked
    if (!b) return
    b.mat.uniforms.uDay.value = this.room.day
    for (const p of b.panels) p.m.color.copy(p.base).multiplyScalar(0.25 + 0.75 * this.room.day) // the ceiling panels are in the bright bake only
    if (!this.running) this.renderOnce()
  }

  /**
   * Fewer draw calls: merge a group's static meshes that look the same (same material settings) into one mesh each.
   * Meshes marked userData.keep (animated or textured per desk) stay separate.
   */
  private mergeStatic(root: THREE.Object3D) {
    root.updateMatrixWorld(true)
    const inv = root.matrixWorld.clone().invert(), buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>()
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || m.userData.keep || (m as any).isInstancedMesh || Array.isArray(m.material)) return
      const mat = m.material as any
      const key = [mat.type, mat.color?.getHexString(), mat.emissive?.getHexString(), mat.roughness, mat.metalness, mat.opacity, mat.transparent, mat.map?.uuid, mat.blending, mat.side, mat.envMapIntensity, mat.depthWrite].join('|')
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
      if (!geo.attributes.uv || !geo.attributes.normal) return
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))
      const b = buckets.get(key) ?? { mat: m.material as THREE.Material, geos: [], meshes: [] }
      b.geos.push(geo); b.meshes.push(m); buckets.set(key, b)
    })
    for (const b of buckets.values()) {
      if (b.meshes.length < 2) { b.geos.forEach((g) => g.dispose()); continue }
      const merged = mergeGeometries(b.geos, false)
      b.geos.forEach((g) => g.dispose())
      if (!merged) continue
      for (const m of b.meshes) { m.parent?.remove(m); m.geometry.dispose() }
      root.add(new THREE.Mesh(merged, b.mat))
    }
  }
  /* ---------------- ceiling ticker ---------------- */
  /**
   * The ceiling ticker: one open cylinder geometry drawn twice (outside face FrontSide, inside face BackSide: only its far
   * half shows, through the open bottom), each with one CanvasTexture, plus two thin rods (one merged mesh): 3 draw calls.
   */
  private buildTicker(root: THREE.Object3D) {
    const { r, y0, y1 } = TICKER, g = new THREE.Group(); g.position.set(BASIN.x, (y0 + y1) / 2, TICKER.z); root.add(g)
    const geo = new THREE.CylinderGeometry(r, r, y1 - y0, 128, 1, true)
    const faces = [false, true].map((inside) => {
      const canvas = document.createElement('canvas'); canvas.width = TICKER.track / 2; canvas.height = TICKER.h
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.NoColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      // the inside starts with its first item on the far side, a little left of centre; the outside likewise in front
      const mat = new THREE.ShaderMaterial({ uniforms: { tMap: { value: tex }, uRep: { value: 2 }, uOff: { value: inside ? 0.7 : 0.2 }, uDir: { value: inside ? -1 : 1 }, uBias: { value: inside ? TICKER.inside.bias : 0 } }, vertexShader: TICKER_VS, fragmentShader: TICKER_FS, side: inside ? THREE.BackSide : THREE.FrontSide })
      const m = new THREE.Mesh(geo, mat); m.renderOrder = inside ? 0 : 1; g.add(m)
      return { mat, tex, canvas }
    })
    const rodLen = TICKER.rodTop - y1, rods = mergeGeometries([-1, 1].map((sx) => new THREE.CylinderGeometry(0.04, 0.04, rodLen, 6, 1, true).translate(sx * (r + 0.02), (y1 - y0) / 2 + rodLen / 2, 0))) // on the silhouette: seen from below, rods further in hide behind the front face
    g.add(new THREE.Mesh(rods, new THREE.MeshBasicMaterial({ color: '#5f8a74', toneMapped: false, fog: false })))
    this.ticker = { root: g, faces, key: '', items: { up: [], down: [] } }
    this.drawTicker()
    document.fonts?.ready.then(() => { if (!this.disposed && this.ticker) this.drawTicker() }) // once the web font is in
  }
  /**
   * v5: the taller solid drum (TICKER_V5): the outside cylinder (FrontSide, opaque), a separate inside cylinder (inward
   * normals, u flipped, FrontSide: only its far half shows, through the open bottom; band shader), one green rim mesh
   * (outside top and bottom rings plus the bottom ring between the walls), a dark top cap and the two rods: 5 draw calls.
   * Same scroll (uOff) and reduced-motion stillness as buildTicker.
   */
  private buildTickerV5(root: THREE.Object3D) {
    const V = TICKER_V5, r = TICKER.r, ri = r - V.gap, ht = V.y1 - V.y0, g = new THREE.Group(); g.position.set(BASIN.x, (V.y0 + V.y1) / 2, TICKER.z); root.add(g)
    const outer = new THREE.CylinderGeometry(r, r, ht, 128, 1, true)
    const inner = new THREE.CylinderGeometry(ri, ri, ht, 128, 1, true)
    { // face inward: flip the normals and the winding; flip u so the type reads from inside (no uDir = -1 needed)
      const n = inner.getAttribute('normal'), uv = inner.getAttribute('uv'), ix = inner.getIndex()!
      for (let i = 0; i < n.count; i++) { n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); uv.setX(i, 1 - uv.getX(i)) }
      for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a) }
    }
    const dims: FaceDims[] = [{ r, ht, h: V.h }, { r: ri, ht: ht * V.band, h: V.inH }]
    const faces = [false, true].map((inside) => {
      const canvas = document.createElement('canvas'); canvas.width = TICKER.track / 2; canvas.height = dims[+inside].h
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.NoColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      const uniforms: Record<string, THREE.IUniform> = { tMap: { value: tex }, uRep: { value: 2 }, uOff: { value: inside ? 0.7 : 0.2 }, uDir: { value: 1 }, uBias: { value: inside ? TICKER.inside.bias : 0 } }
      if (inside) { uniforms.uBand = { value: V.band }; uniforms.uMetal = { value: new THREE.Color(V.metal) } }
      const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: TICKER_VS, fragmentShader: inside ? TICKER_BAND_FS : TICKER_FS, side: THREE.FrontSide })
      const m = new THREE.Mesh(inside ? inner : outer, mat); m.renderOrder = inside ? 0 : 1; g.add(m)
      return { mat, tex, canvas, dims: dims[+inside] }
    })
    const ro = r + V.rim.out, band = (y: number) => new THREE.CylinderGeometry(ro, ro, V.rim.w, 128, 1, true).translate(0, y, 0)
    const gapRing = new THREE.RingGeometry(ri, ro, 128, 1).rotateX(Math.PI / 2).translate(0, -ht / 2, 0) // faces down
    g.add(new THREE.Mesh(mergeGeometries([band(ht / 2 - V.rim.w / 2), band(-ht / 2 + V.rim.w / 2), gapRing]), new THREE.MeshBasicMaterial({ color: V.rim.color, toneMapped: false, fog: false })))
    g.add(new THREE.Mesh(new THREE.CircleGeometry(ri, 64).rotateX(Math.PI / 2).translate(0, ht / 2 - 0.01, 0), new THREE.MeshBasicMaterial({ color: V.metal, toneMapped: false, fog: false }))) // the top, seen from inside
    const rodLen = TICKER.rodTop - V.y1, rods = mergeGeometries([-1, 1].map((sx) => new THREE.CylinderGeometry(0.04, 0.04, rodLen, 6, 1, true).translate(sx * (ro + 0.02), ht / 2 + rodLen / 2, 0)))
    g.add(new THREE.Mesh(rods, new THREE.MeshBasicMaterial({ color: '#5f8a74', toneMapped: false, fog: false })))
    this.ticker = { root: g, faces, key: '', items: { up: [], down: [] } }
    this.drawTicker()
    document.fonts?.ready.then(() => { if (!this.disposed && this.ticker) this.drawTicker() })
  }
  /** v5: the live strips onto the round-5 drum's TICKER_outer (up) and TICKER_inner (down); see R5_TICKER. */
  private bindTicker(root: THREE.Object3D) {
    this.r5Tick.faces = (['outer', 'inner'] as const).flatMap((k) => {
      const m = root.getObjectByName(`TICKER_${k}`) as THREE.Mesh | undefined
      if (!m?.isMesh) return []
      const inside = k === 'inner', r = R5_TICKER.r[k], ht = R5_TICKER.ht * (inside ? R5_TICKER.band : 1), h = Math.round((ht * TICKER.track) / (2 * Math.PI * r))
      const canvas = document.createElement('canvas'); canvas.width = TICKER.track / 2; canvas.height = h
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      if (inside) { tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.y = 1 / R5_TICKER.band; tex.offset.y = 1 - 1 / R5_TICKER.band } // the lower band only
      ;(m.material as THREE.Material).dispose()
      m.material = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide, toneMapped: false, fog: false })
      return [{ tex, canvas, inside, dims: { r, ht, h } }]
    })
    this.drawR5Ticker()
    document.fonts?.ready.then(() => { if (!this.disposed && this.r5) this.drawR5Ticker() }) // once the web font is in
  }
  private drawR5Ticker() {
    const { faces, items } = this.r5Tick
    for (const f of faces) {
      drawTickerFace(f.canvas, f.inside ? items.down : items.up, f.inside, f.dims)
      if (f.inside) { const x = f.canvas.getContext('2d')!; x.fillStyle = R5_TICKER.metal; x.fillRect(0, 0, f.canvas.width, R5_TICKER.cap) } // what the clamp repeats above the band
      f.tex.repeat.x = (2 * Math.PI * f.dims.r) / f.dims.ht / (f.canvas.width / f.canvas.height)
      f.tex.dispose(); f.tex.needsUpdate = true
    }
    if (faces.length && !this.running) this.renderOnce()
  }
  private drawTicker() {
    const t = this.ticker
    if (!t) return
    t.faces.forEach((f, i) => { f.mat.uniforms.uRep.value = drawTickerFace(f.canvas, i ? t.items.down : t.items.up, i === 1, f.dims); f.tex.dispose(); f.tex.needsUpdate = true })
    if (!this.running) this.renderOnce()
  }
  /** The ticker's items (outside: up, inside: down). The canvases are redrawn only when the items change. */
  setTicker(items: TickerItems) {
    if (this.room.v5 && !this.ticker) { // v5: the round-5 drum's strips (held until it loads; the runtime drum only if it fails)
      const key = tickerKey(items)
      if (key === this.r5Tick.key) return
      this.r5Tick.key = key; this.r5Tick.items = items
      this.drawR5Ticker()
      return
    }
    const t = this.ticker, key = tickerKey(items)
    if (!t || key === t.key) return
    t.key = key; t.items = items
    this.drawTicker()
  }

  /* ---------------- city data windows ---------------- */
  /**
   * Write the window colours (only when they change) into the shared texture and show it on the SKY_WIN_* meshes:
   * row b = building b (SKY_CITY.ids), texel i = its window i. No canvas work, nothing per frame.
   */
  private writeSky(render = true) {
    const { data, items } = this.sky, px = data.image.data as Uint8Array, W = data.image.width, C = SKY.cells.x * SKY.cells.y
    const col = SKY_RGB // display values (sRGB)
    px.fill(0) // every office unlit (alpha 0)
    const lit = (row: number, i: number, c: number, t: SkyTone) => { const o = (row * W + i * C + c) * 4; px.set(col[t], o); px[o + 3] = 255 }
    items.slice(0, SKY_BUILDINGS).forEach((b, row) => {
      b.windows.slice(0, SKY_WINDOWS).forEach((t, i) => { if (t !== 'unused') lit(row, i, skyCells8(row, i)[0], t) })
      // extra stocks: their own offices in the same slots (visible slots first), the slot's next shuffled offices
      const n = Math.min(SKY_CITY.windows[row] ?? 0, SKY_WINDOWS), order = windowOrder(n, SKY_CITY.visible[row] ?? [])
      b.extra?.forEach((t, k) => { const i = order[k % n], r = 1 + Math.floor(k / n); if (i !== undefined && r < C) lit(row, i, skyCells8(row, i)[r], t) })
    })
    data.needsUpdate = true
    this.writeBeacons()
    if (render && !this.running) this.renderOnce()
  }
  /** The beacons' tone colours (only on a data change); dim until the data arrives. The blink only scales them (stepFx). */
  private writeBeacons() {
    for (const x of this.beacons) {
      x.tone = this.sky.items[x.b]?.beacon ?? 'dim'
      x.base.set(BEACON.colors[x.tone])
      x.mat.color.copy(x.base).multiplyScalar(x.tone === 'dim' ? BEACON.dimK : this.reduced ? BEACON.still : this.beaconK(x.b))
    }
  }
  /** Aircraft-style blink: a quick rise, a short bright flash, a fade, then a long low glow (never fully off). */
  private beaconK(b: number) {
    const p = (this.t / BEACON.period + b * BEACON.offset) % 1
    const flash = THREE.MathUtils.smoothstep(p, 0, 0.06) * (1 - THREE.MathUtils.smoothstep(p, 0.22, 0.42))
    return BEACON.low + (1 - BEACON.low) * flash
  }
  /** The city's data buildings (rank order = building order, see skylineBuildings). Colours are rewritten only when they change. */
  setSkyline(items: SkyBuilding[]) {
    const key = skylineKey(items)
    if (key === this.sky.key) return
    this.sky.key = key; this.sky.items = items
    this.writeSky()
  }

  /* ---------------- v5: the two towers' data (the round-5 bake's TOWER_WIN_* / TOWER_ROOF_*) ---------------- */
  /**
   * The towers' data (towerWindows), ONE shared DataTexture (TOWER_GRID, 11 x 48: texel (col, row) = sector col of both
   * towers, stock rank row, row 0 = top; NearestFilter, sRGB, flipY off) once data arrives, and the last key; roofs =
   * each tower's own roof material (cloned from the shared TOWER_ROOF on load).
   */
  private towers: { items: Towers | null; key: string; tex: THREE.DataTexture | null; roofs: Partial<Record<'L' | 'R', THREE.MeshBasicMaterial>> } = { items: null, key: '', tex: null, roofs: {} }
  /** v5 only: hold the towers' data and show it on the round-5 towers (once loaded). Off: nothing. */
  setTowers(t: Towers) {
    if (!this.room.v5) return
    const key = towerKey(t)
    if (key === this.towers.key) return
    this.towers.key = key; this.towers.items = t
    const p = towerTextureGrid(t)
    let tex = this.towers.tex
    if (!tex) {
      tex = new THREE.DataTexture(p.data, p.width, p.height, THREE.RGBAFormat)
      tex.name = 'tower-data'; tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.flipY = false
      this.towers.tex = tex
    } else (tex.image.data as Uint8Array).set(p.data)
    tex.needsUpdate = true
    this.bindTowers()
  }
  /**
   * Show the data on the round-5 towers: both TOWER_WIN_* show the shared texture as their map (a light haze:
   * R5_TOWER.haze), each roof light its tower's beaconTone (green: most of its stocks up; red; dim: no data yet).
   * Called on load and on each data change; a no-op until both are there.
   */
  private bindTowers() {
    const root = this.r5?.root, t = this.towers.items, tex = this.towers.tex
    if (!root || !t || !tex) return
    for (const tw of [t.left, t.right]) {
      const wm = (root.getObjectByName(TOWER_MESHES.win[tw.side]) as THREE.Mesh | undefined)?.material as THREE.MeshBasicMaterial | undefined
      if (wm && wm.map !== tex) { if (wm.map) this.dropTex(wm.map); wm.map = tex; wm.color.setScalar(R5_TOWER.haze); wm.needsUpdate = true }
      this.towers.roofs[tw.side]?.color.set(R5_TOWER.roof[tw.beacon]).multiplyScalar(tw.beacon === 'dim' ? BEACON.dimK : 1)
    }
    if (!this.running) this.renderOnce()
  }
  /** Round 7 (v5): one plate per sector column above both towers: ONE mesh (11 quads) with ONE canvas texture, no per-frame cost. */
  private buildTowerLabels(root: THREE.Object3D) {
    const quads = towerLabelQuads(), n = TOWER_GRID.width, [cw, ch] = R5_TLABEL.cell
    const cv = document.createElement('canvas'); cv.width = cw * n; cv.height = ch
    const x = cv.getContext('2d'); if (!x) return
    const F = `700 100px Inter, 'Segoe UI', Roboto, Arial, sans-serif`
    x.font = F; x.textAlign = 'center'; x.textBaseline = 'middle'
    const px = Math.floor(Math.min(100 * R5_TLABEL.fill * cw / Math.max(...quads.map((q) => x.measureText(q.code).width)), 0.9 * ch)) // as wide as fits one plate
    x.font = F.replace('100px', `${px}px`); x.fillStyle = R5_TLABEL.color; x.shadowColor = R5_TLABEL.glow; x.shadowBlur = px * 0.12
    for (const q of quads) x.fillText(q.code, q.col * cw + cw / 2, ch / 2 + px * 0.04)
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    const pos = new Float32Array(quads.length * 12), uv = new Float32Array(quads.length * 8), idx: number[] = []
    quads.forEach((q, i) => {
      q.corners.forEach((c, k) => { pos.set(c, i * 12 + k * 3) })
      const u0 = q.col / n, u1 = (q.col + 1) / n
      uv.set([u0, 0, u1, 0, u1, 1, u0, 1], i * 8) // flipY on: v 0 = the canvas bottom
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
    })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: R5_TLABEL.opacity, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }))
    m.name = 'TOWER_CODES'; m.renderOrder = R5_TLABEL.order; m.frustumCulled = false; root.add(m)
  }
  /** On load: each tower's own roof material (the GLB shares one TOWER_ROOF), dim until the data arrives. */
  private cloneRoofs(root: THREE.Object3D) {
    const src = new Set<THREE.Material>()
    for (const side of ['L', 'R'] as const) {
      const m = root.getObjectByName(TOWER_MESHES.roof[side]) as THREE.Mesh | undefined
      if (!m?.isMesh) continue
      src.add(m.material as THREE.Material)
      const c = (m.material as THREE.MeshBasicMaterial).clone(); c.name = m.name; c.color.set(R5_TOWER.roof.dim).multiplyScalar(BEACON.dimK); m.material = c; this.towers.roofs[side] = c
    }
    src.forEach((x) => x.dispose())
  }

  /* ---------------- desks ---------------- */
  // glossy black lacquer for the desk top and body (the room's environment gives the highlights)
  private deskMats = { top: this.std('#0c0e0e', 0.07, 0.6, 1.5), body: this.std('#090a0b', 0.22, 0.5, 0.9), bezel: this.std('#08090a', 0.3, 0.6), chair: this.std('#0f1011', 0.55, 0.2), metal: this.std('#3a3f3c', 0.25, 0.9) }
  /**
   * Tidy, compact rows facing the wall (as in the reference). Ids arrive busiest first: the front row (nearest the
   * viewer) fills first, left to right, then the rows behind it toward the wall. Rows hold n/3 desks (extra ones go
   * to the rows nearest the wall); more than fifteen desks start a fourth row.
   */
  layout(n: number) {
    const rows = n <= 3 ? 1 : n <= 6 ? 2 : n <= 15 ? 3 : 4
    const base = Math.floor(n / rows), extra = n % rows, step = rows >= 4 ? 3.1 : 3.6
    const out: { x: number; z: number; s: number }[] = []
    for (let r = rows - 1; r >= 0; r--) {
      const k = base + (r < extra ? 1 : 0), s = k >= 5 ? 0.8 : 1, gap = k >= 5 ? 3.3 : 4.05
      for (let i = 0; i < k; i++) out.push({ x: (i - (k - 1) / 2) * gap, z: 0.9 - (rows - 1 - r) * step, s })
    }
    return out
  }
  setDesks(ids: string[]) {
    if (ids.length) this.desksSeen()
    if (ids.join('|') === this.deskOrder.join('|')) return
    if ([...ids].sort().join('|') === [...this.deskOrder].sort().join('|')) { // same desks, new ranking: move them
      this.deskOrder = [...ids]
      if (this.slotted()) { ids.forEach((id, i) => this.slotDesk(this.desks.get(id)!, i)); this.syncR5() }
      else {
        const pos = this.layout(ids.length)
        ids.forEach((id, i) => this.placeDesk(this.desks.get(id)!, pos[i].x, pos[i].z, pos[i].s))
      }
      this.measureNeed(); if (this.w > 1) this.setSize(this.w, this.h)
      return
    }
    for (const d of this.desks.values()) { this.scene.remove(d.g); d.tex.forEach((t) => t.dispose()); d.kit?.mats.forEach((m) => m.dispose()) }
    this.desks.clear(); this.deskOrder = [...ids]
    if (this.slotted()) { ids.forEach((id, i) => { const d = this.buildDesk(id, 0, 0, 1); this.slotDesk(d, i); this.desks.set(id, d) }); this.syncR5() }
    else {
      const pos = this.layout(ids.length)
      ids.forEach((id, i) => this.desks.set(id, this.buildDesk(id, pos[i].x, pos[i].z, pos[i].s)))
    }
    this.syncRoom() // baked: 10 desks use the 10-desk room sheets, other counts the floor decals
    this.measureNeed(); if (this.w > 1) this.setSize(this.w, this.h)
  }
  /** v5 slotted floor: the desk tag's anchor (desk-local), just above the GLB monitor's top edge (round 7: 3.5 x 0.9 m). */
  private monAnchor() { const top = this.r5?.mon?.top ?? R5_MON.cy + R5_MON.h / 2; return new THREE.Vector3(0, top + R5_MON.tag, R5_MON.z) }
  /** v5 with the round-5 floor (loading or loaded; not after it failed): desks stand in its fixed slots, not layout(). */
  private slotted() { return this.room.v5 && this.room.baked }
  /** v5: ranked desk i at round-5 slot i (anchors and tags follow); past ten: no slot, hidden, no tag. */
  private slotDesk(d: Desk, i: number) {
    const s = i < R5_SLOTS.length ? this.r5?.spots[i] ?? R5_SLOTS[i] : undefined
    d.slot = s ? i : -1; d.g.visible = !!s
    if (s) this.placeDesk(d, s[0], s[1], 1)
  }
  /** How wide/tall (as view tangents from the camera) the room content is: desks with chairs, the wall, the ring. */
  private measureNeed() {
    this.cam.position.copy(CAM); this.cam.lookAt(LOOK); this.cam.updateMatrixWorld(); const inv = this.cam.matrixWorldInverse
    let nh = Math.abs(WALL.w / 2 + 0.3) / Math.abs(WALL.z - CAM.z), top = -9, bot = 9
    // the wall (with its frame) and every desk must be in view; the ceiling ring may run off the top edge
    // (v5: the round-5 drum's top front rim instead, and each desk's real box once the floor is in)
    const v5 = this.slotted(), boxes = this.r5?.boxes
    const pts: THREE.Vector3[] = [new THREE.Vector3(0, WALL.cy + WALL.h / 2 + 0.3, WALL.z), v5 ? this.r5?.drum?.clone() ?? new THREE.Vector3(...V5_FIT.drum) : new THREE.Vector3(0, RING_Y, BASIN.z + RING_R)]
    for (const d of this.desks.values()) {
      if (!d.g.visible) continue // v5: a desk past the ten slots
      const box = v5 ? boxes?.[d.slot] : null
      if (box) { // v5: a cross through its DESK_i box (the pod is rounded: its ends at mid-depth, the chair at mid-width) and the top of its tag
        const c = box.getCenter(new THREE.Vector3())
        for (const y of [box.min.y, box.max.y]) for (const [x, z] of [[box.min.x, c.z], [box.max.x, c.z], [c.x, box.min.z], [c.x, box.max.z]]) pts.push(new THREE.Vector3(x, y, z))
        pts.push(d.anchor.clone().setY(d.anchor.y + 0.45))
        continue
      }
      for (const x of [-DESK.W / 2, DESK.W / 2]) for (const z of [-DESK.D / 2, DESK.D / 2]) for (const y of [0, ANCHOR().y + 0.45]) pts.push(d.g.localToWorld(new THREE.Vector3(x, y, z)))
      for (const x of [-0.4, 0.4]) pts.push(d.g.localToWorld(new THREE.Vector3(x, 0, 1.4))) // the chair's base
    }
    for (const p of pts) { const c = p.clone().applyMatrix4(inv); const dz = -c.z; if (dz <= 0.1) continue; nh = Math.max(nh, Math.abs(c.x) / dz); const a = Math.atan2(c.y, dz); top = Math.max(top, a); bot = Math.min(bot, a) }
    if (v5) bot -= V5_FIT.foot // room for the bottom pill under the front row
    this.top = top; this.bot = bot
    if (v5) nh = Math.max(nh, V5_FIT.h)
    else if (this.room.baked) nh = Math.max(nh, BAKED_FIT.h)
    this.needH = nh; this.needV = Math.tan((top - bot) / 2)
    this.aim(Math.atan(this.needV))
  }
  /**
   * Tilt the camera so the nearest desks sit at the bottom edge of the view (any spare height goes to the ceiling
   * above the wall, as in the reference), then square the wall screen to the camera.
   */
  private aim(half: number) {
    this.cam.position.copy(CAM); this.cam.lookAt(LOOK)
    const floor = (this.slotted() ? V5_FIT.floor : this.room.baked ? BAKED_FIT.floor : 0) * Math.max(0, 2 * half - (this.top - this.bot)) // baked: some spare height shows the lit floor in front
    this.cam.rotateX(this.bot - floor + half * 0.985); this.cam.updateMatrixWorld()
    // the wall screen faces the camera square-on, so it projects to an exact rectangle and the HTML overlay fits it
    const f = this.cam.getWorldDirection(new THREE.Vector3())
    this.wallG.lookAt(this.wallG.position.clone().sub(f)); this.wallG.updateMatrixWorld(true)
    const slot = this.baked?.slot ?? this.r5?.slot
    if (slot) { slot.quaternion.copy(this.wallG.quaternion); slot.updateMatrixWorld(true) } // the baked frame follows
  }
  /** The share of the canvas width the room is actually seen through (the side panels cover the rest). */
  setInset(frac: number) { const f = Math.max(0.3, Math.min(1, frac)); if (Math.abs(f - this.inset) > 0.005) { this.inset = f; this.setSize(this.w, this.h) } }
  /**
   * A desk: its group (position and row scale; anchors and tags follow it), the monitor and readout canvases, and its
   * dressing: the procedural desk, or (baked mode) a clone of the baked kit once it has loaded.
   */
  private buildDesk(id: string, x: number, z: number, sc: number): Desk {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(sc)
    this.scene.add(g)
    const c = document.createElement('canvas'), cw = this.room.v5 ? R5_MON.canvas : 1024 // v5: 1280 x 329 for the round-7 3.5 x 0.9 m screens
    c.width = cw; c.height = Math.round(cw * (this.room.v5 ? R5_MON.h / R5_MON.w : MON.H / MON.W))
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
    // the LED readout along the bottom of the monitor (the strategy's name and count: digital, changes rarely)
    const rc = document.createElement('canvas'); rc.width = 1024; rc.height = Math.round(1024 * ((MON.strip - 0.02) / MON.W))
    const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace; rt.anisotropy = t.anisotropy; rt.minFilter = THREE.LinearMipmapLinearFilter
    g.updateMatrixWorld(true)
    const d: Desk = { id, g, glow: null, led: null, kit: null, screens: [], canv: [c, rc], tex: [t, rt], anchor: g.localToWorld(ANCHOR()), lit: 0, flash: 0, deal: 0, target: g.localToWorld(TARGET()), tone: this.tones.get(id) ?? 'flat', slot: -1 }
    if (this.kit) this.dressKit(d)
    else if (!this.room.baked || this.kitFailed) this.dressProcedural(d) // baked mode: bare until the kit arrives
    return d
  }
  /**
   * Baked mode: a clone of the kit (geometry shared). Its desk material shares the room's uniforms but has its own desk
   * green level (uDeskK), so one desk can pulse; the underglow strip and the floor decal are per desk too. The live
   * monitor and readout canvases go onto the two SLOT planes.
   */
  private dressKit(d: Desk) {
    const K = this.kit!, root = K.scene.clone(), k = { value: KIT_GLOW.rest }, rest = { value: KIT_GLOW.rest }, col = { value: (K.u.uDesk.value as THREE.Color).clone() }, mats: THREE.Material[] = [], slots: THREE.Object3D[] = []
    let under: THREE.MeshBasicMaterial | null = null, decal: THREE.Mesh | null = null
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (m.name === 'DESK_KIT') m.material = new THREE.ShaderMaterial({ uniforms: { ...K.u, uDeskK: k, uDesk: col }, vertexShader: BAKED_VS, fragmentShader: BAKED_FS })
      else if (m.name === 'EMIS_desk_underglow') m.material = under = (m.material as THREE.MeshBasicMaterial).clone()
      else if (m.name === 'DECAL_floor' && K.decal) {
        m.material = new THREE.ShaderMaterial({
          uniforms: { tDecal: { value: K.decal }, uDeskK: k, uRestK: rest, uDesk: col, uWarm: K.u.uWarm, uShadow: K.u.uShadow, uGlowOnly: K.u.uGlowOnly }, vertexShader: BAKED_VS, fragmentShader: DECAL_FS,
          transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
        })
        m.renderOrder = -1; decal = m
      } else if (m.name === 'DECAL_floor') m.visible = false
      else if (m.name === 'SLOT_monitor_screen' || m.name === 'SLOT_monitor_readout') {
        const map = d.tex[m.name === 'SLOT_monitor_screen' ? 0 : 1]
        map.flipY = false; map.needsUpdate = true // glTF UVs (v down)
        m.material = new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false }); slots.push(m); d.screens.push(m)
      } else return
      mats.push(m.material as THREE.Material)
    })
    d.g.add(root)
    d.kit = { root, k, rest, col, under: under!, decal, slots, mats }
    this.mirrorKit(d)
    this.syncDecals()
  }
  /** The lamp sits on the inner side: kits right of centre are mirrored; their screens are flipped back (text never mirrors). */
  private mirrorKit(d: Desk) {
    if (!d.kit) return
    const sx = d.g.position.x >= 0 ? -1 : 1
    d.kit.root.scale.x = sx; for (const s of d.kit.slots) s.scale.x = sx
  }
  /** The procedural desk (flag off, or when the baked kit could not load). */
  private dressProcedural(d: Desk) {
    const M = this.deskMats, g = d.g, x = g.position.x
    const { W, H, T } = DESK, PL = 0.07 // plinth height
    // a chunky console: thick chamfered top, a solid body set back under the lip, a recessed plinth at the floor
    const slab = (pts: [number, number][], y0: number, y1: number, mat: THREE.Material) => {
      const sh = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, -b)))
      const geo = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }); geo.rotateX(-Math.PI / 2)
      return this.add(geo, mat, 0, y0, 0, g)
    }
    slab(deskOutline(), H - T, H, M.top)
    slab(deskOutline(0.1), PL, H - T, M.body)
    slab(deskOutline(0.16), 0, PL, M.bezel)
    // along each front-facing edge (the chamfers and the front): a subtle green LED line at the foot and a faint
    // amber light just under the top's lip (kept quiet so the event glows stand out)
    const led = new THREE.MeshBasicMaterial({ color: '#5cff98', toneMapped: false, transparent: true, opacity: 0.25 })
    const amber = new THREE.MeshBasicMaterial({ color: '#d39a55', toneMapped: false })
    const lip = new THREE.MeshBasicMaterial({ map: this.lipTex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    const edges = (o: [number, number][], from: number, to: number, fn: (mx: number, mz: number, len: number, ang: number) => void) => {
      for (let i = from; i < to; i++) { const a = o[i], b = o[(i + 1) % o.length]; fn((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(-(b[1] - a[1]), b[0] - a[0])) }
    }
    // sleek finish (all in the desk's existing materials, so it merges into the same draw calls): a thin brushed-metal
    // band along the top's edge, glossy side panels on the ends, and a drawer pedestal at each end of the front with
    // fine seams and metal pulls
    const bd = DESK.D / 2 - 0.1, bw = DESK.W / 2 - 0.1
    edges(deskOutline(), 1, 6, (mx, mz, len, ang) => { const m = this.add(new THREE.BoxGeometry(len, 0.022, 0.012), M.metal, mx, H - 0.014, mz, g); m.rotation.y = ang })
    for (const sx of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.014, H - T - PL - 0.04, DESK.D - 0.2 - DESK.C - 0.04), M.top, sx * (bw + 0.007), PL + (H - T - PL) / 2, -DESK.C / 2, g)
      const px = sx * (bw - DESK.C - 0.3), ph = H - T - PL - 0.03, py = PL + 0.01 + ph / 2, pz = bd + 0.012
      this.add(new THREE.BoxGeometry(0.56, ph, 0.024), M.body, px, py, pz - 0.012, g)
      for (let k = 1; k < 3; k++) this.add(new THREE.BoxGeometry(0.54, 0.008, 0.006), M.bezel, px, PL + 0.01 + (ph * k) / 3, pz + 0.001, g)
      for (let k = 0; k < 3; k++) this.add(new THREE.BoxGeometry(0.2, 0.012, 0.016), M.metal, px, PL + 0.01 + (ph * (k + 0.78)) / 3, pz + 0.008, g)
    }
    const body = deskOutline(0.1), foot = deskOutline(0.13)
    // the lit lip seen from the room: a thin warm line along the bottom of the top's front faces
    edges(deskOutline(), 2, 5, (mx, mz, len, ang) => { const m = this.add(new THREE.BoxGeometry(len, 0.016, 0.006), amber, mx, H - T + 0.01, mz, g); m.rotation.y = ang })
    edges(foot, 1, 6, (mx, mz, len, ang) => { const m = this.add(new THREE.BoxGeometry(len, 0.04, 0.03), led, mx, 0.035, mz, g); m.rotation.y = ang })
    edges(body, 2, 5, (mx, mz, len, ang) => {
      const n = [-Math.sin(ang), -Math.cos(ang)] // the edge's outward normal (x, z): the outline runs clockwise seen from above
      const s = this.add(new THREE.BoxGeometry(len, 0.014, 0.03), amber, mx + n[0] * 0.04, H - T - 0.012, mz + n[1] * 0.04, g); s.rotation.y = ang
      const f = this.add(new THREE.PlaneGeometry(len, 0.2), lip, mx + n[0] * 0.006, H - T - 0.1, mz + n[1] * 0.006, g); f.rotation.y = ang + Math.PI
    })
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.8, DESK.D + 1.8), new THREE.MeshBasicMaterial({ map: this.deskGlowTex, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.008, 0); g.add(glow)
    // one large flat monitor on a centre stand
    const [t, rt] = d.tex
    const MW = MON.W, MH = MON.H
    const SH = MON.strip, mg = new THREE.Group(); mg.position.set(0, H + MON.lift + SH + MH / 2, MON.z); g.add(mg)
    const bez = this.add(new THREE.BoxGeometry(MW + 0.06, MH + SH + 0.07, 0.05), new THREE.MeshStandardMaterial({ color: '#07080a', roughness: 0.35, metalness: 0.6 }), 0, -SH / 2, -0.03, mg); bez.renderOrder = 0
    const scr = this.add(new THREE.PlaneGeometry(MW, MH), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), 0, 0, 0, mg)
    // the LED readout along the bottom of the monitor
    const rd = this.add(new THREE.PlaneGeometry(MW, SH - 0.02), new THREE.MeshBasicMaterial({ map: rt, toneMapped: false }), 0, -MH / 2 - SH / 2, 0, mg)
    // a short, low stand: the monitor sits on the desk rather than floating above it
    this.add(new THREE.BoxGeometry(0.05, MON.lift + 0.12, 0.035), M.metal, 0, -MH / 2 - SH - MON.lift / 2 + 0.06, -0.07, mg)
    this.add(new THREE.BoxGeometry(0.46, 0.01, 0.2), M.metal, 0, -MH / 2 - SH - MON.lift + 0.007, -0.04, mg)
    const sglow = this.glowQuad(this.glowTex, MW * 1.15, 0.8, 0.22); sglow.position.set(0, H + 0.004, MON.z + 0.25); g.add(sglow)
    d.screens.push(scr, rd)
    // a slim keyboard and a mouse in front of the monitor (tiny boxes in existing materials: merged, no extra draw calls)
    this.add(new THREE.BoxGeometry(0.95, 0.018, 0.26), M.bezel, 0, H + 0.009, 0.22, g)
    this.add(new THREE.BoxGeometry(0.9, 0.004, 0.21), M.metal, 0, H + 0.02, 0.22, g)
    this.add(new THREE.BoxGeometry(0.07, 0.022, 0.11), M.bezel, 0.68, H + 0.011, 0.24, g)
    // chair (on the room side of the desk)
    const ch = new THREE.Group(); ch.position.set(0, 0, DESK.D / 2 + 0.42); g.add(ch)
    for (let i = 0; i < 5; i++) { const leg = this.add(new THREE.BoxGeometry(0.34, 0.03, 0.05), M.metal, 0, 0.06, 0, ch); leg.rotation.y = (i / 5) * Math.PI * 2; leg.translateX(0.16) }
    this.add(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 10), M.metal, 0, 0.26, 0, ch)
    this.add(new THREE.BoxGeometry(0.6, 0.1, 0.56), M.chair, 0, 0.47, 0, ch)
    const back = this.add(new THREE.BoxGeometry(0.56, 0.62, 0.1), M.chair, 0, 0.86, 0.27, ch); back.rotation.x = 0.12
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.05, 0.05, 0.38), M.chair, s * 0.31, 0.66, 0.02, ch)
    // a warm desk lamp on one corner
    const side = x < 0 ? 1 : -1, lx = side * (DESK.W / 2 - 0.2), lz = -0.2
    this.add(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 16), M.metal, lx, H + 0.015, lz, g)
    this.add(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 8), M.metal, lx, H + 0.17, lz, g)
    this.add(new THREE.CylinderGeometry(0.06, 0.11, 0.12, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd59a', toneMapped: false, side: THREE.DoubleSide }), lx, H + 0.35, lz, g)
    const lg = this.glowQuad(this.warmTex, 1.9, 1.6, 0.85); lg.position.set(lx, H + 0.004, lz); g.add(lg)
    glow.userData.keep = scr.userData.keep = rd.userData.keep = true
    this.mergeStatic(g)
    d.glow = glow; d.led = led
  }
  private placeDesk(d: Desk, x: number, z: number, sc: number) {
    d.g.position.set(x, 0, z); d.g.scale.setScalar(sc); this.mirrorKit(d); d.g.updateMatrixWorld(true)
    d.anchor.copy(d.g.localToWorld(this.slotted() ? this.monAnchor() : ANCHOR()))
    d.target.copy(d.g.localToWorld(TARGET()))
  }
  deskCanvases(id: string) { return this.desks.get(id)?.canv ?? [] }
  markScreens(id: string) { this.desks.get(id)?.tex.forEach((t) => (t.needsUpdate = true)) }
  setDeskLit(id: string, lit: number) { const d = this.desks.get(id); if (d) d.lit = lit }
  /** A new potential buy at this desk: a clear, short green pulse of its under-glow. */
  flashDesk(id: string) { const d = this.desks.get(id); if (d) d.flash = 1 }
  /** This desk's strategy entered a trade: a stronger, longer mint double pulse with a wider pool of light. */
  tradeDesk(id: string) { const d = this.desks.get(id); if (d) d.deal = 1 }
  /** Each desk's resting tone (its strategy's open P&L: up / down / flat); desks not in the map are flat. */
  /** v5: each desk's underglow brightness at rest (healthGlow's k: scaled by how much its open trades are up or down). */
  setDeskGlow(k: Record<string, number>) { this.glowK = new Map(Object.entries(k)) }
  private glowK = new Map<string, number>()
  setDeskTones(tones: Record<string, DeskTone>) {
    this.tones = new Map(Object.entries(tones))
    for (const d of this.desks.values()) d.tone = this.tones.get(d.id) ?? 'flat'
  }
  private tones = new Map<string, DeskTone>()

  /* ---------------- desk glow ---------------- */
  private ledBase = new THREE.Color('#5cff98')
  private ledDeal = new THREE.Color('#d2ffe4')
  private ledDealLin = new THREE.Color('#d2ffe4').convertSRGBToLinear()
  /** The resting tone's colours: the desk green (display value, as uDesk), the LED line, the underglow (linear). */
  private toneDesk = new THREE.Color(DESK_TONE.down).convertLinearToSRGB()
  private toneLed = new THREE.Color(DESK_TONE.down)
  private toneUnder: THREE.Color | null = null
  private tc = new THREE.Color()
  /**
   * Desk glow, green only, on a quiet baseline (faint pool and LED line): a little brighter and steady while the desk
   * has opportunities, barely there when it has none; a short pulse
   * for a new potential buy (1.6 s); a stronger mint double pulse with a wider pool when it enters a trade (3.2 s).
   * With reduced motion the events show as a steady brighter glow for the same time, without pulsing.
   */
  private stepFx(dt: number) {
    let buyMax = 0, dealMax = 0, di = 0
    const dp = this.baked?.floor.uniforms.uDeskP.value as THREE.Vector3[] | undefined
    for (const d of this.desks.values()) {
      d.flash = Math.max(0, d.flash - dt / 1.6)
      d.deal = Math.max(0, d.deal - dt / 3.2)
      let buy: number, deal: number
      if (this.reduced) { buy = d.flash > 0 ? 0.7 : 0; deal = d.deal > 0 ? 0.8 : 0 }
      else {
        buy = Math.sin(Math.min(1, (1 - d.flash) * 4) * Math.PI / 2) * d.flash // a quick rise, then fades out
        deal = d.deal > 0 ? (0.55 + 0.45 * Math.cos((1 - d.deal) * Math.PI * 4)) * Math.min(1, d.deal * 2.5) : 0 // two strong beats, then out
      }
      // the resting tone gives way to green while an event shows (fully green from DESK_TONE.ev of its strength on)
      const red = d.tone === 'down' ? 1 - Math.min(1, Math.max(buy, deal) / DESK_TONE.ev) : 0
      if (dp && di < dp.length) dp[di++].set(d.g.position.x, d.g.position.z, red)
      if (this.r5 && d.slot >= 0) this.stepUnderglow(d, buy, deal, dt)
      if (d.kit) { // baked desk: its own desk green (kit, floor decal) and underglow strip; subtle at rest, tinted by its tone
        const K = this.kit!
        d.kit.rest.value = KIT_GLOW.rest + KIT_GLOW.lit * d.lit + DESK_TONE.rest[d.tone]
        d.kit.k.value = d.kit.rest.value + KIT_GLOW.buy * buy + KIT_GLOW.deal * deal
        if (d.kit.decal && K.u.uGlowOnly.value) d.kit.decal.visible = d.kit.k.value > d.kit.rest.value + 0.02 // 10 desks: only while it pulses
        d.kit.col.value.copy(K.u.uDesk.value as THREE.Color).lerp(this.toneDesk, red)
        this.toneUnder ??= this.tc.copy(this.toneLed).convertSRGBToLinear().multiplyScalar(Math.max(K.under.r, K.under.g, K.under.b)).clone()
        d.kit.under.color.copy(K.under).lerp(this.toneUnder, red).multiplyScalar(KIT_GLOW.under + DESK_TONE.under[d.tone] + 0.15 * d.lit + 0.6 * buy + 0.8 * deal).lerp(this.ledDealLin, Math.min(1, deal) * 0.5)
      }
      if (d.glow && d.led) {
        const gm = d.glow.material as THREE.MeshBasicMaterial
        gm.opacity = Math.min(1, 0.07 + 0.11 * d.lit + 0.7 * buy + 0.95 * deal)
        d.glow.scale.setScalar(1 + 0.18 * buy + 0.4 * deal)
        d.led.opacity = Math.min(1, 0.2 + 0.12 * d.lit + (d.tone === 'flat' ? 0 : 0.06) + 0.65 * buy + deal)
        d.led.color.copy(this.ledBase).lerp(this.toneLed, red).lerp(this.ledDeal, Math.min(1, deal))
      }
      buyMax = Math.max(buyMax, buy); dealMax = Math.max(dealMax, deal)
    }
    if (dp) for (; di < dp.length; di++) dp[di].set(0, 1e3, 0)
    // the baked room's green light swells a little with the events (static under reduced motion)
    // the ticker scrolls slowly (both faces right to left); under reduced motion it stays still
    if (this.ticker && !this.reduced) for (const f of this.ticker.faces) f.mat.uniforms.uOff.value = (f.mat.uniforms.uOff.value + TICKER.speed * dt) % 1
    if (!this.reduced) for (const f of this.r5Tick.faces) f.tex.offset.x = (f.tex.offset.x + TICKER.speed * dt * f.tex.repeat.x) % 1 // v5: one turn = repeat.x strips
    // the rooftop beacons blink slowly (one colour scale each); steady under reduced motion and when dim
    if (!this.reduced) for (const x of this.beacons) if (x.tone !== 'dim') x.mat.color.copy(x.base).multiplyScalar(this.beaconK(x.b))
    const u = this.baked?.mat.uniforms ?? this.r5?.room.uniforms // v5: shared by the room and the desks
    if (u && !this.reduced) { u.uRingK.value = 1 + 0.3 * buyMax + 0.55 * dealMax; u.uWallK.value = 1 + 0.15 * buyMax + 0.4 * dealMax }
  }

  /** v5: a round-5 desk's underglow (UG_i): its strategy's open-trade health, eased, and green while an event pulses (R5_UG). */
  private stepUnderglow(d: Desk, buy: number, deal: number, dt: number) {
    const m = this.r5?.ugs[d.slot]?.material as THREE.MeshBasicMaterial | undefined
    if (!m) return
    const e = this.reduced ? 1 : 1 - Math.exp(-dt / R5_UG.ease), col = this.ugCol[d.slot]
    col.lerp(d.tone === 'down' ? this.ugDown : this.ugUp, e)
    this.ugK[d.slot] += ((this.glowK.get(d.id) ?? R5_UG.k[d.tone]) - this.ugK[d.slot]) * e
    const ev = Math.min(1, Math.max(buy, deal) / DESK_TONE.ev)
    m.color.copy(col).lerp(this.ugUp, ev).multiplyScalar(this.ugK[d.slot] + R5_UG.lit * d.lit + R5_UG.buy * buy + R5_UG.deal * deal)
  }

  /* ---------------- frame ---------------- */
  setSize(w: number, h: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h)
    // render at the screen's real pixel density (up to 2×, within a pixel budget), never below 1 CSS px; lite mode
    // only drops reflections and the extra density, so the picture never goes soft or grainy
    const dpr = window.devicePixelRatio || 1, cap = Math.sqrt(4.2e6 / (this.w * this.h))
    this.renderer.setPixelRatio(Math.max(Math.min(1, dpr), Math.min(dpr, cap, this.lite ? 1 : 2)))
    this.renderer.setSize(this.w, this.h, false)
    this.renderer.domElement.style.width = this.w + 'px'; this.renderer.domElement.style.height = this.h + 'px'
    this.cam.aspect = this.w / this.h
    // fit the lens so every desk (with its chair) is seen between the side panels, and the wall and ring above
    const base = Math.tan(THREE.MathUtils.degToRad(19)), a = this.cam.aspect
    const vt = Math.max(base, (this.needH * 1.03) / (this.inset * a), this.needV * 1.02)
    this.cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(vt))
    this.aim(Math.atan(vt))
    const pr = this.renderer.getPixelRatio()
    if (this.mirror) { this.mirror.getRenderTarget().setSize(Math.round(this.w * pr * 0.6), Math.round(this.h * pr * 0.6)); this.mirror.visible = !this.lite }
    if (this.floorMat) this.floorMat.opacity = this.lite ? 1 : 0.8
    if (this.lite) this.bakedLite() // the baked room has its reflections in the bake: no mirror at all
    this.cam.updateProjectionMatrix()
    this.renderOnce()
  }
  project(): Projected {
    const P = (v: THREE.Vector3) => { const p = v.clone().project(this.cam); return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h } }
    this.wallG.updateMatrixWorld(true)
    const a = P(this.wallG.localToWorld(new THREE.Vector3(-WALL.w / 2, WALL.h / 2, 0.01))), b = P(this.wallG.localToWorld(new THREE.Vector3(WALL.w / 2, -WALL.h / 2, 0.01)))
    const desks: Projected['desks'] = {}
    for (const d of this.desks.values()) {
      if (!d.g.visible) continue // v5: no slot, no tag
      const sl = this.slotted(), mw = sl ? this.r5?.mon?.w ?? R5_MON.w : MON.W
      const p = P(d.anchor), a = sl ? this.monAnchor() : ANCHOR(), l = P(d.g.localToWorld(a.clone().setX(-mw / 2))), r = P(d.g.localToWorld(a.setX(mw / 2)))
      desks[d.id] = { ...p, s: 10 / this.cam.position.distanceTo(d.anchor), w: Math.hypot(r.x - l.x, r.y - l.y) }
    }
    const ring = P(new THREE.Vector3(BASIN.x, RING_Y, BASIN.z))
    return { wall: { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y }, desks, ring }
  }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.clock.getDelta(); this.raf = requestAnimationFrame(this.loop) }
  stop() { this.running = false; cancelAnimationFrame(this.raf) }
  renderOnce() { this.renderer.render(this.scene, this.cam) }
  private loop = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.loop)
    const gap = now - this.last
    if (gap < (this.lite ? 40 : 31)) return // ~30 fps (≈24 on a slow device)
    this.last = now
    const dt = Math.min(0.1, gap / 1000)
    this.t += dt
    this.gapAvg = this.gapAvg * 0.9 + Math.min(gap, 1000) * 0.1
    if (!this.startedAt) this.startedAt = now
    // lite mode on a slow device: lower resolution, no floor reflections, ~24 fps
    if (!this.lite && this.gapAvg > 55 && now - this.startedAt > 4000) { this.lite = true; this.setSize(this.w, this.h) }
    this.stepFx(dt)
    this.onFrame?.()
    this.renderer.render(this.scene, this.cam)
    this.frames++
  }
  dispose() {
    this.stop(); this.disposed = true
    if (this.baked) {
      this.baked.tex.forEach((t) => this.dropTex(t)); this.dropTex(this.baked.r1Bright)
      this.baked.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; m?.map?.dispose() })
      this.baked = null
    }
    if (this.r5) {
      this.r5.tex.forEach((t) => this.dropTex(t))
      this.r5.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; m?.map?.dispose() })
      this.r5 = null; this.r5Tick.faces = []
    }
    this.kit?.tex.forEach((t) => this.dropTex(t)); this.kit = null
    this.ticker?.faces.forEach((f) => f.tex.dispose()); this.ticker = null
    this.sky.data.dispose(); this.sky.mats = []; this.beacons = []
    this.towers.tex?.dispose(); this.towers = { items: null, key: '', tex: null, roofs: {} }
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as any; if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.() })
    this.renderer.dispose(); this.renderer.domElement.remove()
  }
}
