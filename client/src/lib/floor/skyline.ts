/**
 * The skyline's data windows (market-state visuals, Phase A item 2): 8 buildings, one per sector, each window a top
 * stock in that sector, green if it is up today, red if down, dim neutral if flat (0.00% once rounded) or unknown.
 * Read only: the sector list the wall already shows and the per-symbol { sector, day } map (day = fraction, 0.01 = 1%).
 * Presentation only.
 *
 * Sectors: the 8 with the most tracked stocks (per-symbol map), ties in the wall's order; with no per-symbol data, the
 * wall's first 8. Building order = that rank (the scene puts #1 and #2 on the buildings seen best).
 * Windows: the sector's stocks by size of move (largest |day| first, ties by symbol), flat and unknown last, at most
 * `windows` of them. A sector with no tracked stocks has no windows (the scene leaves that building as baked).
 */
export type SkyTone = 'up' | 'down' | 'flat'
export interface SkyBuilding { sector: string; short: string; windows: SkyTone[]; up: number; down: number }
export interface SkyInput {
  sectors: { sector: string; short?: string; day?: number | null }[]
  bySymbol?: Record<string, { sector?: string | null; day?: number | null } | null | undefined> | null
}
export const SKY_BUILDINGS = 8
export const SKY_WINDOWS = 32

const ok = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)
const toneOf = (v: number | null | undefined): SkyTone => (!ok(v) || Math.round(v * 10000) === 0 ? 'flat' : v > 0 ? 'up' : 'down')

export function skylineBuildings(x: SkyInput, buildings = SKY_BUILDINGS, windows = SKY_WINDOWS): SkyBuilding[] {
  const stocks = new Map<string, { sym: string; day: number | null | undefined }[]>()
  for (const [sym, s] of Object.entries(x.bySymbol ?? {})) {
    if (!s?.sector) continue
    const l = stocks.get(s.sector) ?? []; l.push({ sym, day: s.day }); stocks.set(s.sector, l)
  }
  const seen = new Set<string>()
  const secs = x.sectors.filter((s) => s.sector && !seen.has(s.sector) && seen.add(s.sector))
    .map((s, i) => ({ s, i, n: stocks.get(s.sector)?.length ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i).slice(0, buildings)
  return secs.map(({ s }) => {
    const list = (stocks.get(s.sector) ?? []).slice().sort((a, b) => {
      const ka = toneOf(a.day) === 'flat' ? -1 : Math.abs(a.day!), kb = toneOf(b.day) === 'flat' ? -1 : Math.abs(b.day!)
      return kb - ka || (a.sym < b.sym ? -1 : a.sym > b.sym ? 1 : 0)
    }).slice(0, windows)
    const w = list.map((t) => toneOf(t.day))
    return { sector: s.sector, short: s.short ?? s.sector, windows: w, up: w.filter((t) => t === 'up').length, down: w.filter((t) => t === 'down').length }
  })
}

/** A stable key: the scene rewrites its window colours only when this changes. */
export const skylineKey = (b: SkyBuilding[]) => b.map((x) => `${x.sector}:${x.windows.map((t) => t[0]).join('')}`).join('|')
