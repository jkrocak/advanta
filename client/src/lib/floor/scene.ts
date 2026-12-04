/**
 * The 3D trading floor (Three.js, loaded lazily): a fixed, slightly elevated camera on an executive trading room.
 * Desks (one per strategy) in tidy rows facing a market wall (its live content is crisp HTML laid over the projected
 * screen, which is tilted to face the camera so the overlay lines up exactly), glass side walls and a static lit
 * ring in the ceiling. Desks with new opportunities flash their lights.
 * Presentation only: nothing here touches trading.
 */
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * The baked room (a Blender-baked shell: walls, ceiling, ring, windows and a polished floor, lit by three lighting
 * sheets mixed in one unlit shader) instead of the procedural one. Off by default until it is approved: flip this to
 * true to make it the default. `?room=baked` turns it on, `?room=procedural` forces it off, `?roomDay=0..1` sets its
 * brightness (1 = bright, about 0.15 = dark).
 */
export const BAKED_ROOM_DEFAULT = false
export interface RoomOptions { baked: boolean; day: number }
export function roomOptions(search = typeof location === 'undefined' ? '' : location.search): RoomOptions {
  const q = new URLSearchParams(search), room = q.get('room'), day = parseFloat(q.get('roomDay') ?? '')
  return { baked: room === 'baked' ? true : room === 'procedural' ? false : BAKED_ROOM_DEFAULT, day: Number.isFinite(day) ? Math.max(0, Math.min(1, day)) : 1 }
}
/**
 * Baked mode only: a wider view, so the room reads around the wall (the ring whole, the corner pillars and their green
 * lines beside it) instead of the 21.6-wide wall filling the space between the rails. `h` is the least half-width of
 * the view as a tangent from the camera (the desks and wall need about 0.6; the windows start near 0.73 and only clear
 * the rails at about 0.82, where the wall type gets too small); `floor` is the share of the spare height shown below
 * the front row (the lit floor) instead of above the wall. The camera position never moves (the floor bake needs it).
 */
const BAKED_FIT = { h: 0.75, floor: 0.3 }
/** The baked room's files (client/public/floor): the GLB carries the 2048 bright sheet; lite mode swaps in the 1k sheets. */
const BAKED_DIR = `${import.meta.env.BASE_URL ?? '/'}floor/`
const BAKED_FILES = { glb: 'lquid-room-r1.glb', full: { dark: 'room-dark.jpg', glow: 'room-glow.jpg' }, lite: { bright: 'room-bright-1k.jpg', dark: 'room-dark-1k.jpg', glow: 'room-glow-1k.jpg' } }
/**
 * The baked shell's mixing shader: base = mix(dark, bright, uDay); the green glow mask (R: ring, ceiling, aisle and
 * pillar lines; G: the wall display) is tinted and screen-blended on top. Everything is in display values and written
 * straight out (no tone mapping, no colour space conversion): what the bake shows is what ships.
 */
const BAKED_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const BAKED_FS = `uniform sampler2D tBright, tDark, tGlow; uniform float uDay, uRingK, uWallK; uniform vec3 uRing, uWall; varying vec2 vUv;
  void main(){
    vec3 base = mix(texture2D(tDark, vUv).rgb, texture2D(tBright, vUv).rgb, uDay), m = texture2D(tGlow, vUv).rgb;
    vec3 g = clamp(m.r * uRing * uRingK + m.g * uWall * uWallK, 0.0, 1.0);
    gl_FragColor = vec4(1.0 - (1.0 - base) * (1.0 - g), 1.0);
  }`

export interface Rect { left: number; top: number; width: number; height: number }
export interface Projected { wall: Rect; desks: Record<string, { x: number; y: number; s: number; w: number }>; ring: { x: number; y: number } }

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

interface Desk {
  id: string; g: THREE.Group; glow: THREE.Mesh; led: THREE.MeshBasicMaterial; screens: THREE.Mesh[]; canv: HTMLCanvasElement[]; tex: THREE.CanvasTexture[]
  anchor: THREE.Vector3; lit: number; flash: number; deal: number; target: THREE.Vector3
}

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
  private ringMat: THREE.ShaderMaterial | null = null
  private haloMat: THREE.ShaderMaterial | null = null
  /** The baked room, once loaded (null: loading, off, or failed and replaced by the procedural room). */
  private baked: { root: THREE.Object3D; mat: THREE.ShaderMaterial; slot: THREE.Object3D | null; panels: { m: THREE.MeshBasicMaterial; base: THREE.Color }[]; lite: boolean; tex: THREE.Texture[] } | null = null
  private disposed = false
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
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.1, 120)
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

    if (this.room.baked) { // the baked shell loads lazily; the procedural room is never built unless that fails
      this.wallG.position.set(WALL.cx, WALL.cy, WALL.z); this.scene.add(this.wallG)
      this.loadBaked()
    } else this.buildProcedural(this.scene)
  }
  /** The procedural room: floor mirror, walls, ceiling, coffers, wall frame, side glass and the static ring. */
  private buildProcedural(root: THREE.Object3D) {
    this.buildRoom(root)
    const ring = this.buildRing(root); this.ringMat = ring.core; this.haloMat = ring.halo
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && ((m.material as THREE.Material).type === 'ShaderMaterial' || m === (this.mirror as unknown))) m.userData.keep = true })
    this.mergeStatic(root) // the room is static: fewer draw calls
    this.setRing(1, 1) // a static lit ring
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
    for (const z of [-4.1, -0.9]) { const l = add(new THREE.PlaneGeometry(22, 0.05), new THREE.MeshBasicMaterial({ color: '#5cff98', transparent: true, opacity: 0.7, toneMapped: false }), 0, 0.004, z); l.rotation.x = -Math.PI / 2 }
    // back wall, ceiling
    add(new THREE.PlaneGeometry(2 * RX + 4, 13), this.std('#030504', 0.85, 0.1, 0.1), 0, 6, WALL.z - 1.3)
    // small warm downlights in the ceiling over the wall (as in the reference)
    const dl = new THREE.MeshBasicMaterial({ color: '#ffe3b8', toneMapped: false })
    for (let i = 0; i < 8; i++) { add(new THREE.BoxGeometry(0.5, 0.02, 0.2), dl, (i - 3.5) * (WALL.w / 7.6), CEIL - 0.02, WALL.z + 1.6) }
    for (let i = 0; i < 8; i++) { const q = this.glowQuad(this.warmTex, 1.6, 1.0, 0.35); q.rotation.x = Math.PI / 2; q.position.set((i - 3.5) * (WALL.w / 7.6), CEIL - 0.04, WALL.z + 1.6); root.add(q) }
    const ceil = add(new THREE.PlaneGeometry(2 * RX + 4, 40), this.std('#080c0a', 0.8, 0.1, 0.25), 0, CEIL, 0); ceil.rotation.x = Math.PI / 2
    // ceiling coffers: concentric dark rings with a faint light gap
    for (const [r, t] of [[RING_R + 0.95, 0.12], [RING_R + 2.6, 0.16]] as [number, number][]) { const c = add(new THREE.TorusGeometry(r, t, 10, 128), this.std('#0a0d0b', 0.6, 0.2, 0.1), BASIN.x, CEIL - 0.08, BASIN.z); c.rotation.x = Math.PI / 2 }
    for (const [r, o] of [[RING_R + 1.6, 0.9], [RING_R + 2.45, 0.6]] as [number, number][]) { const c = add(new THREE.TorusGeometry(r, 0.03, 6, 160), new THREE.MeshBasicMaterial({ color: '#7dffb0', transparent: true, opacity: o, toneMapped: false }), BASIN.x, CEIL - 0.04, BASIN.z); c.rotation.x = Math.PI / 2 }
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
   * Load the baked shell (only when the flag is on: nothing is fetched otherwise). SHELL and FLOOR get the mixing
   * shader; the EMIS_* glows stay their own unlit meshes; the live wall overlay lines up with WALL_SLOT (tilted with
   * wallG in aim()). Lite mode uses the 1k sheets. If anything fails, the procedural room is built instead.
   */
  private loadBaked() {
    const lite = this.lite
    ;(async () => {
      // the loader chunk, the GLB and the sheets all download at once
      const set = lite ? BAKED_FILES.lite : BAKED_FILES.full
      const glb = fetch(BAKED_DIR + BAKED_FILES.glb).then((r) => { if (!r.ok) throw new Error(`${BAKED_FILES.glb}: ${r.status}`); return r.arrayBuffer() })
      const [{ GLTFLoader }, buf, dark, glow, bright1k] = await Promise.all([
        import('three/examples/jsm/loaders/GLTFLoader.js'), glb, this.sheet(set.dark), this.sheet(set.glow), lite ? this.sheet(BAKED_FILES.lite.bright) : Promise.resolve(null),
      ])
      const gltf = await new GLTFLoader().parseAsync(buf, BAKED_DIR)
      if (this.disposed) { [dark, glow, bright1k].forEach((t) => this.dropTex(t)); return }
      const color = (hex: string) => new THREE.Color(hex).convertLinearToSRGB() // display values, as baked
      const mat = new THREE.ShaderMaterial({
        uniforms: { tBright: { value: bright1k }, tDark: { value: dark }, tGlow: { value: glow }, uDay: { value: this.room.day }, uRing: { value: color('#5cff98') }, uRingK: { value: 1 }, uWall: { value: color('#3ED67A') }, uWallK: { value: 1 } },
        vertexShader: BAKED_VS, fragmentShader: BAKED_FS,
      })
      let slot: THREE.Object3D | null = null
      const panels: { m: THREE.MeshBasicMaterial; base: THREE.Color }[] = []
      gltf.scene.traverse((o) => {
        if (o.name === 'WALL_SLOT') slot = o
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const om = m.material as THREE.MeshBasicMaterial
        if (om.name === 'BAKED_room') {
          if (om.map && om.map !== mat.uniforms.tBright.value) { if (mat.uniforms.tBright.value) this.dropTex(om.map); else mat.uniforms.tBright.value = this.asSheet(om.map) }
          om.dispose(); m.material = mat; return
        }
        om.fog = false; om.toneMapped = false // the bake's colours as they are
        if (m.name === 'EMIS_ceiling_panels') panels.push({ m: om, base: om.color.clone() })
      })
      this.baked = { root: gltf.scene, mat, slot, panels, lite, tex: [mat.uniforms.tBright.value, dark, glow] }
      this.scene.add(gltf.scene)
      this.setRoomDay(this.room.day)
      this.aim(THREE.MathUtils.degToRad(this.cam.fov / 2)) // re-square the wall (and its slot)
      if (this.lite) this.bakedLite()
      this.renderOnce()
    })().catch((e) => {
      if (this.disposed) return
      console.warn('[floor] baked room unavailable, using the procedural room', e)
      this.baked = null; this.room.baked = false // the procedural room, with its own fit
      const g = new THREE.Group(); this.scene.add(g); this.buildProcedural(g)
      this.measureNeed(); this.setSize(this.w, this.h)
    })
  }
  /** Lite mode (a slow device): swap the 2048 sheets for the 1k ones and free the big ones. */
  private bakedLite() {
    const b = this.baked
    if (!b || b.lite || this.disposed) return
    b.lite = true
    const L = BAKED_FILES.lite
    Promise.all([this.sheet(L.bright), this.sheet(L.dark), this.sheet(L.glow)]).then((ts) => {
      if (this.disposed || this.baked !== b) { ts.forEach((t) => this.dropTex(t)); return }
      const u = b.mat.uniforms
      b.tex.forEach((t) => this.dropTex(t))
      ;[u.tBright.value, u.tDark.value, u.tGlow.value] = ts; b.tex = ts
    }).catch(() => { b.lite = false }) // keep the full sheets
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
  private buildRing(root: THREE.Object3D) {
    const vs = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
    const fs = (halo: boolean) => `
      uniform float uProg; uniform float uFade; uniform float uTime; varying vec3 vP;
      void main(){
        vec2 q = normalize(vP.xy);
        float d = acos(clamp(dot(q, vec2(0.0, 1.0)), -1.0, 1.0)); // 0 at the back, PI at the front, both sides
        float reach = uProg * 3.14159;
        float lit = 1.0 - smoothstep(reach - 0.01, reach + 0.06, d);
        float head = exp(-pow((reach - d) * 7.0, 2.0)) * step(0.001, uProg) * (1.0 - step(0.999, uProg));
        float b = lit * uFade;
        vec3 off = vec3(0.035, 0.12, 0.065), on = vec3(0.62, 1.0, 0.55);
        vec3 col = mix(off, on * (0.85 + 0.15 * sin(uTime * 2.0 + d * 6.0)), b) + vec3(0.8, 1.0, 0.8) * head * 0.9;
        ${halo ? 'float e = 1.0 - abs(length(vP.xy) - ' + RING_R.toFixed(2) + ') / 0.6; gl_FragColor = vec4(on * 0.75, max(0.0, e) * max(0.0, e) * (b * 0.8 + head * 0.6 + 0.05));' : 'gl_FragColor = vec4(col, 1.0);'}
        #include <colorspace_fragment>
      }`
    const u = () => ({ uProg: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 } })
    const core = new THREE.ShaderMaterial({ uniforms: u(), vertexShader: vs, fragmentShader: fs(false), toneMapped: false, side: THREE.DoubleSide })
    const halo = new THREE.ShaderMaterial({ uniforms: u(), vertexShader: vs, fragmentShader: fs(true), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
    const g = new THREE.Group(); g.position.set(BASIN.x, RING_Y, BASIN.z); g.rotation.x = -Math.PI / 2; root.add(g)
    // housing (dark metal), lit core, soft halo
    // a slim lit band set into a dark ceiling coffer (the coffer disc sits just above it)
    this.add(new THREE.CircleGeometry(RING_R + 0.9, 96), this.std('#060807', 0.7, 0.3, 0.2), 0, 0, 0.3, g).rotation.x = Math.PI
    this.add(new THREE.RingGeometry(RING_R - 0.16, RING_R + 0.16, 220), core, 0, 0, 0, g)
    this.add(new THREE.RingGeometry(RING_R - 0.55, RING_R + 0.6, 160), halo, 0, 0, -0.02, g)
    return { core, halo }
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
    if (ids.join('|') === this.deskOrder.join('|')) return
    if ([...ids].sort().join('|') === [...this.deskOrder].sort().join('|')) { // same desks, new ranking: move them
      this.deskOrder = [...ids]
      const pos = this.layout(ids.length)
      ids.forEach((id, i) => this.placeDesk(this.desks.get(id)!, pos[i].x, pos[i].z, pos[i].s))
      this.measureNeed(); if (this.w > 1) this.setSize(this.w, this.h)
      return
    }
    for (const d of this.desks.values()) { this.scene.remove(d.g); d.tex.forEach((t) => t.dispose()) }
    this.desks.clear(); this.deskOrder = [...ids]
    const pos = this.layout(ids.length)
    ids.forEach((id, i) => this.desks.set(id, this.buildDesk(id, pos[i].x, pos[i].z, pos[i].s)))
    this.measureNeed(); if (this.w > 1) this.setSize(this.w, this.h)
  }
  /** How wide/tall (as view tangents from the camera) the room content is: desks with chairs, the wall, the ring. */
  private measureNeed() {
    this.cam.position.copy(CAM); this.cam.lookAt(LOOK); this.cam.updateMatrixWorld(); const inv = this.cam.matrixWorldInverse
    let nh = Math.abs(WALL.w / 2 + 0.3) / Math.abs(WALL.z - CAM.z), top = -9, bot = 9
    // the wall (with its frame) and every desk must be in view; the ceiling ring may run off the top edge
    const pts: THREE.Vector3[] = [new THREE.Vector3(0, WALL.cy + WALL.h / 2 + 0.3, WALL.z), new THREE.Vector3(0, RING_Y, BASIN.z + RING_R)]
    for (const d of this.desks.values()) {
      for (const x of [-DESK.W / 2, DESK.W / 2]) for (const z of [-DESK.D / 2, DESK.D / 2]) for (const y of [0, ANCHOR().y + 0.45]) pts.push(d.g.localToWorld(new THREE.Vector3(x, y, z)))
      for (const x of [-0.4, 0.4]) pts.push(d.g.localToWorld(new THREE.Vector3(x, 0, 1.4))) // the chair's base
    }
    for (const p of pts) { const c = p.clone().applyMatrix4(inv); const dz = -c.z; if (dz <= 0.1) continue; nh = Math.max(nh, Math.abs(c.x) / dz); const a = Math.atan2(c.y, dz); top = Math.max(top, a); bot = Math.min(bot, a) }
    this.top = top; this.bot = bot
    if (this.room.baked) nh = Math.max(nh, BAKED_FIT.h)
    this.needH = nh; this.needV = Math.tan((top - bot) / 2)
    this.aim(Math.atan(this.needV))
  }
  /**
   * Tilt the camera so the nearest desks sit at the bottom edge of the view (any spare height goes to the ceiling
   * above the wall, as in the reference), then square the wall screen to the camera.
   */
  private aim(half: number) {
    this.cam.position.copy(CAM); this.cam.lookAt(LOOK)
    const floor = this.room.baked ? BAKED_FIT.floor * Math.max(0, 2 * half - (this.top - this.bot)) : 0 // baked: some spare height shows the lit floor in front
    this.cam.rotateX(this.bot - floor + half * 0.985); this.cam.updateMatrixWorld()
    // the wall screen faces the camera square-on, so it projects to an exact rectangle and the HTML overlay fits it
    const f = this.cam.getWorldDirection(new THREE.Vector3())
    this.wallG.lookAt(this.wallG.position.clone().sub(f)); this.wallG.updateMatrixWorld(true)
    if (this.baked?.slot) { this.baked.slot.quaternion.copy(this.wallG.quaternion); this.baked.slot.updateMatrixWorld(true) } // the baked frame follows
  }
  /** The share of the canvas width the room is actually seen through (the side panels cover the rest). */
  setInset(frac: number) { const f = Math.max(0.3, Math.min(1, frac)); if (Math.abs(f - this.inset) > 0.005) { this.inset = f; this.setSize(this.w, this.h) } }
  private buildDesk(id: string, x: number, z: number, sc: number): Desk {
    const M = this.deskMats, g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(sc)
    this.scene.add(g)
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
    const screens: THREE.Mesh[] = [], canv: HTMLCanvasElement[] = [], tex: THREE.CanvasTexture[] = []
    const MW = MON.W, MH = MON.H
    const SH = MON.strip, mg = new THREE.Group(); mg.position.set(0, H + MON.lift + SH + MH / 2, MON.z); g.add(mg)
    const bez = this.add(new THREE.BoxGeometry(MW + 0.06, MH + SH + 0.07, 0.05), new THREE.MeshStandardMaterial({ color: '#07080a', roughness: 0.35, metalness: 0.6 }), 0, -SH / 2, -0.03, mg); bez.renderOrder = 0
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * (MH / MW))
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
    const scr = this.add(new THREE.PlaneGeometry(MW, MH), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), 0, 0, 0, mg)
    // the LED readout along the bottom of the monitor (the strategy's name and count: digital, changes rarely)
    const rc = document.createElement('canvas'); rc.width = 1024; rc.height = Math.round(1024 * ((SH - 0.02) / MW))
    const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace; rt.anisotropy = t.anisotropy; rt.minFilter = THREE.LinearMipmapLinearFilter
    const rd = this.add(new THREE.PlaneGeometry(MW, SH - 0.02), new THREE.MeshBasicMaterial({ map: rt, toneMapped: false }), 0, -MH / 2 - SH / 2, 0, mg)
    // a short, low stand: the monitor sits on the desk rather than floating above it
    this.add(new THREE.BoxGeometry(0.05, MON.lift + 0.12, 0.035), M.metal, 0, -MH / 2 - SH - MON.lift / 2 + 0.06, -0.07, mg)
    this.add(new THREE.BoxGeometry(0.46, 0.01, 0.2), M.metal, 0, -MH / 2 - SH - MON.lift + 0.007, -0.04, mg)
    const sglow = this.glowQuad(this.glowTex, MW * 1.15, 0.8, 0.22); sglow.position.set(0, H + 0.004, MON.z + 0.25); g.add(sglow)
    screens.push(scr, rd); canv.push(c, rc); tex.push(t, rt)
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
    g.updateMatrixWorld(true)
    const anchor = g.localToWorld(ANCHOR()), target = g.localToWorld(TARGET())
    glow.userData.keep = scr.userData.keep = rd.userData.keep = true
    this.mergeStatic(g)
    return { id, g, glow, led, screens, canv, tex, anchor, lit: 0, flash: 0, deal: 0, target }
  }
  private placeDesk(d: Desk, x: number, z: number, sc: number) {
    d.g.position.set(x, 0, z); d.g.scale.setScalar(sc); d.g.updateMatrixWorld(true)
    d.anchor.copy(d.g.localToWorld(ANCHOR()))
    d.target.copy(d.g.localToWorld(TARGET()))
  }
  deskCanvases(id: string) { return this.desks.get(id)?.canv ?? [] }
  markScreens(id: string) { this.desks.get(id)?.tex.forEach((t) => (t.needsUpdate = true)) }
  setDeskLit(id: string, lit: number) { const d = this.desks.get(id); if (d) d.lit = lit }
  /** A new potential buy at this desk: a clear, short green pulse of its under-glow. */
  flashDesk(id: string) { const d = this.desks.get(id); if (d) d.flash = 1 }
  /** This desk's strategy entered a trade: a stronger, longer mint double pulse with a wider pool of light. */
  tradeDesk(id: string) { const d = this.desks.get(id); if (d) d.deal = 1 }

  /* ---------------- timer ring, drop, splash ---------------- */
  /** prog 0..1 = how far the light has swept round from the back; fade 0..1 = overall brightness. */
  setRing(prog: number, fade: number) {
    for (const m of [this.ringMat, this.haloMat]) if (m) { m.uniforms.uProg.value = prog; m.uniforms.uFade.value = fade }
  }
  private ledBase = new THREE.Color('#5cff98')
  private ledDeal = new THREE.Color('#d2ffe4')
  /**
   * Desk glow, green only, on a quiet baseline (faint pool and LED line): a little brighter and steady while the desk
   * has opportunities, barely there when it has none; a short pulse
   * for a new potential buy (1.6 s); a stronger mint double pulse with a wider pool when it enters a trade (3.2 s).
   * With reduced motion the events show as a steady brighter glow for the same time, without pulsing.
   */
  private stepFx(dt: number) {
    let buyMax = 0, dealMax = 0
    for (const d of this.desks.values()) {
      d.flash = Math.max(0, d.flash - dt / 1.6)
      d.deal = Math.max(0, d.deal - dt / 3.2)
      let buy: number, deal: number
      if (this.reduced) { buy = d.flash > 0 ? 0.7 : 0; deal = d.deal > 0 ? 0.8 : 0 }
      else {
        buy = Math.sin(Math.min(1, (1 - d.flash) * 4) * Math.PI / 2) * d.flash // a quick rise, then fades out
        deal = d.deal > 0 ? (0.55 + 0.45 * Math.cos((1 - d.deal) * Math.PI * 4)) * Math.min(1, d.deal * 2.5) : 0 // two strong beats, then out
      }
      const gm = d.glow.material as THREE.MeshBasicMaterial
      gm.opacity = Math.min(1, 0.07 + 0.11 * d.lit + 0.7 * buy + 0.95 * deal)
      d.glow.scale.setScalar(1 + 0.18 * buy + 0.4 * deal)
      d.led.opacity = Math.min(1, 0.2 + 0.12 * d.lit + 0.65 * buy + deal)
      d.led.color.copy(this.ledBase).lerp(this.ledDeal, Math.min(1, deal))
      buyMax = Math.max(buyMax, buy); dealMax = Math.max(dealMax, deal)
    }
    // the baked room's green light swells a little with the events (static under reduced motion)
    const u = this.baked?.mat.uniforms
    if (u && !this.reduced) { u.uRingK.value = 1 + 0.3 * buyMax + 0.55 * dealMax; u.uWallK.value = 1 + 0.15 * buyMax + 0.4 * dealMax }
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
      const p = P(d.anchor), a = ANCHOR(), l = P(d.g.localToWorld(a.clone().setX(-MON.W / 2))), r = P(d.g.localToWorld(a.setX(MON.W / 2)))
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
      this.baked.tex.forEach((t) => this.dropTex(t))
      this.baked.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; m?.map?.dispose() })
      this.baked = null
    }
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as any; if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.() })
    this.renderer.dispose(); this.renderer.domElement.remove()
  }
}
