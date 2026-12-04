/**
 * The city's data windows (market-state visuals, Phase A item 2): 8 buildings, one per sector, each window a top
 * stock in that sector, green if it is up today, red if down, dim neutral if flat (0.00% once rounded) or unknown.
 * Read only: the sector list the wall already shows and the per-symbol { sector, day } map (day = fraction, 0.01 = 1%).
 * Presentation only.
 *
 * Sectors: the 8 with the most tracked stocks (per-symbol map), ties in the wall's order; with no per-symbol data, the
 * wall's first 8. Rank r goes to building SKY_CITY.rank[r] (the best-seen buildings first).
 * Windows: the sector's stocks by size of move (largest |day| first, ties by symbol), flat and unknown last. The k-th
 * stock takes the building's k-th window in `order` (the windows seen at the TV fit first, then the rest, each top-left
 * first), so the biggest moves land where they show. The output is in building order (L1..L4, R1..R4 = texture rows
 * 0..7) with one tone per window index i (texture column); windows with no stock are 'unused'.
 * Extra: the scene draws each window as several small offices, one stock per office, so the sector's stocks past the
 * window count (same order, up to SKY_EXTRA per window) come out in `extra`; extra k goes to window order[k % n].
 */
export type SkyTone = 'up' | 'down' | 'flat'
export type BeaconTone = 'green' | 'red' | 'dim'
/**
 * up/down count the building's windows. tracked = every symbol of the sector in the per-symbol map (not only the ones
 * in windows), trackedUp = those up today (day rounds above 0.00%); beacon = beaconTone(trackedUp, tracked), or 'dim'
 * when the building has no sector or none of its stocks has a day value yet.
 */
export interface SkyBuilding { id: string; sector: string; short: string; windows: (SkyTone | 'unused')[]; extra: SkyTone[]; up: number; down: number; tracked: number; trackedUp: number; beacon: BeaconTone }
export interface SkyInput {
  sectors: { sector: string; short?: string; day?: number | null }[]
  bySymbol?: Record<string, { sector?: string | null; day?: number | null } | null | undefined> | null
}
export interface SkyCity { ids: readonly string[]; windows: readonly number[]; visible: readonly (readonly number[])[]; rank: readonly number[] }
export const SKY_BUILDINGS = 8
export const SKY_WINDOWS = 32
/** Extra stocks per window (each its own small office in the window's grid), past the window count. */
export const SKY_EXTRA = 2
/**
 * The round-3 bake's data buildings (docs room-spec-round-3.json, city.buildings): window count (3x6 or 4x8, row-major
 * from the top-left) and the windows visible at the app's baked TV fit between the rails (ray-cast in the bake). L4/R4
 * (beside the display, through the side glass) show the most, then L1, R1, L3, R2, R3 (9 each), L2 (6).
 */
export const SKY_CITY: SkyCity = {
  ids: ['L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4'],
  windows: [18, 18, 18, 32, 18, 18, 18, 32],
  visible: [
    [0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 21, 22, 25, 26, 29, 30],
    [0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 21, 22, 25, 26, 29, 30],
  ],
  rank: [3, 7, 0, 4, 2, 5, 6, 1], // sector rank -> building: L4, R4, L1, R1, L3, R2, R3, L2
}

const ok = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)
const toneOf = (v: number | null | undefined): SkyTone => (!ok(v) || Math.round(v * 10000) === 0 ? 'flat' : v > 0 ? 'up' : 'down')
/**
 * The rooftop beacon (market-state item 3): green if more than half of the sector's tracked stocks are up, red
 * otherwise (exactly half is red; flat and unknown count as not up), dim neutral with no stocks (n = 0).
 */
export const beaconTone = (up: number, n: number): BeaconTone => (!(n > 0) ? 'dim' : up * 2 > n ? 'green' : 'red')
/** A building's window order: its visible windows first, then the others, each in index order. */
export const windowOrder = (count: number, visible: readonly number[]) => {
  const vis = visible.filter((i) => i >= 0 && i < count)
  return [...vis, ...Array.from({ length: count }, (_, i) => i).filter((i) => !vis.includes(i))]
}

export function skylineBuildings(x: SkyInput, city: SkyCity = SKY_CITY): SkyBuilding[] {
  const stocks = new Map<string, { sym: string; day: number | null | undefined }[]>()
  for (const [sym, s] of Object.entries(x.bySymbol ?? {})) {
    if (!s?.sector) continue
    const l = stocks.get(s.sector) ?? []; l.push({ sym, day: s.day }); stocks.set(s.sector, l)
  }
  const seen = new Set<string>()
  const secs = x.sectors.filter((s) => s.sector && !seen.has(s.sector) && seen.add(s.sector))
    .map((s, i) => ({ s, i, n: stocks.get(s.sector)?.length ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i).slice(0, city.ids.length)
  if (!secs.length) return []
  const out: SkyBuilding[] = city.ids.map((id, b) => ({ id, sector: '', short: '', windows: new Array(city.windows[b]).fill('unused'), extra: [] as SkyTone[], up: 0, down: 0, tracked: 0, trackedUp: 0, beacon: 'dim' as BeaconTone }))
  secs.forEach(({ s }, r) => {
    const b = city.rank[r] ?? r, o = out[b], order = windowOrder(city.windows[b], city.visible[b] ?? [])
    const list = (stocks.get(s.sector) ?? []).slice().sort((a, b2) => {
      const ka = toneOf(a.day) === 'flat' ? -1 : Math.abs(a.day!), kb = toneOf(b2.day) === 'flat' ? -1 : Math.abs(b2.day!)
      return kb - ka || (a.sym < b2.sym ? -1 : a.sym > b2.sym ? 1 : 0)
    })
    list.slice(0, order.length).forEach((t, k) => { o.windows[order[k]] = toneOf(t.day) })
    o.extra = list.slice(order.length, order.length * (1 + SKY_EXTRA)).map((t) => toneOf(t.day))
    o.sector = s.sector; o.short = s.short ?? s.sector
    o.up = o.windows.filter((t) => t === 'up').length; o.down = o.windows.filter((t) => t === 'down').length
    const all = stocks.get(s.sector) ?? []
    o.tracked = all.length; o.trackedUp = all.filter((t) => toneOf(t.day) === 'up').length
    o.beacon = all.some((t) => ok(t.day)) ? beaconTone(o.trackedUp, o.tracked) : 'dim'
  })
  return out
}

/** A stable key: the scene rewrites its window colours only when this changes. */
export const skylineKey = (b: SkyBuilding[]) => b.map((x) => `${x.sector}:${x.windows.map((t) => t[0]).join('')}:${x.extra.map((t) => t[0]).join('')}:${x.beacon[0]}`).join('|')
