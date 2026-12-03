/**
 * Live Floor data model: pure functions over the existing read-only endpoints
 * (/lquid/provisional and /lquid/portfolio). No trading logic lives here.
 * All instants are UTC on the wire and shown in the viewer's own time zone.
 */
export type WaitKind = 'likely' | 'confirmed' | 'order'
export interface WaitItem { key: string; symbol: string; strategyId: string; short: string; kind: WaitKind; firstSeen: number }
export interface TradeItem { key: string; symbol: string; strategyId: string; short: string; pnlPct: number; entry: number; price: number; stop: number | null; target: number | null }
export type EventKind = 'likely' | 'confirmed' | 'not_confirmed' | 'entry' | 'exit' | 'skip' | 'veto'
export interface LiveEvent { key: string; at: number; kind: EventKind; symbol: string; short: string; pnl?: number | null }
export interface NodeItem { id: string; short: string; rung: string; likely: number; open: number; usage: number }

const ms = (x: any) => (x == null ? NaN : typeof x === 'number' ? x : Date.parse(x))

/** ET wall-clock parts for an instant. */
export function etParts(t: number) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
  const p: any = {}
  for (const x of f.formatToParts(new Date(t))) p[x.type] = x.value
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour, minute: +p.minute, weekday: p.weekday as string }
}

/** Instant for an ET wall-clock time ('YYYY-MM-DD', hour, minute). */
export function etToMs(ymd: string, hour = 0, minute = 0): number {
  const [y, m, d] = ymd.split('-').map(Number)
  let t = Date.UTC(y, m - 1, d, hour + 5, minute)
  for (let k = 0; k < 2; k++) {
    const p = etParts(t)
    const got = Date.UTC(+p.date.slice(0, 4), +p.date.slice(5, 7) - 1, +p.date.slice(8, 10), p.hour, p.minute)
    t += Date.UTC(y, m - 1, d, hour, minute) - got
  }
  return t
}

/** API time to an instant: ISO instants as-is; 'YYYY-MM-DD HH:MM' are ET bar keys; bare dates mean that session's close. */
export function toInstant(x: any): number {
  if (x == null) return NaN
  const s = String(x)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return etToMs(s, 16, 0)
  const m = s.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})$/)
  if (m) return etToMs(m[1], +m[2], +m[3])
  return ms(s)
}

export function shortMap(pf: any): (id: string) => string {
  const m = new Map<string, string>((pf?.sleeves || []).map((s: any) => [s.id, s.short]))
  return (id: string) => m.get(id) ?? id
}

export function deriveWaiting(prov: any, pf: any): WaitItem[] {
  const short = shortMap(pf)
  const out = new Map<string, WaitItem>()
  for (const o of pf?.pending || []) {
    const key = `${o.strategyId}|${o.symbol}`
    out.set(key, { key, symbol: o.symbol, strategyId: o.strategyId, short: short(o.strategyId), kind: 'order', firstSeen: toInstant(o.signalDate) })
  }
  for (const r of prov?.board || []) {
    if (r.status !== 'likely' && r.status !== 'confirmed') continue
    const key = `${r.strategyId}|${r.symbol}`
    if (out.has(key)) continue
    out.set(key, { key, symbol: r.symbol, strategyId: r.strategyId, short: short(r.strategyId), kind: r.status, firstSeen: ms(r.firstSeen ?? r.createdAt) })
  }
  const rank = { order: 0, confirmed: 1, likely: 2 }
  return [...out.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || (b.firstSeen || 0) - (a.firstSeen || 0) || a.symbol.localeCompare(b.symbol))
}

export function deriveTrades(pf: any): TradeItem[] {
  const short = shortMap(pf)
  return (pf?.open || []).map((p: any) => ({
    key: `${p.strategyId}|${p.symbol}`, symbol: p.symbol, strategyId: p.strategyId, short: short(p.strategyId),
    pnlPct: p.unrealizedPct ?? 0, entry: p.entry, price: p.price, stop: p.stop ?? null, target: p.target ?? null,
  })).sort((a: TradeItem, b: TradeItem) => b.pnlPct - a.pnlPct)
}

export function deriveEvents(prov: any, pf: any, limit = 24): LiveEvent[] {
  const short = shortMap(pf)
  const ev: LiveEvent[] = []
  const seen = new Set<string>()
  const add = (e: LiveEvent) => { if (!seen.has(e.key) && isFinite(e.at)) { seen.add(e.key); ev.push(e) } }
  for (const a of pf?.activity || []) add({ key: `a|${a.kind}|${a.sleeve}|${a.symbol}|${a.at}`, at: toInstant(a.at), kind: a.kind === 'entry' ? 'entry' : 'exit', symbol: a.symbol, short: a.sleeveName ?? short(a.sleeve), pnl: null })
  for (const e of pf?.events || []) add({ key: `e|${e.kind}|${e.sleeve}|${e.symbol}|${e.at}`, at: toInstant(e.at), kind: e.kind, symbol: e.symbol, short: e.sleeveName ?? short(e.sleeve), pnl: null })
  for (const r of prov?.review || []) if (r.status === 'confirmed' || r.status === 'not_confirmed') add({ key: `r|${r.status}|${r.strategyId}|${r.symbol}|${r.barKey}`, at: ms(r.settledAt ?? r.updatedAt), kind: r.status, symbol: r.symbol, short: short(r.strategyId) })
  for (const r of prov?.board || []) if (r.firstSeen && (r.status === 'likely' || r.status === 'confirmed')) add({ key: `b|likely|${r.strategyId}|${r.symbol}|${r.barKey}`, at: ms(r.firstSeen), kind: 'likely', symbol: r.symbol, short: short(r.strategyId) })
  return ev.sort((a, b) => b.at - a.at).slice(0, limit)
}

export function deriveNodes(prov: any, pf: any): NodeItem[] {
  const cap = pf?.alloc?.maxSleevePct || 0.2
  const likely = new Map<string, number>()
  for (const r of prov?.board || []) if (r.status === 'likely' || r.status === 'confirmed') likely.set(r.strategyId, (likely.get(r.strategyId) ?? 0) + 1)
  return (pf?.sleeves || []).map((s: any) => ({ id: s.id, short: s.short, rung: s.rung, likely: likely.get(s.id) ?? 0, open: s.open ?? 0, usage: Math.min(1, (s.pctOfEquity ?? 0) / cap) }))
}

const WEEKDAY = (w: string) => w !== 'Sat' && w !== 'Sun'

/** Calm off-hours milestones (weekday ET): open 9:30, first check 9:45, close 16:00, nightly window 17:00. */
export function milestones(now: number): number[] {
  const out: number[] = []
  for (let d = -3; d <= 4; d++) {
    const p = etParts(now + d * 86400e3)
    if (!WEEKDAY(p.weekday)) continue
    for (const [h, m] of [[9, 30], [9, 45], [16, 0], [17, 0]]) out.push(etToMs(p.date, h, m))
  }
  return out.sort((a, b) => a - b)
}

export interface Cycle { mode: 'market' | 'idle'; start: number; end: number; frac: number }

/**
 * The droplet clock. In market hours it fills from the last finished check to the next one (the 15-minute
 * slot plus the usual finish lag), so it is full right when fresh results land. Off hours it fills slowly
 * between session milestones.
 */
export function cycleOf(prov: any, now: number): Cycle {
  const every = (prov?.everyMin || 15) * 60e3
  const next = ms(prov?.nextCheckAt)
  const last = ms(prov?.lastCheckedAt)
  if (prov?.marketOpen && isFinite(next)) {
    const lag = isFinite(last) ? Math.min(5 * 60e3, Math.max(0, last - Math.floor(last / every) * every)) : 90e3
    const end = next + lag
    const start = isFinite(last) && last > end - 2 * every ? Math.max(last, end - every) : end - every
    return { mode: 'market', start, end, frac: clamp01((now - start) / (end - start)) }
  }
  const ms_ = milestones(now)
  const end = ms_.find((t) => t > now) ?? now + 3600e3
  const start = [...ms_].reverse().find((t) => t <= now) ?? end - 3600e3
  return { mode: 'idle', start, end, frac: clamp01((now - start) / (end - start)) }
}

export const clamp01 = (x: number) => (isFinite(x) ? Math.max(0, Math.min(1, x)) : 0)

/** Keys present now that were not present before. */
export const added = (prev: Set<string>, now: { key: string }[]) => now.filter((x) => !prev.has(x.key)).map((x) => x.key)
