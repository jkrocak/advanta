/**
 * The two towers' data windows (v5 floor visuals, ?room=v5; data only, the tower geometry comes with the final5 bake).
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
/** Windows per column (the same for every column; a parameter until the bake's window count is known). */
export const TOWER_ROWS = 46
/**
 * Mesh names the scene looks for (material hooks). Provisional: the final5 bake's manifest names win; remap them here
 * when it lands. TOWER_WIN_<side>: the tower's window mesh, its UVs pointing at texel (col, row) of a cols x rows
 * texture (row 0 = top, see towerTexture). TOWER_BEACON_<side>: its roof light. Missing meshes: nothing happens.
 */
export const TOWER_HOOKS = { win: { L: 'TOWER_WIN_L', R: 'TOWER_WIN_R' }, beacon: { L: 'TOWER_BEACON_L', R: 'TOWER_BEACON_R' } } as const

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
 * One tower's data texture: width = its columns (sectors), height = rows; texel (col, row) at (row * width + col) * 4,
 * row 0 = the top window (the sector's largest move). Upload it with flipY off and NearestFilter: v = (row + 0.5) / rows
 * then counts from the top, as the bake's window UVs are to (remap here if the manifest says otherwise).
 */
export function towerTexture(t: Tower, rgb: Record<SkyTone, readonly number[]> = TOWER_RGB): { width: number; height: number; data: Uint8Array } {
  const width = t.columns.length, height = t.rows, data = new Uint8Array(width * height * 4)
  t.columns.forEach((c, col) => c.cells.forEach((cell, row) => {
    if (cell === 'unused') return
    const o = (row * width + col) * 4; data.set(rgb[cell].slice(0, 3), o); data[o + 3] = 255
  }))
  return { width, height, data }
}

/** A stable key: the scene rewrites the tower textures only when this changes. */
export const towerKey = (t: Towers) => [t.left, t.right].map((x) => `${x.columns.map((c) => c.cells.map((k) => k[0]).join('')).join(',')}:${x.beacon[0]}`).join('|')
