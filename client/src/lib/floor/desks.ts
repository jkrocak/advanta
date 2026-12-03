/**
 * Trading-floor state adapter: one desk per configured strategy (pf.sleeves), fed from the provisional board.
 * Presentation only: nothing here creates signals, orders or trades.
 */
import { shortMap, toInstant } from '../live/model'

export interface Candidate { symbol: string; status: string; met: number; of: number; price: number | null; firstPrice: number | null; spark: number[]; trigger: string; tf: string }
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

export function deriveDesks(prov: any, pf: any, now = Date.now()): DeskState[] {
  const short = shortMap(pf)
  const scan = scanInfo(prov, now)
  const rows = (prov?.board || []) as any[]
  const by = new Map<string, any[]>()
  for (const r of rows) { if (!by.has(r.strategyId)) by.set(r.strategyId, []); by.get(r.strategyId)!.push(r) }
  const rank: Record<string, number> = { confirmed: 0, likely: 1 }
  return ((pf?.sleeves || []) as any[]).map((s) => {
    const list = (by.get(s.id) || []).filter((r) => r.status === 'likely' || r.status === 'confirmed')
      .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (b.of ? b.met / b.of : 0) - (a.of ? a.met / a.of : 0) || String(a.symbol).localeCompare(String(b.symbol)))
    const candidates: Candidate[] = list.map((r) => ({ symbol: r.symbol, status: r.status, met: r.met ?? 0, of: r.of ?? 0, price: r.price ?? null, firstPrice: r.firstPrice ?? null, spark: Array.isArray(r.spark) ? r.spark : [], trigger: r.trigger ?? '', tf: r.tf ?? s.rung ?? 'daily' }))
    const active = prov?.rules?.[s.rung]?.active !== false
    const status: DeskState['status'] = !active ? 'disabled' : !scan.ok ? 'error' : candidates.length ? 'opportunities' : 'idle'
    const last = list.reduce((m: number | null, r) => { const t = r.updatedAt ? toInstant(r.updatedAt) : null; return t != null && (m == null || t > m) ? t : m }, null)
    return { strategyId: s.id, name: s.short ?? short(s.id), long: s.name ?? '', tf: s.rung ?? 'daily', status, opportunityCount: candidates.length, candidates, open: s.open ?? 0, lastUpdatedAt: last ?? scan.lastAt }
  })
}
