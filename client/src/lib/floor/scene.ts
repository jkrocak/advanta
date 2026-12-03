/**
 * The 3D trading floor (Three.js, loaded lazily): a fixed, slightly elevated camera on an executive trading room.
 * Desks (one per strategy) in tidy rows facing a market wall (its live content is crisp HTML laid over the projected
 * screen, which is tilted to face the camera so the overlay lines up exactly), glass side walls, and a ceiling ring
 * that is the five-minute timer: its light sweeps from the back round both sides, meets at the front, a drop falls
 * to the glossy floor in the aisle behind the middle row and ripples out, small droplets arc to the desks with new
 * opportunities, then the ring fades.
 * Presentation only: nothing here touches trading.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export interface Rect { left: number; top: number; width: number; height: number }
export interface Projected { wall: Rect; desks: Record<string, { x: number; y: number; s: number }>; ring: { x: number; y: number } }

/** Where the drop lands: the floor of the aisle between the back and middle rows (the ring hangs above it). */
const BASIN = new THREE.Vector3(0, 0, -4.4)
const BASIN_R = 7.5 // reach of the floor ripple
const RING_Y = 9.7, RING_R = 2.5, CEIL = RING_Y + 0.4
const WALL = { cx: 0, cy: 4.7, z: -9.3, w: 15.6, h: 4.3 }
const CAM = new THREE.Vector3(0, 10.8, 16.0), LOOK = new THREE.Vector3(0, 1.2, -2.6)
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
  private mirror!: Reflector
  private floorMat!: THREE.MeshStandardMaterial
  private inset = 1
  private needH = 0
  private needV = 0
  private pitch = 0
  frames = 0
  private trail!: THREE.Mesh
  private jet!: THREE.Mesh
  private sheet!: THREE.Mesh
  private sparks: THREE.Sprite[] = []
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
  private wallG = new THREE.Group()
  private trailTex() {
    const c = document.createElement('canvas'); c.width = 16; c.height = 128
    const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(160,255,200,0)'); g.addColorStop(1, 'rgba(190,255,215,0.9)')
    x.fillStyle = g; x.fillRect(0, 0, 16, 128)
    const h = x.createLinearGradient(0, 0, 16, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)')
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = h; x.fillRect(0, 0, 16, 128)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  }
  private glowTex = radialTex([[0, 'rgba(62,214,122,0.9)'], [0.35, 'rgba(46,190,100,0.35)'], [1, 'rgba(20,90,45,0)']])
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

  constructor(private host: HTMLElement, private reduced: boolean) {
    // always antialiased (MSAA): thin desk edges, LED lines and the ring shimmer badly without it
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
    this.scene.add(new THREE.HemisphereLight('#cfe6d6', '#0a160e', 0.2))
    const key = new THREE.DirectionalLight('#fff1de', 0.6); key.position.set(4, 11, 9); this.scene.add(key)
    this.basinLight = new THREE.PointLight('#3ED67A', 12, 9, 2); this.basinLight.position.set(BASIN.x, 0.9, BASIN.z); this.scene.add(this.basinLight)
    const ringLight = new THREE.PointLight('#b8ffcc', 14, 13, 2); ringLight.position.set(0, RING_Y - 0.4, BASIN.z); this.scene.add(ringLight)

    this.buildRoom()
    this.buildBasin()
    const ring = this.buildRing(); this.ringMat = ring.core; this.haloMat = ring.halo
    this.waterMat = (this.scene.getObjectByName('water') as THREE.Mesh).material as THREE.ShaderMaterial
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && ((m.material as THREE.Material).type === 'ShaderMaterial' || m === (this.mirror as unknown))) m.userData.keep = true })
    this.mergeStatic(this.scene) // the room is static: fewer draw calls
    // the main drop and the crown
    this.dropMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 18), new THREE.MeshPhysicalMaterial({ color: '#9dffc4', emissive: '#1f8a4a', emissiveIntensity: 0.6, roughness: 0.04, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.92, envMapIntensity: 1.4 }))
    this.dropMesh.visible = false; this.scene.add(this.dropMesh)
    this.flyMat = new THREE.MeshStandardMaterial({ color: '#b5ffd0', emissive: '#2fbf68', emissiveIntensity: 0.9, roughness: 0.05, transparent: true, opacity: 0.95 })
    this.crown = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), this.flyMat, 22); this.crown.visible = false; this.scene.add(this.crown)
    // a soft light trail behind the falling drop, the crown sheet, the centre jet
    const add = (geo: THREE.BufferGeometry, opacity: number, tex?: THREE.Texture) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#aaffcc', map: tex ?? null, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.visible = false; this.scene.add(m); return m }
    this.trail = add(new THREE.PlaneGeometry(0.16, 1), 0.5, this.trailTex())
    this.sheet = add(new THREE.CylinderGeometry(1, 0.62, 1, 48, 1, true), 0.4)
    this.jet = add(new THREE.CylinderGeometry(0.035, 0.07, 1, 12, 1, true), 0.6)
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
    this.mirror = new Reflector(new THREE.PlaneGeometry(70, 70), { textureWidth: 512, textureHeight: 512, color: new THREE.Color('#8a948e'), clipBias: 0.003 })
    this.mirror.rotation.x = -Math.PI / 2; this.mirror.position.y = -0.002; this.scene.add(this.mirror)
    const upd = this.mirror.onBeforeRender.bind(this.mirror)
    this.mirror.onBeforeRender = (...a: Parameters<typeof upd>) => { if (this.frames % 2 === 0 || !this.running) upd(...a) } // reflections refresh at half rate
    this.floorMat = new THREE.MeshStandardMaterial({ color: '#030404', roughness: 0.3, metalness: 0.4, envMapIntensity: 0.12, transparent: true, opacity: 0.8 })
    const floor = this.add(new THREE.PlaneGeometry(70, 70), this.floorMat); floor.rotation.x = -Math.PI / 2
    // fine green inlay lines running along the aisles between the rows (as in the reference)
    for (const z of [-4.4, -0.5]) { const l = this.add(new THREE.PlaneGeometry(17, 0.05), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.35, toneMapped: false }), 0, 0.004, z); l.rotation.x = -Math.PI / 2 }
    // back wall, ceiling
    this.add(new THREE.PlaneGeometry(40, 13), this.std('#060807', 0.8, 0.1, 0.15), 0, 6, -10.7)
    const ceil = this.add(new THREE.PlaneGeometry(40, 40), this.std('#070908', 0.8, 0.1, 0.2), 0, CEIL, 0); ceil.rotation.x = Math.PI / 2
    // ceiling coffers: concentric dark rings with a faint light gap
    for (const [r, t] of [[RING_R + 0.95, 0.12], [RING_R + 2.6, 0.16]] as [number, number][]) { const c = this.add(new THREE.TorusGeometry(r, t, 10, 128), this.std('#0a0d0b', 0.6, 0.2, 0.1), BASIN.x, CEIL - 0.08, BASIN.z); c.rotation.x = Math.PI / 2 }
    for (const [r, o] of [[RING_R + 1.6, 0.65], [RING_R + 2.45, 0.38]] as [number, number][]) { const c = this.add(new THREE.TorusGeometry(r, 0.03, 6, 160), new THREE.MeshBasicMaterial({ color: '#7dffb0', transparent: true, opacity: o, toneMapped: false }), BASIN.x, CEIL - 0.04, BASIN.z); c.rotation.x = Math.PI / 2 }
    // market wall frame (the live content is HTML on top of the screen)
    // (built in its own group at the screen centre; measureNeed tilts it to face the camera)
    const wg = this.wallG; wg.position.set(WALL.cx, WALL.cy, WALL.z); this.scene.add(wg)
    const frame = this.std('#111614', 0.35, 0.7)
    this.add(new THREE.BoxGeometry(WALL.w + 0.36, WALL.h + 0.36, 0.16), frame, 0, 0, -0.1, wg)
    this.add(new THREE.PlaneGeometry(WALL.w, WALL.h), new THREE.MeshBasicMaterial({ color: '#031009', toneMapped: false }), 0, 0, 0, wg)
    const edge = new THREE.MeshBasicMaterial({ color: '#6dffa4', toneMapped: false })
    for (const s of [-1, 1]) {
      this.add(new THREE.BoxGeometry(WALL.w + 0.3, 0.045, 0.02), edge, 0, s * (WALL.h / 2 + 0.12), 0.02, wg)
      this.add(new THREE.BoxGeometry(0.045, WALL.h + 0.28, 0.02), edge, s * (WALL.w / 2 + 0.15), 0, 0.02, wg)
    }
    const halo = this.glowQuad(this.glowTex, WALL.w * 1.5, WALL.h * 2.2, 0.26); halo.rotation.x = 0; halo.position.set(0, 0, -0.2); wg.add(halo)
    this.mergeStatic(wg); wg.traverse((o) => (o.userData.keep = true))
    // glass walls with city windows at the sides, between dark pillars with warm up-lights
    for (const s of [-1, 1]) {
      const city = cityTex(s > 0 ? 7 : 3)
      this.add(new THREE.PlaneGeometry(11, 4.6), this.std('#080a09', 0.8, 0.1, 0.1), s * 10.45, 9.7, -5.4).rotation.y = -s * Math.PI / 2 // wall above the windows
      for (let k = 0; k < 3; k++) {
        const z = -8.6 + k * 3.2, x = s * 10.4
        const win = this.add(new THREE.PlaneGeometry(3.0, 7.2), new THREE.MeshBasicMaterial({ map: city, toneMapped: false, color: '#5d6a62' }), x, 3.8, z); win.rotation.y = -s * Math.PI / 2
        const glass = this.add(new THREE.PlaneGeometry(3.0, 7.2), new THREE.MeshPhysicalMaterial({ color: '#0d1a14', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, envMapIntensity: 1.2 }), x - s * 0.04, 3.8, z); glass.rotation.y = -s * Math.PI / 2
        this.add(new THREE.BoxGeometry(0.5, 12, 0.5), this.std('#0e1210', 0.45, 0.5), x, 6, z + 1.6)
        const up = this.glowQuad(this.glowTex, 1.0, 2.8, 0.3); up.rotation.set(0, -s * Math.PI / 2, 0); up.position.set(x - s * 0.27, 1.6, z + 1.6); this.scene.add(up)
      }
      // back corner glass panes beside the wall
      this.add(new THREE.BoxGeometry(2.6, 12, 0.2), this.std('#0b0e0c', 0.5, 0.4, 0.3), s * 9.2, 6, -10.0)
      this.add(new THREE.BoxGeometry(0.03, 6.4, 0.03), new THREE.MeshBasicMaterial({ color: '#5bf095', toneMapped: false, transparent: true, opacity: 0.55 }), s * 8.3, 3.6, -9.86)
      // the front side walls (solid, darker) and big plants
      this.add(new THREE.PlaneGeometry(14, 12), this.std('#0a0c0b', 0.8, 0.1), s * 10.5, 6, 7).rotation.y = -s * Math.PI / 2
      for (const z of [-7.4, -1.6, 4.4]) this.plant(s * 9.1, z, 1.25)
      this.plant(s * 8.5, -8.6, 1.05)
    }
    // ceiling light strips along the side walls
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.08, 0.04, 18), new THREE.MeshBasicMaterial({ color: '#c8ffd8', toneMapped: false, transparent: true, opacity: 0.6 }), s * 8.6, CEIL - 0.06, -1)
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
  private plant(x: number, z: number, s: number) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); this.scene.add(g)
    this.add(new THREE.CylinderGeometry(0.34, 0.26, 0.62, 20), this.std('#1a1d1b', 0.35, 0.4), 0, 0.31, 0, g)
    const leaf = this.std('#1d5a2b', 0.6, 0.05, 0.25), leaf2 = this.std('#2b7a39', 0.55, 0.05, 0.25)
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, r = 0.08 + (i % 4) * 0.07, h = 0.75 + (i % 5) * 0.16
      const m = this.add(new THREE.ConeGeometry(0.12, 0.85, 5), i % 2 ? leaf : leaf2, Math.cos(a) * r, 0.62 + h * 0.5, Math.sin(a) * r, g)
      m.rotation.set(Math.sin(a) * 0.55, a, Math.cos(a) * 0.55)
    }
    this.mergeStatic(g)
  }
  private buildBasin() {
    // no basin: the drop lands on the glossy floor and a ripple of light runs out across it (additive, invisible at rest)
    const water = new THREE.Mesh(new THREE.CircleGeometry(BASIN_R, 128), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uImp: { value: this.imp }, uGlow: { value: 0 }, uR: { value: BASIN_R }, uProg: { value: 0 }, uFade: { value: 1 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform float uTime; uniform vec4 uImp[4]; uniform float uGlow; uniform float uR; uniform float uProg; uniform float uFade; varying vec2 vP;
        void main(){
          float r = length(vP);
          float a = 0.0;
          for (int i = 0; i < 4; i++) { float age = uTime - uImp[i].z; if (age > 0.0 && age < 4.0) {
            float d = length(vP - uImp[i].xy * uR), f = 0.25 + age * 2.1;
            float k = exp(-pow((d - f) * 3.2, 2.0)) + 0.45 * exp(-pow((d - f * 0.72) * 4.5, 2.0));
            a += k * (1.0 - age / 4.0) * uImp[i].w; } }
          a *= smoothstep(uR, uR * 0.55, r);
          a += uGlow * 0.9 * exp(-r * r * 0.9);
          gl_FragColor = vec4(vec3(0.42, 1.0, 0.62) * a, 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }))
    water.name = 'water'; water.rotation.x = -Math.PI / 2; water.position.set(BASIN.x, 0.012, BASIN.z); this.scene.add(water)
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
    this.add(new THREE.RingGeometry(RING_R - 0.16, RING_R + 0.16, 220), core, 0, 0, 0, g)
    this.add(new THREE.RingGeometry(RING_R - 0.55, RING_R + 0.6, 160), halo, 0, 0, -0.02, g)
    return { core, halo }
  }

  /* ---------------- desks ---------------- */
  private deskMats = { top: this.std('#151718', 0.26, 0.4, 0.7), body: this.std('#141618', 0.45, 0.45), bezel: this.std('#08090a', 0.3, 0.6), chair: this.std('#0f1011', 0.55, 0.2), metal: this.std('#3a3f3c', 0.25, 0.9) }
  /**
   * Tidy rows facing the wall (as in the reference). Ids arrive busiest first: the back row (nearest the big screen)
   * fills first, left to right, then the next row. Rows hold n/3 desks (extra ones go to the rows nearest the wall);
   * more than fifteen desks start a fourth row.
   */
  layout(n: number) {
    const rows = n <= 3 ? 1 : n <= 6 ? 2 : n <= 15 ? 3 : 4
    const base = Math.floor(n / rows), extra = n % rows
    const out: { x: number; z: number; s: number }[] = []
    for (let r = 0; r < rows; r++) {
      const k = base + (r < extra ? 1 : 0), s = k >= 5 ? 0.78 : 0.88, gap = k >= 5 ? 3.3 : k === 4 ? 3.95 : 4.6
      for (let i = 0; i < k; i++) out.push({ x: (i - (k - 1) / 2) * gap, z: -6.6 + r * 4.0, s })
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
    // the ring may run off the top edge a little (as in the reference); its centre line must be in view
    const pts: THREE.Vector3[] = [new THREE.Vector3(0, WALL.cy + WALL.h / 2 + 0.2, WALL.z), new THREE.Vector3(0, RING_Y + 0.15, BASIN.z + RING_R + 0.3)]
    for (const d of this.desks.values()) for (const x of [-2.0, 2.0]) for (const z of [-0.8, 1.55]) for (const y of [0, 2.3]) pts.push(d.g.localToWorld(new THREE.Vector3(x, y, z)))
    for (const p of pts) { const c = p.clone().applyMatrix4(inv); const dz = -c.z; if (dz <= 0.1) continue; nh = Math.max(nh, Math.abs(c.x) / dz); const a = Math.atan2(c.y, dz); top = Math.max(top, a); bot = Math.min(bot, a) }
    // tilt the camera so the content sits centred vertically, then the lens only needs half the span
    this.pitch = (top + bot) / 2
    this.cam.rotateX(this.pitch); this.cam.updateMatrixWorld()
    // the wall screen faces the camera square-on, so it projects to an exact rectangle and the HTML overlay fits it
    const f = this.cam.getWorldDirection(new THREE.Vector3())
    this.wallG.lookAt(this.wallG.position.clone().sub(f)); this.wallG.updateMatrixWorld(true)
    this.needH = nh; this.needV = Math.tan((top - bot) / 2)
  }
  /** The share of the canvas width the room is actually seen through (the side panels cover the rest). */
  setInset(frac: number) { const f = Math.max(0.3, Math.min(1, frac)); if (Math.abs(f - this.inset) > 0.005) { this.inset = f; this.setSize(this.w, this.h) } }
  private buildDesk(id: string, x: number, z: number, sc: number): Desk {
    const M = this.deskMats, g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(sc)
    this.scene.add(g)
    const W = 3.9, D = 1.25, H = 0.76
    this.add(new THREE.BoxGeometry(W, 0.06, D), M.top, 0, H, 0, g)
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.6, H - 0.03, D - 0.08), M.body, s * (W / 2 - 0.34), (H - 0.03) / 2, 0, g)
    this.add(new THREE.BoxGeometry(W - 1.1, 0.5, 0.04), M.body, 0, H - 0.3, -D / 2 + 0.06, g)
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.42, 0.025, 0.02), M.metal, s * (W / 2 - 0.3), H - 0.25, D / 2 - 0.035, g) // drawer pulls
    // under-desk glow: a light strip at the foot and a soft pool on the floor
    // (as in the reference: a bright green LED line along the foot, a green pool on the floor, warm light under the top's front lip)
    const led = new THREE.MeshBasicMaterial({ color: '#5cff98', toneMapped: false, transparent: true, opacity: 0.9 })
    const strip = this.add(new THREE.BoxGeometry(W - 0.06, 0.035, 0.03), led, 0, 0.025, D / 2 - 0.02, g)
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.03, 0.035, D - 0.1), led, s * (W / 2 - 0.03), 0.025, 0, g)
    this.add(new THREE.BoxGeometry(W - 0.1, 0.012, 0.03), new THREE.MeshBasicMaterial({ color: '#ffc07a', toneMapped: false, transparent: true, opacity: 0.85 }), 0, H - 0.036, D / 2 - 0.05, g)
    const glow = this.glowQuad(this.glowTex, W + 2.2, D + 2.3, 0.78); glow.position.set(0, 0.008, 0.25); g.add(glow)
    const warm = this.glowQuad(this.warmTex, W * 0.9, 0.7, 0.3); warm.rotation.x = 0; warm.position.set(0, H - 0.3, D / 2 + 0.01); g.add(warm)
    // one large flat monitor on a centre stand
    const screens: THREE.Mesh[] = [], canv: HTMLCanvasElement[] = [], tex: THREE.CanvasTexture[] = []
    const MW = 3.0, MH = 1.12
    const mg = new THREE.Group(); mg.position.set(0, H + 0.2 + MH / 2, -0.32); g.add(mg)
    const bez = this.add(new THREE.BoxGeometry(MW + 0.08, MH + 0.08, 0.05), new THREE.MeshStandardMaterial({ color: '#07080a', roughness: 0.35, metalness: 0.6 }), 0, 0, -0.03, mg); bez.renderOrder = 0
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * (MH / MW))
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
    const scr = this.add(new THREE.PlaneGeometry(MW, MH), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), 0, 0, 0, mg)
    this.add(new THREE.BoxGeometry(0.08, 0.22, 0.06), M.metal, 0, -MH / 2 - 0.1, -0.06, mg)
    this.add(new THREE.BoxGeometry(0.5, 0.014, 0.22), M.metal, 0, -MH / 2 - 0.2, -0.06, mg)
    const sglow = this.glowQuad(this.glowTex, MW * 1.2, 0.9, 0.22); sglow.position.set(0, H + 0.02, -0.1); g.add(sglow)
    screens.push(scr); canv.push(c); tex.push(t)
    // chair (on the room side of the desk)
    const ch = new THREE.Group(); ch.position.set(0, 0, 0.98); g.add(ch)
    for (let i = 0; i < 5; i++) { const leg = this.add(new THREE.BoxGeometry(0.34, 0.03, 0.05), M.metal, 0, 0.06, 0, ch); leg.rotation.y = (i / 5) * Math.PI * 2; leg.translateX(0.16) }
    this.add(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 10), M.metal, 0, 0.26, 0, ch)
    this.add(new THREE.BoxGeometry(0.6, 0.1, 0.56), M.chair, 0, 0.47, 0, ch)
    const back = this.add(new THREE.BoxGeometry(0.58, 0.78, 0.09), M.chair, 0, 0.92, 0.27, ch); back.rotation.x = 0.14
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.05, 0.05, 0.38), M.chair, s * 0.31, 0.66, 0.02, ch)
    // a warm desk lamp on one corner, a small plant on the other
    const side = x < 0 ? 1 : -1
    this.add(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 16), M.metal, side * 1.85, H + 0.045, 0.25, g)
    this.add(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 8), M.metal, side * 1.85, H + 0.2, 0.25, g)
    this.add(new THREE.CylinderGeometry(0.06, 0.11, 0.12, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd59a', toneMapped: false, side: THREE.DoubleSide }), side * 1.85, H + 0.38, 0.25, g)
    const lg = this.glowQuad(this.warmTex, 0.9, 0.9, 0.45); lg.position.set(side * 1.85, H + 0.04, 0.25); g.add(lg)
    const pg = new THREE.Group(); pg.position.set(-side * 1.85, H + 0.03, 0.3); pg.scale.setScalar(0.32); g.add(pg)
    this.add(new THREE.CylinderGeometry(0.34, 0.26, 0.5, 14), this.std('#d8d4cc', 0.5, 0.05), 0, 0.25, 0, pg)
    for (let i = 0; i < 8; i++) { const a = i * 2.4; const m = this.add(new THREE.ConeGeometry(0.12, 0.7, 5), this.std('#2b7a39', 0.55, 0.05), Math.cos(a) * 0.12, 0.75, Math.sin(a) * 0.12, pg); m.rotation.set(Math.sin(a) * 0.6, a, Math.cos(a) * 0.6) }
    const anchor = new THREE.Vector3(0, H + 0.26 + MH + 0.08, -0.32); g.localToWorld(anchor)
    const target = new THREE.Vector3(0, H + 0.05, 0.2); g.localToWorld(target)
    glow.userData.keep = strip.userData.keep = scr.userData.keep = true
    this.mergeStatic(g)
    return { id, g, glow, strip, screens, canv, tex, anchor, lit: 0, flash: 0, target }
  }
  private placeDesk(d: Desk, x: number, z: number, sc: number) {
    d.g.position.set(x, 0, z); d.g.scale.setScalar(sc); d.g.updateMatrixWorld(true)
    d.anchor.set(0, 0.76 + 0.26 + 1.12 + 0.08, -0.32); d.g.localToWorld(d.anchor)
    d.target.set(0, 0.76 + 0.05, 0.2); d.g.localToWorld(d.target)
  }
  deskCanvases(id: string) { return this.desks.get(id)?.canv ?? [] }
  markScreens(id: string) { this.desks.get(id)?.tex.forEach((t) => (t.needsUpdate = true)) }
  setDeskLit(id: string, lit: number) { const d = this.desks.get(id); if (d) d.lit = lit }
  flashDesk(id: string) { const d = this.desks.get(id); if (d) d.flash = 1 }

  /* ---------------- timer ring, drop, splash ---------------- */
  /** prog 0..1 = how far the light has swept round from the back; fade 0..1 = overall brightness. */
  setRing(prog: number, fade: number) {
    for (const m of [this.ringMat, this.haloMat, this.waterMat]) { m.uniforms.uProg.value = prog; m.uniforms.uFade.value = fade }
  }
  release(targets: string[], quiet: boolean, hit: (id: string) => void, done: () => void) {
    if (this.reduced) { if (!quiet) targets.forEach((id) => { this.flashDesk(id); hit(id) }); this.ripple(0, 0, 0.6); done(); return }
    this.drop = { t0: this.t, quiet, targets, hit, done }
    this.dropMesh.visible = true; this.dropMesh.scale.setScalar(0.01); this.dropMesh.position.set(BASIN.x, RING_Y - 0.1, BASIN.z)
  }
  get busy() { return !!this.drop }
  private ripple(x: number, z: number, s: number) { const v = this.imp[this.impIx++ % 4]; v.set(x, z, this.t, s) }
  private splash() {
    const d = this.drop!
    this.ripple(0, 0, d.quiet ? 0.45 : 1)
    this.basinLight.intensity = 50
    if (!d.quiet) {
      this.crownT0 = this.t; this.crown.visible = true; this.sheet.visible = true; this.jet.visible = true
      d.targets.forEach((id, i) => {
        const desk = this.desks.get(id); if (!desk) return
        const n = 1 + (Math.abs(id.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 3)
        for (let j = 0; j < n; j++) {
          const m = new THREE.Mesh(this.flyGeo, this.flyMat); this.scene.add(m)
          const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: '#b8ffd2', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glint.scale.setScalar(0.55); m.add(glint)
          const from = new THREE.Vector3(BASIN.x + (Math.random() - 0.5) * 0.4, 0.15, BASIN.z + (Math.random() - 0.5) * 0.4)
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
      // the light gathers into a drop at the centre of the ring, swells, lets go and falls (with a faint trail)
      const G = 0.9, y0 = RING_Y - 0.2
      if (age < G) { const e = age / G, s = 0.15 + 0.85 * e * e * (3 - 2 * e); this.dropMesh.scale.set(s, s * (1 + 0.25 * e), s); this.dropMesh.position.y = y0 - e * 0.12; this.trail.visible = false }
      else {
        const u = age - G, y = y0 - 0.12 - 0.5 * 9.8 * u * u, v = 9.8 * u
        this.dropMesh.scale.set(0.9, 1.15 + Math.min(0.35, v * 0.04), 0.9); this.dropMesh.position.y = y
        const len = Math.min(2.2, 0.15 + v * 0.16); this.trail.visible = true; this.trail.scale.set(1, len, 1); this.trail.position.set(BASIN.x, y + len / 2 + 0.1, BASIN.z)
        this.trail.lookAt(this.cam.position.x, this.trail.position.y, this.cam.position.z)
        if (y <= 0.03) { this.trail.visible = false; this.splash() }
      }
    }
    this.basinLight.intensity += (12 - this.basinLight.intensity) * Math.min(1, dt * 1.5)
    this.waterMat.uniforms.uGlow.value = Math.max(0, Math.min(1, (this.basinLight.intensity - 12) / 38))
    // crown: beads thrown up and out around the impact
    const ca = t - this.crownT0
    if (this.sheet.visible) {
      // the crown: a thin sheet that rises and opens, then falls back; a jet climbs from the centre a beat later
      const k = ca / 0.75
      if (k >= 1) this.sheet.visible = false
      else { const r = 0.22 + 0.75 * Math.sqrt(k), h = 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.1)); this.sheet.scale.set(r, Math.max(0.01, h), r); this.sheet.position.set(BASIN.x, 0.02 + h / 2, BASIN.z); (this.sheet.material as THREE.MeshBasicMaterial).opacity = 0.42 * (1 - k) }
      const j = (ca - 0.18) / 0.8
      if (j >= 1) this.jet.visible = false
      else if (j > 0) { const h = 0.75 * Math.sin(Math.PI * j); this.jet.scale.set(1, Math.max(0.01, h), 1); this.jet.position.set(BASIN.x, 0.02 + h / 2, BASIN.z); (this.jet.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - j * 0.6) }
      else this.jet.scale.set(1, 0.01, 1)
    }
    if (this.crown.visible) {
      if (ca > 0.9) this.crown.visible = false
      else { const m = new THREE.Matrix4(); for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, r = 0.12 + ca * 0.9, y = 0.12 + 2.6 * ca - 4.9 * ca * ca * 1.6; const s = Math.max(0.01, 1 - ca / 0.9); m.makeScale(s, s * 1.3, s).setPosition(BASIN.x + Math.cos(a) * r, Math.max(0.02, y), BASIN.z + Math.sin(a) * r); this.crown.setMatrixAt(i, m) } this.crown.instanceMatrix.needsUpdate = true }
    }
    for (const f of this.flies) {
      const u = (t - f.t0) / f.T
      if (u < 0) { f.m.visible = false; continue }
      f.m.visible = true
      const e = Math.min(1, u)
      f.m.position.lerpVectors(f.from, f.to, e); f.m.position.y += f.lift * 4 * e * (1 - e)
      if (u >= 1 && !f.done) { f.done = true; this.scene.remove(f.m); (f.m.children[0] as THREE.Sprite | undefined)?.material.dispose(); this.flashDesk(f.id); f.hit?.(f.id) }
    }
    this.flies = this.flies.filter((f) => !f.done)
    for (const d of this.desks.values()) {
      d.flash = Math.max(0, d.flash - dt / 1.6)
      const k = 0.35 + 0.35 * d.lit + 0.6 * d.flash
      ;(d.glow.material as THREE.MeshBasicMaterial).opacity = k
      ;(d.strip.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 0.6 + 0.4 * d.lit + 0.3 * d.flash)
    }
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
    const pr = this.renderer.getPixelRatio(); this.mirror.getRenderTarget().setSize(Math.round(this.w * pr * 0.6), Math.round(this.h * pr * 0.6))
    this.mirror.visible = !this.lite; this.floorMat.opacity = this.lite ? 1 : 0.8
    this.cam.updateProjectionMatrix()
    this.renderOnce()
  }
  /** Where the falling drop is on screen (px), so the HTML wall overlay can't hide it; null when no drop is in the air. */
  dropScreen(): { x: number; y: number; r: number; tail: number } | null {
    if (!this.dropMesh.visible) return null
    const P = (v: THREE.Vector3) => { const p = v.clone().project(this.cam); return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h } }
    const c = this.dropMesh.position, h = P(c), e = P(c.clone().add(new THREE.Vector3(0.16 * this.dropMesh.scale.x, 0, 0)))
    const top = this.trail.visible ? P(new THREE.Vector3(c.x, c.y + this.trail.scale.y, c.z)) : h
    return { x: h.x, y: h.y, r: Math.max(2, Math.abs(e.x - h.x)), tail: Math.max(0, h.y - top.y) }
  }
  project(): Projected {
    const P = (v: THREE.Vector3) => { const p = v.clone().project(this.cam); return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h } }
    this.wallG.updateMatrixWorld(true)
    const a = P(this.wallG.localToWorld(new THREE.Vector3(-WALL.w / 2, WALL.h / 2, 0.01))), b = P(this.wallG.localToWorld(new THREE.Vector3(WALL.w / 2, -WALL.h / 2, 0.01)))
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
    this.gapAvg = this.gapAvg * 0.9 + Math.min(gap, 1000) * 0.1
    if (!this.startedAt) this.startedAt = now
    // lite mode on a slow device: lower resolution, no floor reflections, ~24 fps
    if (!this.lite && this.gapAvg > 55 && now - this.startedAt > 4000) { this.lite = true; this.setSize(this.w, this.h) }
    this.waterMat.uniforms.uTime.value = this.reduced ? 0 : this.t
    for (const m of [this.ringMat, this.haloMat]) m.uniforms.uTime.value = this.reduced ? 0 : this.t
    this.stepFx(dt)
    this.onFrame?.()
    this.renderer.render(this.scene, this.cam)
    this.frames++
  }
  dispose() {
    this.stop()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as any; if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.() })
    this.renderer.dispose(); this.renderer.domElement.remove()
  }
}
