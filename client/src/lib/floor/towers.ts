/**
 * The two towers' data windows (v5 floor visuals, ?room=v5; the towers are in the round-5 bake, TOWER_L / TOWER_R).
 * Each tower is one building with one column per sector (left to right in TOWER_SECTORS) and one window per stock:
 * rows top-down from the sector's largest move (largest |day| first, ties by symbol, flat and unknown last: the same
 * rule as the skyline), N rows in every column (TOWER_ROWS; columns with fewer stocks are padded with 'unused').
 * Window tone: green if the stock is up today, red if down, dim neutral if flat (0.00% once rounded) or unknown.
 * Roof light: beaconTone over ALL the tower's tracked stocks (every sector), dim while none has a day value.
 * Read only: the per-symbol { sector, day } map the page already loads (day = fraction, 0.01 = 1%). Presentation only.
 */
import { beaconTone, type BeaconTone, type SkyTone } from './skyline'

/** The towers' sectors, left to right, as the app names them (LiveView's SEC_SHORT keys). */
export const TOWER_SECTORS = {
  L: ['Technology', 'Consumer Discretionary', 'Industrials', 'Health Care', 'Finance', 'Energy'],
  R: ['Utilities', 'Telecommunications', 'Consumer Staples', 'Real Estate', 'Basic Materials'],
} as const
/**
 * Round 7: one 2-letter code per sector column (Jeremy's option B), drawn above the column like a building name. Same order
 * as TOWER_SECTORS: Tech, Discretionary, Industrials, Health, Financials, Energy | Utilities, Telecom, Staples, Real estate, Materials.
 */
export const TOWER_CODES = { L: ['TC', 'DS', 'IN', 'HL', 'FN', 'EN'], R: ['UT', 'TL', 'ST', 'RE', 'MT'] } as const
/**
 * Where the code plates stand (three.js units, from manifest-r7b.json towers): each tower's face centre (x, z), its unit
 * normal (x, z) and width, in `cols` equal columns left to right (tangent = (n.z, -n.x)); a plate is `w` x `h` m, its
 * bottom at y `y0` (just above the crown line, 14.17), `lift` m in front of the face.
 */
export const TOWER_LABEL = {
  L: { centre: [-88.17, -110.55], normal: [0.218, 0.976], width: 19, cols: 6 },
  R: { centre: [88.17, -110.55], normal: [-0.218, 0.976], width: 16.5, cols: 5 },
  w: 3.0, h: 2.25, y0: 14.4, lift: 0.5,
} as const
export interface TowerLabelQuad { side: TowerSide; col: number; code: string; corners: [number, number, number][] }
/** The plates' corners (bottom-left, bottom-right, top-right, top-left seen from the room), col = the column of the shared 11-wide grid. */
export function towerLabelQuads(): TowerLabelQuad[] {
  const out: TowerLabelQuad[] = []
  for (const side of ['L', 'R'] as const) {
    const f = TOWER_LABEL[side], tx = f.normal[1], tz = -f.normal[0], pitch = f.width / f.cols
    for (let c = 0; c < f.cols; c++) {
      const u = (c + 0.5 - f.cols / 2) * pitch
      const cx = f.centre[0] + tx * u + f.normal[0] * TOWER_LABEL.lift, cz = f.centre[1] + tz * u + f.normal[1] * TOWER_LABEL.lift
      const hx = tx * TOWER_LABEL.w / 2, hz = tz * TOWER_LABEL.w / 2, y0 = TOWER_LABEL.y0, y1 = y0 + TOWER_LABEL.h
      out.push({ side, col: (side === 'L' ? 0 : TOWER_SECTORS.L.length) + c, code: TOWER_CODES[side][c], corners: [[cx - hx, y0, cz - hz], [cx + hx, y0, cz + hz], [cx + hx, y1, cz + hz], [cx - hx, y1, cz - hz]] })
    }
  }
  return out
}

/** Windows per column: the round-5 towers have 48 floors (one window per floor in every column). */
export const TOWER_ROWS = 48
/**
 * The round-5 meshes (manifest-r7b.json). TOWER_WIN_<side>: one quad per window, every vertex of a quad on the centre
 * of its texel in ONE shared texture (towerTextureGrid: the left tower's sectors are columns 0-5, the right's 6-10).
 * TOWER_ROOF_<side>: the tower's roof light (beaconTone's colour).
 */
export const TOWER_MESHES = { win: { L: 'TOWER_WIN_L', R: 'TOWER_WIN_R' }, roof: { L: 'TOWER_ROOF_L', R: 'TOWER_ROOF_R' } } as const
/** The shared texture: one column per sector of both towers (left then right), TOWER_ROWS rows. */
export const TOWER_GRID = { width: TOWER_SECTORS.L.length + TOWER_SECTORS.R.length, height: TOWER_ROWS } as const

export type TowerSide = 'L' | 'R'
export type TowerCell = SkyTone | 'unused'
export interface TowerColumn { sector: string; symbols: string[]; cells: TowerCell[] }
/** up/total = the tower's tracked stocks (all its sectors, not only those in windows) and those up today. */
export interface Tower { side: TowerSide; sectors: readonly string[]; rows: number; columns: TowerColumn[]; up: number; total: number; beacon: BeaconTone }
export interface Towers { left: Tower; right: Tower }
export interface TowerInput { bySymbol?: Record<string, { sector?: string | null; day?: number | null } | null | undefined> | null }

const ok = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)
const toneOf = (v: number | null | undefined): SkyTone => (!ok(v) || Math.round(v * 10000) === 0 ? 'flat' : v > 0 ? 'up' : 'down')

export function towerWindows(x: TowerInput, rows: number = TOWER_ROWS): Towers {
  const N = Math.max(0, Math.floor(rows))
  const by = new Map<string, { sym: string; day: number | null | undefined }[]>()
  for (const [sym, s] of Object.entries(x.bySymbol ?? {})) {
    if (!s?.sector) continue
    const l = by.get(s.sector) ?? []; l.push({ sym, day: s.day }); by.set(s.sector, l)
  }
  const tower = (side: TowerSide): Tower => {
    const sectors = TOWER_SECTORS[side]
    let up = 0, total = 0, any = false
    const columns = sectors.map((sector) => {
      const list = (by.get(sector) ?? []).slice().sort((a, b) => {
        const ka = toneOf(a.day) === 'flat' ? -1 : Math.abs(a.day!), kb = toneOf(b.day) === 'flat' ? -1 : Math.abs(b.day!)
        return kb - ka || (a.sym < b.sym ? -1 : a.sym > b.sym ? 1 : 0)
      })
      total += list.length; up += list.filter((t) => toneOf(t.day) === 'up').length; any ||= list.some((t) => ok(t.day))
      const top = list.slice(0, N)
      return { sector, symbols: top.map((t) => t.sym), cells: [...top.map((t) => toneOf(t.day)), ...new Array<TowerCell>(N - top.length).fill('unused')] }
    })
    return { side, sectors, rows: N, columns, up, total, beacon: any ? beaconTone(up, total) : 'dim' }
  }
  return { left: tower('L'), right: tower('R') }
}

/** Window texel colours (display values, 0..255); 'unused' is alpha 0 (an unlit window, the material's own look). */
export const TOWER_RGB: Record<SkyTone, readonly [number, number, number]> = { up: [92, 255, 152], down: [255, 107, 107], flat: [58, 68, 64] }

/**
 * Both towers' shared data texture (TOWER_GRID: 11 x TOWER_ROWS): the left tower's sectors in columns 0-5, the right's
 * in 6-10, texel (col, row) at (row * width + col) * 4, row 0 = the top window (the sector's largest move). Upload it
 * with flipY off and NearestFilter: the bake's window UVs are ((col + 0.5) / 11, (row + 0.5) / 48), row 0 = top floor.
 * Rows past a tower's own (towers built with fewer rows) stay unused (alpha 0, black).
 */
export function towerTextureGrid(t: Towers, rgb: Record<SkyTone, readonly number[]> = TOWER_RGB): { width: number; height: number; data: Uint8Array } {
  const { width, height } = TOWER_GRID, data = new Uint8Array(width * height * 4)
  t.left.columns.concat(t.right.columns).forEach((c, col) => c.cells.slice(0, height).forEach((cell, row) => {
    if (cell === 'unused' || col >= width) return
    const o = (row * width + col) * 4; data.set(rgb[cell].slice(0, 3), o); data[o + 3] = 255
  }))
  return { width, height, data }
}

/** A stable key: the scene rewrites the tower textures only when this changes. */
export const towerKey = (t: Towers) => [t.left, t.right].map((x) => `${x.columns.map((c) => c.cells.map((k) => k[0]).join('')).join(',')}:${x.beacon[0]}`).join('|')
