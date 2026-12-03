/**
 * The 3D trading floor (Three.js, loaded lazily): a fixed, slightly elevated camera on an executive trading room.
 * Independent desks (one per strategy) around a shallow lit water basin, a market-wall frame at the back (its live
 * content is crisp HTML laid over the projected rectangle), glass side walls with city windows, and a ceiling ring
 * that is the five-minute timer: its light sweeps from the back round both sides, meets at the front, a drop falls
 * into the basin and splashes, small droplets arc to the desks with new opportunities, then the ring fades.
 * Presentation only: nothing here touches trading.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export interface Rect { left: number; top: number; width: number; height: number }
export interface Projected { wall: Rect; desks: Record<string, { x: number; y: number; s: number }>; ring: { x: number; y: number } }

const BASIN = new THREE.Vector3(0, 0, -1.4)
const BASIN_R = 2.05
const RING_Y = 6.5, RING_R = 3.5, CEIL = RING_Y + 0.4
const WALL = { cx: 0, cy: 3.35, z: -9.6, w: 12.4, h: 3.85 }
const CAM = new THREE.Vector3(0, 5.5, 14), LOOK = new THREE.Vector3(0, 1.5, -2.4)
const GREEN = new THREE.Color('#3ED67A')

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
  id: string; g: THREE.Group; glow: THREE.Mesh; strip: THREE.Mesh; screens: THREE.Mesh[]; canv: HTMLCanvasElement[]; tex: THREE.CanvasTexture[]
  anchor: THREE.Vector3; lit: number; flash: number; target: THREE.Vector3
}
interface Fly { m: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t0: number; T: number; lift: number; id: string; hit?: (id: string) => void; done: boolean }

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
  private deskScale = 1
  private ringMat: THREE.ShaderMaterial
  private haloMat: THREE.ShaderMaterial
  private waterMat: THREE.ShaderMaterial
  private imp: THREE.Vector4[] = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0))
  private impIx = 0
  private dropMesh: THREE.Mesh
  private drop: { t0: number; quiet: boolean; targets: string[]; hit: (id: string) => void; done: () => void } | null = null
  private crown: THREE.InstancedMesh
  private crownT0 = -99
  private flies: Fly[] = []
  private flyGeo = new THREE.SphereGeometry(0.075, 14, 10)
  private flyMat: THREE.MeshStandardMaterial
  private basinLight: THREE.PointLight
  private glowTex = radialTex([[0, 'rgba(62,214,122,0.9)'], [0.35, 'rgba(46,190,100,0.35)'], [1, 'rgba(20,90,45,0)']])
  private warmTex = radialTex([[0, 'rgba(255,214,150,0.95)'], [0.4, 'rgba(255,190,120,0.3)'], [1, 'rgba(255,170,100,0)']])
  private raf = 0
  private running = false
  private last = 0
  private gapAvg = 33
  private w = 1; private h = 1
  private t = 0
  lite = false
  onFrame: (() => void) | null = null

  constructor(private host: HTMLElement, private reduced: boolean) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor('#050806')
    this.renderer.domElement.className = 'tf-canvas'
    host.appendChild(this.renderer.domElement)
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.1, 120)
    this.cam.position.copy(CAM); this.cam.lookAt(LOOK)
    const pm = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.fog = new THREE.Fog('#050806', 22, 48)
    this.scene.environmentIntensity = 0.55

    // light: a soft neutral fill, a warm key from above, green from the basin and the ring
    this.scene.add(new THREE.HemisphereLight('#cfe6d6', '#0a160e', 0.32))
    const key = new THREE.DirectionalLight('#fff1de', 0.75); key.position.set(4, 11, 9); this.scene.add(key)
    this.basinLight = new THREE.PointLight('#3ED67A', 26, 11, 2); this.basinLight.position.set(BASIN.x, 1.1, BASIN.z); this.scene.add(this.basinLight)
    const ringLight = new THREE.PointLight('#b8ffcc', 14, 13, 2); ringLight.position.set(0, RING_Y - 0.4, BASIN.z); this.scene.add(ringLight)

    this.buildRoom()
    this.buildBasin()
    const ring = this.buildRing(); this.ringMat = ring.core; this.haloMat = ring.halo
    this.waterMat = (this.scene.getObjectByName('water') as THREE.Mesh).material as THREE.ShaderMaterial
    // the main drop and the crown
    this.dropMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 18), new THREE.MeshPhysicalMaterial({ color: '#9dffc4', emissive: '#1f8a4a', emissiveIntensity: 0.6, roughness: 0.04, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.92, envMapIntensity: 1.4 }))
    this.dropMesh.visible = false; this.scene.add(this.dropMesh)
    this.flyMat = new THREE.MeshStandardMaterial({ color: '#b5ffd0', emissive: '#2fbf68', emissiveIntensity: 0.9, roughness: 0.05, transparent: true, opacity: 0.95 })
    this.crown = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), this.flyMat, 22); this.crown.visible = false; this.scene.add(this.crown)
  }

  /* ---------------- room ---------------- */
  private std(color: string, rough = 0.5, metal = 0.2, env = 0.35) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: env }) }
  private add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.scene) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m }
  private glowQuad(tex: THREE.Texture, sx: number, sz: number, opacity: number, color = '#ffffff') {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    m.rotation.x = -Math.PI / 2; return m
  }
  private buildRoom() {
    // polished dark floor with fine inlay rings around the basin
    const floor = this.add(new THREE.PlaneGeometry(70, 70), this.std('#040605', 0.22, 0.7, 0.45)); floor.rotation.x = -Math.PI / 2
    for (const [r, a] of [[3.15, 0.5], [3.3, 0.18], [6.2, 0.14], [9.4, 0.08]] as [number, number][]) {
      const ring = this.add(new THREE.RingGeometry(r, r + 0.035, 128), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: a, toneMapped: false }), BASIN.x, 0.004, BASIN.z); ring.rotation.x = -Math.PI / 2
    }
    const pool = this.glowQuad(this.glowTex, 12, 12, 0.55); pool.position.set(BASIN.x, 0.006, BASIN.z); this.scene.add(pool)
    // back wall, ceiling
    this.add(new THREE.PlaneGeometry(40, 12), this.std('#060807', 0.8, 0.1, 0.15), 0, 5, -10.2)
    const ceil = this.add(new THREE.PlaneGeometry(40, 40), this.std('#070908', 0.8, 0.1, 0.2), 0, CEIL, 0); ceil.rotation.x = Math.PI / 2
    // ceiling coffers: concentric dark rings with a faint light gap
    for (const [r, t] of [[RING_R + 0.95, 0.12], [RING_R + 2.6, 0.16]] as [number, number][]) { const c = this.add(new THREE.TorusGeometry(r, t, 10, 128), this.std('#101412', 0.4, 0.6), BASIN.x, CEIL - 0.08, BASIN.z); c.rotation.x = Math.PI / 2 }
    for (const [r, o] of [[RING_R + 1.6, 0.5], [RING_R + 2.45, 0.28]] as [number, number][]) { const c = this.add(new THREE.TorusGeometry(r, 0.03, 6, 160), new THREE.MeshBasicMaterial({ color: '#7dffb0', transparent: true, opacity: o, toneMapped: false }), BASIN.x, CEIL - 0.04, BASIN.z); c.rotation.x = Math.PI / 2 }
    // market wall frame (the live content is HTML on top of the screen)
    const frame = this.std('#111614', 0.35, 0.7)
    this.add(new THREE.BoxGeometry(WALL.w + 0.36, WALL.h + 0.36, 0.16), frame, WALL.cx, WALL.cy, WALL.z - 0.1)
    this.add(new THREE.PlaneGeometry(WALL.w, WALL.h), new THREE.MeshBasicMaterial({ color: '#031009', toneMapped: false }), WALL.cx, WALL.cy, WALL.z + 0.0)
    const edge = new THREE.MeshBasicMaterial({ color: '#5bf095', toneMapped: false, transparent: true, opacity: 0.85 })
    for (const s of [-1, 1]) {
      this.add(new THREE.BoxGeometry(WALL.w + 0.3, 0.025, 0.02), edge, WALL.cx, WALL.cy + s * (WALL.h / 2 + 0.12), WALL.z + 0.02)
      this.add(new THREE.BoxGeometry(0.025, WALL.h + 0.26, 0.02), edge, WALL.cx + s * (WALL.w / 2 + 0.15), WALL.cy, WALL.z + 0.02)
    }
    const halo = this.glowQuad(this.glowTex, WALL.w * 1.5, WALL.h * 2.2, 0.16); halo.rotation.x = 0; halo.position.set(WALL.cx, WALL.cy, WALL.z - 0.2); this.scene.add(halo)
    // glass walls with city windows at the sides, between dark pillars with warm up-lights
    for (const s of [-1, 1]) {
      const city = cityTex(s > 0 ? 7 : 3)
      for (let k = 0; k < 3; k++) {
        const z = -8.6 + k * 3.2, x = s * 10.4
        const win = this.add(new THREE.PlaneGeometry(3.0, 7.2), new THREE.MeshBasicMaterial({ map: city, toneMapped: false, color: '#c9d8cf' }), x, 3.8, z); win.rotation.y = -s * Math.PI / 2
        const glass = this.add(new THREE.PlaneGeometry(3.0, 7.2), new THREE.MeshPhysicalMaterial({ color: '#0d1a14', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, envMapIntensity: 1.2 }), x - s * 0.04, 3.8, z); glass.rotation.y = -s * Math.PI / 2
        this.add(new THREE.BoxGeometry(0.5, 8, 0.5), this.std('#0e1210', 0.45, 0.5), x, 4, z + 1.6)
        const up = this.glowQuad(this.warmTex, 1.0, 2.6, 0.35); up.rotation.set(0, -s * Math.PI / 2, 0); up.position.set(x - s * 0.27, 1.6, z + 1.6); this.scene.add(up)
      }
      // back corner glass panes beside the wall
      const pane = this.add(new THREE.PlaneGeometry(3.4, 7.6), new THREE.MeshBasicMaterial({ map: city, toneMapped: false, color: '#aebfb4' }), s * 8.5, 3.9, -10.1)
      pane.scale.x = 1
      this.add(new THREE.BoxGeometry(0.12, 7.8, 0.12), this.std('#151a17', 0.4, 0.6), s * 6.75, 3.9, -10.0)
      // the front side walls (solid, darker) and big plants
      this.add(new THREE.PlaneGeometry(14, 9), this.std('#0a0c0b', 0.8, 0.1), s * 10.5, 4.5, 7).rotation.y = -s * Math.PI / 2
      for (const z of [-7.4, -1.6, 4.4]) this.plant(s * 9.1, z, 1.25)
      this.plant(s * 6.2, -8.9, 1.05)
    }
    // ceiling light strips along the side walls
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.08, 0.04, 18), new THREE.MeshBasicMaterial({ color: '#c8ffd8', toneMapped: false, transparent: true, opacity: 0.6 }), s * 8.6, CEIL - 0.06, -1)
  }
  private plant(x: number, z: number, s: number) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); this.scene.add(g)
    this.add(new THREE.CylinderGeometry(0.34, 0.26, 0.62, 20), this.std('#1a1d1b', 0.35, 0.4), 0, 0.31, 0, g)
    const leaf = this.std('#1d5a2b', 0.6, 0.05, 0.25), leaf2 = this.std('#2b7a39', 0.55, 0.05, 0.25)
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, r = 0.08 + (i % 4) * 0.07, h = 0.75 + (i % 5) * 0.16
      const m = this.add(new THREE.ConeGeometry(0.12, 0.85, 5), i % 2 ? leaf : leaf2, Math.cos(a) * r, 0.62 + h * 0.5, Math.sin(a) * r, g)
      m.rotation.set(Math.sin(a) * 0.55, a, Math.cos(a) * 0.55)
    }
  }
  private buildBasin() {
    // a shallow, low-profile dark stone basin with a smooth rim and green underwater light
    const prof = [[BASIN_R - 0.05, 0], [BASIN_R + 0.32, 0], [BASIN_R + 0.36, 0.05], [BASIN_R + 0.36, 0.3], [BASIN_R + 0.3, 0.36], [BASIN_R + 0.02, 0.36], [BASIN_R - 0.02, 0.3]].map(([r, y]) => new THREE.Vector2(r, y))
    const rim = this.add(new THREE.LatheGeometry(prof, 96), this.std('#1a1f1c', 0.22, 0.55, 0.9), BASIN.x, 0, BASIN.z)
    rim.name = 'rim'
    const lip = this.add(new THREE.TorusGeometry(BASIN_R + 0.17, 0.012, 6, 160), new THREE.MeshBasicMaterial({ color: '#8dffb8', toneMapped: false, transparent: true, opacity: 0.8 }), BASIN.x, 0.365, BASIN.z); lip.rotation.x = Math.PI / 2
    const base = this.add(new THREE.TorusGeometry(BASIN_R + 0.37, 0.02, 6, 160), new THREE.MeshBasicMaterial({ color: '#3ED67A', toneMapped: false, transparent: true, opacity: 0.7 }), BASIN.x, 0.02, BASIN.z); base.rotation.x = Math.PI / 2
    const water = new THREE.Mesh(new THREE.CircleGeometry(BASIN_R + 0.02, 96), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uImp: { value: this.imp }, uGlow: { value: 0 }, uR: { value: BASIN_R } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform float uTime; uniform vec4 uImp[4]; uniform float uGlow; uniform float uR; varying vec2 vP;
        void main(){
          vec2 p = vP / uR; float r = length(p);
          float h = sin(p.x*7.0 + uTime*0.8)*0.5 + sin(p.y*9.0 - uTime*1.05)*0.5 + sin((p.x-p.y)*13.0 + uTime*1.6)*0.35 + sin(r*22.0 - uTime*1.3)*0.25;
          float ring = 0.0;
          for (int i = 0; i < 4; i++) { float age = uTime - uImp[i].z; if (age > 0.0 && age < 5.0) { float d = length(p - uImp[i].xy); float f = age * 0.42; float k = exp(-pow((d - f) * 9.0, 2.0)) * (1.0 - age / 5.0) * uImp[i].w; ring += k * (0.6 + 0.4 * sin((d - f) * 70.0)); } }
          vec3 deep = vec3(0.004, 0.06, 0.025), mid = vec3(0.03, 0.36, 0.15), hi = vec3(0.55, 1.0, 0.7);
          vec3 col = mix(mid, deep, smoothstep(0.0, 1.05, r));
          col += vec3(0.08, 0.5, 0.22) * (0.35 + 0.65 * uGlow) * smoothstep(1.0, 0.0, r) * 0.6;
          col += hi * (0.045 * max(0.0, h)) * (0.5 + 0.5 * r);
          col += hi * ring * 0.55;
          col += vec3(0.25, 0.95, 0.5) * smoothstep(0.86, 1.0, r) * 0.35;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      toneMapped: false,
    }))
    water.name = 'water'; water.rotation.x = -Math.PI / 2; water.position.set(BASIN.x, 0.3, BASIN.z); this.scene.add(water)
  }
  private buildRing() {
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
        ${halo ? 'float e = 1.0 - abs(length(vP.xy) - ' + RING_R.toFixed(2) + ') / 0.6; gl_FragColor = vec4(on * 0.6, max(0.0, e) * max(0.0, e) * (b * 0.5 + head * 0.6 + 0.05));' : 'gl_FragColor = vec4(col, 1.0);'}
        #include <colorspace_fragment>
      }`
    const u = () => ({ uProg: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 } })
    const core = new THREE.ShaderMaterial({ uniforms: u(), vertexShader: vs, fragmentShader: fs(false), toneMapped: false, side: THREE.DoubleSide })
    const halo = new THREE.ShaderMaterial({ uniforms: u(), vertexShader: vs, fragmentShader: fs(true), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
    const g = new THREE.Group(); g.position.set(BASIN.x, RING_Y, BASIN.z); g.rotation.x = -Math.PI / 2; this.scene.add(g)
    // housing (dark metal), lit core, soft halo
    // a slim lit band set into a dark ceiling coffer (the coffer disc sits just above it)
    this.add(new THREE.CircleGeometry(RING_R + 0.9, 96), this.std('#060807', 0.7, 0.3, 0.2), 0, 0, 0.3, g).rotation.x = Math.PI
    this.add(new THREE.RingGeometry(RING_R - 0.12, RING_R + 0.12, 220), core, 0, 0, 0, g)
    this.add(new THREE.RingGeometry(RING_R - 0.55, RING_R + 0.6, 160), halo, 0, 0, -0.02, g)
    return { core, halo }
  }

  /* ---------------- desks ---------------- */
  private deskMats = { top: this.std('#2a2520', 0.42, 0.25, 0.5), body: this.std('#141618', 0.45, 0.45), bezel: this.std('#08090a', 0.3, 0.6), chair: this.std('#0f1011', 0.55, 0.2), metal: this.std('#3a3f3c', 0.25, 0.9) }
  /** Positions on two arcs (left and right of the basin), leaving the front-centre view and the back-centre clear. */
  layout(n: number) {
    const L = Math.ceil(n / 2), R = n - L, out: { x: number; z: number }[] = []
    const span = L <= 2 ? [0.3, 0.7] : L === 3 ? [0.2, 0.8] : [0.16, 0.84]
    const arc = (k: number, m: number, side: number) => { const u = m <= 1 ? 0.5 : k / (m - 1); const phi = (span[0] + (span[1] - span[0]) * u) * Math.PI; return { x: side * (L > 3 ? 6.5 : 6.2) * Math.sin(phi), z: BASIN.z - 5.4 * Math.cos(phi) } }
    for (let k = 0; k < L; k++) out.push(arc(k, L, -1))
    for (let k = 0; k < R; k++) out.push(arc(k, R, 1))
    return out
  }
  setDesks(ids: string[]) {
    if (ids.join('|') === this.deskOrder.join('|')) return
    for (const d of this.desks.values()) { this.scene.remove(d.g); d.tex.forEach((t) => t.dispose()) }
    this.desks.clear(); this.deskOrder = [...ids]
    const pos = this.layout(ids.length)
    this.deskScale = ids.length > 8 ? 0.86 : ids.length > 6 ? 0.93 : 1
    ids.forEach((id, i) => this.desks.set(id, this.buildDesk(id, pos[i].x, pos[i].z)))
  }
  private buildDesk(id: string, x: number, z: number): Desk {
    const M = this.deskMats, g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(this.deskScale)
    g.rotation.y = Math.atan2(CAM.x - x, CAM.z - z) // the monitors face the room camera
    this.scene.add(g)
    const W = 3.5, D = 1.15, H = 0.76
    this.add(new THREE.BoxGeometry(W, 0.06, D), M.top, 0, H, 0, g)
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.55, H - 0.03, D - 0.08), M.body, s * (W / 2 - 0.3), (H - 0.03) / 2, 0, g)
    this.add(new THREE.BoxGeometry(W - 1.1, 0.5, 0.04), M.body, 0, H - 0.3, -D / 2 + 0.06, g)
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.42, 0.012, 0.012), M.metal, s * (W / 2 - 0.3), H - 0.25, D / 2 - 0.035, g) // drawer pulls
    // under-desk glow: a light strip at the foot and a soft pool on the floor
    const strip = this.add(new THREE.BoxGeometry(W - 0.1, 0.018, 0.02), new THREE.MeshBasicMaterial({ color: '#4ff08c', toneMapped: false, transparent: true, opacity: 0.9 }), 0, 0.03, D / 2 - 0.02, g)
    const glow = this.glowQuad(this.glowTex, W + 1.8, D + 1.9, 0.5); glow.position.set(0, 0.008, 0.2); g.add(glow)
    // three monitors on stands, angled in
    const screens: THREE.Mesh[] = [], canv: HTMLCanvasElement[] = [], tex: THREE.CanvasTexture[] = []
    const mons = [{ k: -1, w: 1.02, h: 0.6 }, { k: 0, w: 1.2, h: 0.7 }, { k: 1, w: 1.02, h: 0.6 }]
    for (const m of mons) {
      const mg = new THREE.Group(); mg.position.set(m.k * 1.1, H + 0.12 + m.h / 2, -0.28 + Math.abs(m.k) * 0.12); mg.rotation.y = -m.k * 0.32; g.add(mg)
      this.add(new THREE.BoxGeometry(m.w + 0.05, m.h + 0.05, 0.035), M.bezel, 0, 0, -0.02, mg)
      const c = document.createElement('canvas'); c.width = m.k ? 512 : 640; c.height = Math.round(c.width * (m.h / m.w))
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
      const s = this.add(new THREE.PlaneGeometry(m.w, m.h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), 0, 0, 0.0, mg)
      this.add(new THREE.BoxGeometry(0.05, 0.16, 0.04), M.metal, 0, -m.h / 2 - 0.06, -0.05, mg)
      this.add(new THREE.BoxGeometry(0.28, 0.012, 0.16), M.metal, 0, -m.h / 2 - 0.13, -0.05, mg)
      screens.push(s); canv.push(c); tex.push(t)
    }
    // chair (on the room side of the desk)
    const ch = new THREE.Group(); ch.position.set(0.1, 0, 0.98); ch.rotation.y = 0.15; g.add(ch)
    for (let i = 0; i < 5; i++) { const leg = this.add(new THREE.BoxGeometry(0.34, 0.03, 0.05), M.metal, 0, 0.06, 0, ch); leg.rotation.y = (i / 5) * Math.PI * 2; leg.translateX(0.16) }
    this.add(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 10), M.metal, 0, 0.26, 0, ch)
    this.add(new THREE.BoxGeometry(0.6, 0.1, 0.56), M.chair, 0, 0.47, 0, ch)
    const back = this.add(new THREE.BoxGeometry(0.58, 0.78, 0.09), M.chair, 0, 0.92, 0.27, ch); back.rotation.x = 0.14
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.05, 0.05, 0.38), M.chair, s * 0.31, 0.66, 0.02, ch)
    // a warm desk lamp on one corner, a small plant on the other
    const side = x < 0 ? 1 : -1
    this.add(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 16), M.metal, side * 1.5, H + 0.045, 0.1, g)
    this.add(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 8), M.metal, side * 1.5, H + 0.2, 0.1, g)
    this.add(new THREE.CylinderGeometry(0.06, 0.11, 0.12, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd59a', toneMapped: false, side: THREE.DoubleSide }), side * 1.5, H + 0.38, 0.1, g)
    const lg = this.glowQuad(this.warmTex, 0.9, 0.9, 0.45); lg.position.set(side * 1.5, H + 0.04, 0.1); g.add(lg)
    const pg = new THREE.Group(); pg.position.set(-side * 1.5, H + 0.03, 0.15); pg.scale.setScalar(0.32); g.add(pg)
    this.add(new THREE.CylinderGeometry(0.34, 0.26, 0.5, 14), this.std('#d8d4cc', 0.5, 0.05), 0, 0.25, 0, pg)
    for (let i = 0; i < 8; i++) { const a = i * 2.4; const m = this.add(new THREE.ConeGeometry(0.12, 0.7, 5), this.std('#2b7a39', 0.55, 0.05), Math.cos(a) * 0.12, 0.75, Math.sin(a) * 0.12, pg); m.rotation.set(Math.sin(a) * 0.6, a, Math.cos(a) * 0.6) }
    const anchor = new THREE.Vector3(0, H + 1.2, -0.28); g.localToWorld(anchor)
    const target = new THREE.Vector3(0, H + 0.05, 0.2); g.localToWorld(target)
    return { id, g, glow, strip, screens, canv, tex, anchor, lit: 0, flash: 0, target }
  }
  deskCanvases(id: string) { return this.desks.get(id)?.canv ?? [] }
  markScreens(id: string) { this.desks.get(id)?.tex.forEach((t) => (t.needsUpdate = true)) }
  setDeskLit(id: string, lit: number) { const d = this.desks.get(id); if (d) d.lit = lit }
  flashDesk(id: string) { const d = this.desks.get(id); if (d) d.flash = 1 }

  /* ---------------- timer ring, drop, splash ---------------- */
  /** prog 0..1 = how far the light has swept round from the back; fade 0..1 = overall brightness. */
  setRing(prog: number, fade: number) {
    for (const m of [this.ringMat, this.haloMat]) { m.uniforms.uProg.value = prog; m.uniforms.uFade.value = fade }
  }
  release(targets: string[], quiet: boolean, hit: (id: string) => void, done: () => void) {
    if (this.reduced) { if (!quiet) targets.forEach((id) => { this.flashDesk(id); hit(id) }); this.ripple(0, 0, 0.6); done(); return }
    this.drop = { t0: this.t, quiet, targets, hit, done }
    this.dropMesh.visible = true; this.dropMesh.position.set(BASIN.x, RING_Y - 0.15, BASIN.z)
  }
  get busy() { return !!this.drop }
  private ripple(x: number, z: number, s: number) { const v = this.imp[this.impIx++ % 4]; v.set(x, z, this.t, s) }
  private splash() {
    const d = this.drop!
    this.ripple(0, 0, d.quiet ? 0.5 : 1)
    this.basinLight.intensity = 60
    if (!d.quiet) {
      this.crownT0 = this.t; this.crown.visible = true
      d.targets.forEach((id, i) => {
        const desk = this.desks.get(id); if (!desk) return
        const n = 1 + (Math.abs(id.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 3)
        for (let j = 0; j < n; j++) {
          const m = new THREE.Mesh(this.flyGeo, this.flyMat); this.scene.add(m)
          const from = new THREE.Vector3(BASIN.x + (Math.random() - 0.5) * 0.4, 0.45, BASIN.z + (Math.random() - 0.5) * 0.4)
          this.flies.push({ m, from, to: desk.target.clone(), t0: this.t + i * 0.06 + j * 0.14, T: 1.1 + from.distanceTo(desk.target) * 0.05, lift: 1.6 + from.distanceTo(desk.target) * 0.12, id, hit: j === 0 ? d.hit : undefined, done: false })
        }
      })
    }
    const done = d.done; this.drop = null; this.dropMesh.visible = false
    setTimeout(done, 0)
  }
  private stepFx(dt: number) {
    const t = this.t
    if (this.drop) {
      const age = t - this.drop.t0
      // hang a beat at the ring, then fall
      if (age < 0.5) { const s = 0.5 + age; this.dropMesh.scale.set(s, s * 1.15, s); this.dropMesh.position.y = RING_Y - 0.15 - age * 0.15 }
      else { const u = age - 0.5, y = RING_Y - 0.225 - 0.5 * 9.8 * u * u; this.dropMesh.scale.set(0.95, 1.35, 0.95); this.dropMesh.position.y = y; if (y <= 0.32) this.splash() }
    }
    this.basinLight.intensity += (26 - this.basinLight.intensity) * Math.min(1, dt * 1.5)
    this.waterMat.uniforms.uGlow.value = Math.min(1, (this.basinLight.intensity - 26) / 34)
    // crown: beads thrown up and out around the impact
    const ca = t - this.crownT0
    if (this.crown.visible) {
      if (ca > 0.9) this.crown.visible = false
      else { const m = new THREE.Matrix4(); for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, r = 0.12 + ca * 0.9, y = 0.32 + 2.6 * ca - 4.9 * ca * ca * 1.6; const s = Math.max(0.01, 1 - ca / 0.9); m.makeScale(s, s * 1.3, s).setPosition(BASIN.x + Math.cos(a) * r, Math.max(0.3, y), BASIN.z + Math.sin(a) * r); this.crown.setMatrixAt(i, m) } this.crown.instanceMatrix.needsUpdate = true }
    }
    for (const f of this.flies) {
      const u = (t - f.t0) / f.T
      if (u < 0) { f.m.visible = false; continue }
      f.m.visible = true
      const e = Math.min(1, u)
      f.m.position.lerpVectors(f.from, f.to, e); f.m.position.y += f.lift * 4 * e * (1 - e)
      if (u >= 1 && !f.done) { f.done = true; this.scene.remove(f.m); this.flashDesk(f.id); f.hit?.(f.id) }
    }
    this.flies = this.flies.filter((f) => !f.done)
    for (const d of this.desks.values()) {
      d.flash = Math.max(0, d.flash - dt / 1.6)
      const k = 0.12 + 0.38 * d.lit + 0.7 * d.flash
      ;(d.glow.material as THREE.MeshBasicMaterial).opacity = k
      ;(d.strip.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.6 * d.lit + 0.3 * d.flash
    }
  }

  /* ---------------- frame ---------------- */
  setSize(w: number, h: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h)
    const cap = Math.sqrt(2.2e6 / (this.w * this.h))
    this.renderer.setPixelRatio(Math.max(0.75, Math.min(window.devicePixelRatio || 1, cap, 2) * (this.lite ? 0.75 : 1)))
    this.renderer.setSize(this.w, this.h, false)
    this.renderer.domElement.style.width = this.w + 'px'; this.renderer.domElement.style.height = this.h + 'px'
    this.cam.aspect = this.w / this.h
    // keep the whole room in view on narrower rooms: widen the lens a little
    this.cam.fov = this.cam.aspect < 1.6 ? 40 + (1.6 - this.cam.aspect) * 26 : 40
    this.cam.updateProjectionMatrix()
    this.renderOnce()
  }
  project(): Projected {
    const P = (v: THREE.Vector3) => { const p = v.clone().project(this.cam); return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h } }
    const a = P(new THREE.Vector3(WALL.cx - WALL.w / 2, WALL.cy + WALL.h / 2, WALL.z + 0.01)), b = P(new THREE.Vector3(WALL.cx + WALL.w / 2, WALL.cy - WALL.h / 2, WALL.z + 0.01))
    const desks: Projected['desks'] = {}
    for (const d of this.desks.values()) { const p = P(d.anchor); desks[d.id] = { ...p, s: 10 / this.cam.position.distanceTo(d.anchor) } }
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
    if (gap < 500) this.gapAvg = this.gapAvg * 0.95 + gap * 0.05
    if (!this.lite && this.gapAvg > 55 && this.t > 4) { this.lite = true; this.setSize(this.w, this.h) }
    this.waterMat.uniforms.uTime.value = this.reduced ? 0 : this.t
    for (const m of [this.ringMat, this.haloMat]) m.uniforms.uTime.value = this.reduced ? 0 : this.t
    this.stepFx(dt)
    this.onFrame?.()
    this.renderer.render(this.scene, this.cam)
  }
  dispose() {
    this.stop()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as any; if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.() })
    this.renderer.dispose(); this.renderer.domElement.remove()
  }
}
