/**
 * Trading-floor state adapter: one desk per configured strategy (pf.sleeves), fed from the provisional board.
 * Presentation only: nothing here creates signals, orders or trades.
 */
import { shortMap, toInstant } from '../live/model'
import { strategyFamily } from './strategyCode'

export interface Candidate { symbol: string; status: string; met: number; of: number; price: number | null; firstPrice: number | null; spark: number[]; trigger: string; tf: string; /** open positions: entry time (ms) and $ P&L of the position, for the v9 monitor */ entryAt?: number | null; pnl?: number | null }
export interface DeskState {
  strategyId: string
  name: string
  long: string
  tf: string
  status: 'idle' | 'scanning' | 'opportunities' | 'error' | 'disabled'
  opportunityCount: number
  candidates: Candidate[]
  open: number
  lastUpdatedAt: number | null
}
export interface ScanInfo { ok: boolean; stale: boolean; checked: number | null; lastAt: number | null; nextAt: number | null; marketOpen: boolean }

const TF: Record<string, string> = { daily: '1D', weekly: '1W', '1h': '1H', '4h': '4H' }
export const tfShort = (tf: string) => TF[tf] ?? tf

/** Scan status from the provisional payload: a failed or late watch step is never shown as a fresh, successful one. */
export function scanInfo(prov: any, now: number): ScanInfo {
  const lastAt = prov?.lastCheckedAt ? toInstant(prov.lastCheckedAt) : null
  const nextAt = prov?.nextCheckAt ? toInstant(prov.nextCheckAt) : null
  const every = (prov?.everyMin ?? 15) * 60_000
  const ok = !prov?.lastRun || prov.lastRun.status === 'ok'
  const stale = !!prov?.marketOpen && lastAt != null && now - lastAt > every * 2 + 5 * 60_000
  return { ok, stale, checked: prov?.lastRun?.summary?.checked ?? null, lastAt, nextAt, marketOpen: !!prov?.marketOpen }
}

/** Strategies added after the 10-desk floor art was baked: no desk on the 3D floor (they show on Strategies, Trades and the portfolio). */
export const NO_DESK = new Set(['wolfe_wave', 'session_model'])

/** v9 (12-slot dec9e floor): room for the strategies that had no desk on the 10-desk art; session_model still has none. */
export const NO_DESK_V9 = new Set(['session_model'])
export function deriveDesks(prov: any, pf: any, now = Date.now(), v9 = false): DeskState[] {
  const short = shortMap(pf)
  const scan = scanInfo(prov, now)
  const rows = (prov?.board || []) as any[]
  const by = new Map<string, any[]>()
  for (const r of rows) { if (!by.has(r.strategyId)) by.set(r.strategyId, []); by.get(r.strategyId)!.push(r) }
  const rank: Record<string, number> = { confirmed: 0, likely: 1 }
  // sleeves flagged noDesk (added after the baked 10-desk floor: wolfe_wave, session_model) show everywhere except as a desk
  return ((pf?.sleeves || []) as any[]).filter((s) => (v9 ? !NO_DESK_V9.has(s.id) && !(s.noDesk && s.id !== 'wolfe_wave') : !s.noDesk && !NO_DESK.has(s.id))).map((s) => {
    const list = (by.get(s.id) || []).filter((r) => r.status === 'likely' || r.status === 'confirmed')
      .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (b.of ? b.met / b.of : 0) - (a.of ? a.met / a.of : 0) || String(a.symbol).localeCompare(String(b.symbol)))
    const candidates: Candidate[] = list.map((r) => ({ symbol: r.symbol, status: r.status, met: r.met ?? 0, of: r.of ?? 0, price: r.price ?? null, firstPrice: r.firstPrice ?? null, spark: Array.isArray(r.spark) ? r.spark : [], trigger: r.trigger ?? '', tf: r.tf ?? s.rung ?? 'daily' }))
    const active = prov?.rules?.[s.rung]?.active !== false
    const status: DeskState['status'] = !active ? 'disabled' : !scan.ok ? 'error' : candidates.length ? 'opportunities' : 'idle'
    const last = list.reduce((m: number | null, r) => { const t = r.updatedAt ? toInstant(r.updatedAt) : null; return t != null && (m == null || t > m) ? t : m }, null)
    return { strategyId: s.id, name: s.short ?? short(s.id), long: s.name ?? '', tf: s.rung ?? 'daily', status, opportunityCount: candidates.length, candidates, open: s.open ?? 0, lastUpdatedAt: last ?? scan.lastAt }
  })
}

/** A merged Potential Buys card belongs to the lead strategy (bySymbol already puts the closest / first one first). */
export function waitDeskId(card: { strategyId: string; strats?: readonly { id: string }[] }): string {
  return card.strats?.[0]?.id || card.strategyId
}

/**
 * A merged In Trades card belongs to the desk with the largest position value (entry x shares / `cost`) among its
 * real open legs. Tie or unknown cost: the lead strategy on the card (bySymbol's first, which is largest |%| first).
 * Shadow (control) rows have no strategy desk; pending live buys belong on Potential Buys, not here.
 */
export function tradeDeskId(
  card: { symbol: string; strategyId: string; strats?: readonly { id: string }[]; control?: boolean; pending?: boolean },
  items: readonly { symbol: string; strategyId: string; cost?: number | null; pending?: boolean; control?: boolean }[],
): string | null {
  if (card.control || card.pending) return null
  const same = items.filter((x) => x.symbol === card.symbol && !x.pending && !x.control)
  let bestId: string | null = null, best = -Infinity, found = false
  for (const x of same) {
    const c = typeof x.cost === 'number' && Number.isFinite(x.cost) ? x.cost : null
    if (c == null) continue
    if (!found || c > best) { best = c; bestId = x.strategyId; found = true }
  }
  if (found && bestId) return bestId
  return card.strats?.[0]?.id || card.strategyId
}

export type PanelWait = { symbol: string; strategyId: string; strats?: readonly { id: string }[]; kind?: string; met?: number; of?: number; price?: number | null; firstPrice?: number | null; spark?: number[]; tf?: string }
export type PanelTrade = { symbol: string; strategyId: string; strats?: readonly { id: string }[]; control?: boolean; pending?: boolean; price?: number; entry?: number; entryAt?: number; pnl?: number | null }

/**
 * Overlay the desks with counts and monitor stocks taken from the exact lists the side panels render (waitCards /
 * tradeCards). Do not re-derive those lists. Left bubble = that desk's Potential Buys cards; right bubble = that
 * desk's In Trades cards (real opens only). The monitor rotates through those same stocks (In Trades first, then
 * Potential Buys). 'No stocks' only when both bubbles are 0.
 */
export function applyDeskPanels(
  desks: DeskState[],
  waitCards: readonly PanelWait[],
  tradeCards: readonly PanelTrade[],
  tradeItems: readonly { symbol: string; strategyId: string; cost?: number | null; pending?: boolean; control?: boolean }[] = [],
): DeskState[] {
  const ids = new Set(desks.map((d) => d.strategyId))
  const left = new Map<string, PanelWait[]>()
  const right = new Map<string, PanelTrade[]>()
  for (const w of waitCards) {
    const id = waitDeskId(w)
    if (!ids.has(id)) continue
    const list = left.get(id) ?? []
    list.push(w)
    left.set(id, list)
  }
  for (const t of tradeCards) {
    const id = tradeDeskId(t, tradeItems)
    if (!id || !ids.has(id)) continue
    const list = right.get(id) ?? []
    list.push(t)
    right.set(id, list)
  }
  return desks.map((d) => {
    const buys = left.get(d.strategyId) ?? []
    const holds = right.get(d.strategyId) ?? []
    const seen = new Set<string>()
    const candidates: Candidate[] = []
    const add = (c: Candidate) => { if (!c.symbol || seen.has(c.symbol)) return; seen.add(c.symbol); candidates.push(c) }
    for (const t of holds) add({ symbol: t.symbol, status: 'open', met: 1, of: 1, price: t.price ?? null, firstPrice: t.entry ?? null, spark: [], trigger: '', tf: d.tf, entryAt: t.entryAt ?? null, pnl: t.pnl ?? null })
    for (const w of buys) add({ symbol: w.symbol, status: w.kind === 'order' ? 'confirmed' : (w.kind ?? 'likely'), met: w.met ?? 0, of: w.of ?? 0, price: w.price ?? null, firstPrice: w.firstPrice ?? null, spark: Array.isArray(w.spark) ? w.spark : [], trigger: '', tf: w.tf ?? d.tf })
    const opportunityCount = buys.length
    const status: DeskState['status'] = d.status === 'disabled' || d.status === 'error' ? d.status : opportunityCount ? 'opportunities' : 'idle'
    return { ...d, opportunityCount, candidates, open: holds.length, status }
  })
}

/**
 * v9 floor: one desk per strategy FAMILY (versions ignored, see strategyCode): members' lists are merged (In Trades
 * first, then Potential Buys, each symbol once), counts summed. The desk keeps the first member's id (clicks and
 * per-desk maps use it; floorDeskId maps any member id to it). Display only.
 */
export function mergeDeskFamilies(desks: readonly DeskState[]): DeskState[] {
  const fam = new Map<string, DeskState[]>()
  for (const d of desks) { const f = strategyFamily(d.strategyId); const l = fam.get(f) ?? []; l.push(d); fam.set(f, l) }
  return [...fam.values()].map((g) => {
    if (g.length === 1) return g[0]
    const seen = new Set<string>(), candidates: Candidate[] = []
    const add = (c: Candidate) => { if (seen.has(c.symbol)) return; seen.add(c.symbol); candidates.push(c) }
    for (const d of g) d.candidates.filter((c) => c.status === 'open').forEach(add)
    for (const d of g) d.candidates.filter((c) => c.status !== 'open').forEach(add)
    const opportunityCount = g.reduce((a, d) => a + d.opportunityCount, 0), open = g.reduce((a, d) => a + d.open, 0)
    const st = g.map((d) => d.status)
    const status: DeskState['status'] = st.includes('opportunities') ? 'opportunities' : st.includes('error') ? 'error' : st.every((x) => x === 'disabled') ? 'disabled' : st.includes('scanning') ? 'scanning' : 'idle'
    const lu = g.map((d) => d.lastUpdatedAt).filter((t): t is number => t != null)
    const name = g[0].name.replace(/\s+v?\d+(?:\.\d+)*$/i, '')
    return { ...g[0], name, status, opportunityCount, open, candidates, lastUpdatedAt: lu.length ? Math.max(...lu) : g[0].lastUpdatedAt }
  })
}
/** The floor desk id for any strategy id (its family's first desk in `desks`), or the id itself. */
export function floorDeskId(id: string, desks: readonly DeskState[]): string {
  const f = strategyFamily(id)
  return desks.find((d) => strategyFamily(d.strategyId) === f)?.strategyId ?? id
}
