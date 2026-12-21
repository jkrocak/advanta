/**
 * Dashboard-only navigation (Dec 14, Jeremy: "a dashboard based site where I can pick and choose what details I want"):
 * while you are on the floor, a link to a stock, Market or Strategies opens as a sheet over the floor instead of leaving it.
 * Pure: given where a link points and where you are, the floor address to go to instead (or null to navigate normally).
 */
import type { LocationQueryRaw } from 'vue-router'
type Q = LocationQueryRaw
export interface Loc { path: string; query: Q; matched?: unknown[] }
/** the floor's own URL keys, kept through every panel change */
export const FLOOR_KEEP = ['room', 'roomDay', 'preview', 'floorWorker', 'perf'] as const
export type PanelKind = 'strategies' | 'market'

const pick = (q: Q, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => q[k] != null).map((k) => [k, q[k]]))
const strip = (q: Q) => Object.fromEntries(Object.entries(q).filter(([, v]) => v != null && v !== ''))

export function floorTarget(to: Loc, from: Loc): { path: '/'; query: Q } | null {
  if (from.path !== '/' || !from.matched?.length || to.path === '/') return null
  const keep = pick(from.query, FLOOR_KEEP)
  const stock = to.path.match(/^\/stocks\/([^/]+)\/?$/)
  if (stock) {
    // inside the Market sheet keep its screener filters; from anywhere else start clean
    const base = from.query.panel === 'market' ? { ...from.query } : keep
    return { path: '/', query: strip({ ...base, panel: 'market', mt: 'stocks', sym: decodeURIComponent(stock[1]).toUpperCase() }) }
  }
  if (to.path === '/stocks') return { path: '/', query: strip({ ...keep, ...to.query, panel: 'market', mt: 'stocks' }) }
  if (to.path === '/patterns' || to.path === '/journal' || to.path === '/flow') return { path: '/', query: strip({ ...keep, panel: 'market', mt: to.path.slice(1) }) }
  if (to.path === '/strategy') return { path: '/', query: strip({ ...keep, ...to.query, panel: 'strategies' }) }
  return null
}

/** The floor address with a panel open (or closed when kind is null). */
export function panelQuery(current: Q, kind: PanelKind | null, extra: Q = {}): Q {
  return strip({ ...pick(current, FLOOR_KEEP), ...(kind ? { panel: kind } : {}), ...extra })
}
