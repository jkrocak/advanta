/** Pure helpers for the visual Trades page (display only). Real fields from GET /lquid/portfolio; nothing here is invented. */

export type ReasonKey = 'sleeve' | 'risk' | 'pos' | 'cash' | 'stock' | 'paused' | 'news' | 'skeptic' | 'history' | 'zone' | 'other'
export type NotTakenKind = 'skip' | 'veto' | 'cancel'

export const REASON_LABEL: Record<ReasonKey, string> = {
  sleeve: 'Sleeve / pool cap (strategy full)',
  risk: 'Open risk cap',
  pos: 'Position cap: under 1 share',
  cash: 'Cash floor',
  stock: 'Per-stock cap',
  paused: 'Portfolio paused',
  news: 'News veto',
  skeptic: 'Skeptic veto',
  history: 'Young stock (history gate)',
  zone: 'Stale signal / buy zone',
  other: 'Other',
}
export const REASON_ORDER: ReasonKey[] = ['sleeve', 'risk', 'pos', 'cash', 'stock', 'paused', 'news', 'skeptic', 'history', 'zone', 'other']

/** Map the server's free-text statusReason to a reason category (wording from core/portfolio.ts, open-fill.ts, ladder-engine.ts, paper.service.ts). */
export function reasonKey(reason: unknown): ReasonKey {
  const r = String(reason ?? '').toLowerCase()
  if (!r) return 'other'
  if (r.includes('skeptic veto')) return 'skeptic'
  if (r.includes('news veto')) return 'news'
  if (r.includes('sleeve full') || r.includes('intraday cap')) return 'sleeve'
  if (r.includes('open risk cap') || r.includes('risk per trade') || r.includes('risk budget')) return 'risk'
  if (r.includes('position cap') || r.includes('less than 1 share')) return 'pos'
  if (r.includes('cash floor')) return 'cash'
  if (r.includes('stock cap')) return 'stock'
  if (r.includes('paused')) return 'paused'
  if (r.includes('years of history') || r.includes('low confidence')) return 'history'
  if (r.includes('buy zone') || r.includes('stale') || r.includes('opened ')) return 'zone'
  return 'other'
}


/** Add up [{reason, n}] rows into per-category counts. */
export function countByReason(rows: { reason: string; n: number }[] | undefined | null): Partial<Record<ReasonKey, number>> {
  const out: Partial<Record<ReasonKey, number>> = {}
  for (const x of rows || []) { const k = reasonKey(x.reason); out[k] = (out[k] ?? 0) + (x.n || 0) }
  return out
}
export function mergeCounts(...parts: Partial<Record<ReasonKey, number>>[]): Partial<Record<ReasonKey, number>> {
  const out: Partial<Record<ReasonKey, number>> = {}
  for (const p of parts) for (const k of Object.keys(p) as ReasonKey[]) out[k] = (out[k] ?? 0) + (p[k] ?? 0)
  return out
}

export interface NotTaken { id: string; kind: NotTakenKind; key: ReasonKey; symbol: string; strategyId: string; reason: string; when: string; refPrice: number | null; ts: number }
/** One newest-first list of everything the portfolio did not take: skipped, vetoed and cancelled orders. */
export function notTakenRows(pf: any): NotTaken[] {
  const mk = (kind: NotTakenKind) => (o: any): NotTaken => ({
    id: String(o._id ?? `${kind}-${o.symbol}-${o.signalDate}-${o.strategyId}`), kind, key: reasonKey(o.statusReason), symbol: o.symbol, strategyId: o.strategyId,
    reason: o.statusReason || '', when: String(o.signalDate ?? '').slice(0, 10), refPrice: typeof o.refPrice === 'number' ? o.refPrice : null, ts: o.updatedAt ? Date.parse(o.updatedAt) || 0 : 0,
  })
  const all = [...(pf?.skipped || []).map(mk('skip')), ...(pf?.vetoed || []).map(mk('veto')), ...(pf?.cancelled || []).map(mk('cancel'))]
  return all.sort((a, b) => b.ts - a.ts || (a.symbol < b.symbol ? -1 : 1))
}

export interface Gauge { e: number; n: number; hasTarget: boolean; hasStop: boolean }
/**
 * Position of entry and now on a stop -> target bar, in percent. With no fixed target the bar runs to entry + 2 x the risk distance
 * (a display scale only, labelled "no fixed target"). Marker positions are clamped to 1..99.
 */
export function gauge(entry: number, now: number, stop: number | null | undefined, target: number | null | undefined): Gauge {
  const hasStop = typeof stop === 'number' && isFinite(stop) && stop > 0 && stop < entry
  const hasTarget = typeof target === 'number' && isFinite(target) && target > entry
  const lo = hasStop ? (stop as number) : entry * 0.92
  const hi = hasTarget ? (target as number) : entry + 2 * (entry - lo)
  const span = hi - lo || 1
  const c = (v: number) => Math.max(1, Math.min(99, ((v - lo) / span) * 100))
  return { e: c(entry), n: c(now), hasTarget, hasStop }
}

/** Diverging P&L bar half-width in percent of the bar (0..50): scaled to the biggest closed result, with a floor so tiny results stay small. */
export function pnlHalf(pnl: number, rows: { pnl?: number | null }[], floor: number): number {
  const max = Math.max(floor, ...rows.map((r) => Math.abs(r.pnl ?? 0)))
  return max > 0 ? Math.min(50, (Math.abs(pnl) / max) * 50) : 0
}

export const EXIT_LABEL: Record<string, string> = { stop: 'Stop', target: 'Target hit', time: 'Time stop', trail: 'Trailing stop', signal: 'Exit signal' }
export const exitLabel = (r: unknown) => EXIT_LABEL[String(r ?? '')] ?? (r ? String(r) : 'Closed')

/** Whole calendar days between two 'YYYY-MM-DD...' strings (null if either is missing). */
export function daysBetween(a?: string | null, b?: string | null): number | null {
  if (!a || !b) return null
  const x = Date.parse(String(a).slice(0, 10)), y = Date.parse(String(b).slice(0, 10))
  return isFinite(x) && isFinite(y) ? Math.round((y - x) / 86400000) : null
}

/** Sleeve chips: every sleeve the app has (so new ones show with 0) plus any strategy with an open trade that is no longer a sleeve (retired). */
export function sleeveChips(pf: any, open: any[]): { id: string; short: string; n: number; retired: boolean }[] {
  const out: { id: string; short: string; n: number; retired: boolean }[] = []
  const seen = new Set<string>()
  for (const s of pf?.sleeves || []) { seen.add(s.id); out.push({ id: s.id, short: s.short || s.name || s.id, n: open.filter((o) => (o.strategyId ?? o.sleeve) === s.id).length, retired: false }) }
  for (const o of open) { const id = o.strategyId ?? o.sleeve; if (id && !seen.has(id)) { seen.add(id); out.push({ id, short: o.sleeveName || id, n: open.filter((x) => (x.strategyId ?? x.sleeve) === id).length, retired: true }) } }
  return out.sort((a, b) => b.n - a.n)
}

/** Sleeves added recently get a small NEW tag (until the date shown). */
export const NEW_SLEEVES: Record<string, string> = { wolfe_wave: '2026-12-23', session_model: '2026-12-23', alab_channel: '2027-01-07' }
export const isNewSleeve = (id: string, todayYmd: string) => !!NEW_SLEEVES[id] && todayYmd <= NEW_SLEEVES[id]

/**
 * One light line for the strategy_weighting overview (GET /api/lquid/weights; docs/strategy-weighting.md): the size
 * multipliers and the entry-selection tilt right now. Text plus a hover title with the inputs per strategy.
 */
export function weightLine(ov: any, nameOf: (id: string) => string = (x) => x): { text: string; title: string } | null {
  if (!ov) return null
  const min = ov.config?.strategy?.minTrades ?? 20
  const rows: any[] = ov.strategies || []
  const cells: any[] = ov.selection?.cells || []
  const selTitle = cells.length
    ? '\nentry selection (bar shift; + = stronger setup needed, - = easier and ranked higher):\n' + cells.map((c) => `${nameOf(c.family)} · ${c.key}${c.level === 'stock' ? ' (stock)' : ''}: ${c.shift > 0 ? '+' : ''}${Number(c.shift).toFixed(2)} (${c.n} closed, avg ${Number(c.meanR).toFixed(2)}R)`).join('\n')
    : '\nentry selection: neutral (a strategy needs ' + min + '+ closed trades, a sector cell ' + (ov.selection?.config?.sector?.minTrades ?? 10) + '+, a stock ' + (ov.selection?.config?.stock?.minTrades ?? 25) + '+)'
  const title = (rows.length
    ? rows.map((s) => `${nameOf(s.family)}: ${s.n} closed, avg ${Number(s.meanR).toFixed(2)}R, win ${Math.round((s.winRate || 0) * 100)}% → x${Number(s.effective ?? s.weight).toFixed(2)}`).join('\n') + (ov.computedAt ? `\nupdated ${String(ov.computedAt).slice(0, 10)}` : '')
    : 'no closed paper trades yet') + selTitle
  if (!ov.on) return { text: 'Strategy weights: off (every strategy x1.00, entry selection neutral)', title }
  const moved = rows.filter((s) => Math.abs((s.effective ?? s.weight) - 1) >= 0.005)
  const tilts = (ov.sectors || []).length
  const stricter = cells.filter((c) => c.shift > 0).length
  const easier = cells.filter((c) => c.shift < 0).length
  const selOn = ov.selection ? ov.selection.on !== false : true
  const selText = !selOn ? 'entry selection off' : stricter || easier ? `entry selection: ${stricter} stricter · ${easier} easier` : 'entry selection neutral'
  if (!moved.length && !tilts) return { text: `Strategy weights: all x1.00 · ${ov.trades ?? 0} closed trades so far; a strategy needs ${min}+ to move · ${selText}`, title }
  const parts = moved.map((s) => `${nameOf(s.family)} x${Number(s.effective ?? s.weight).toFixed(2)}`)
  if (tilts) parts.push(`${tilts} sector tilt${tilts === 1 ? '' : 's'}`)
  return { text: `Strategy weights: ${parts.join(' · ')} · others x1.00 · ${selText}`, title }
}

/**
 * One muted line on the Trades page: the strategies on the bench (paper traded in the background, not on the floor) and their
 * forward stats. Title = the details. Null when there is no bench or the data has not loaded. Display only.
 */
export function benchLine(ov: any, codeOf: (id: string) => string = (x) => x): { text: string; title: string } | null {
  const rows: any[] = ov?.bench || []
  if (!rows.length) return null
  const need = ov?.config?.promote?.minTrades ?? 30
  const one = (r: any) => `${codeOf(r.family)} ${r.closed} closed${r.closed ? ` · avg ${Number(r.avgR) >= 0 ? '+' : ''}${Number(r.avgR).toFixed(2)}R · win ${Math.round((r.winRate || 0) * 100)}%` : ''}${r.open ? ` · ${r.open} open` : ''}`
  const title = rows.map((r) => `${r.name || r.family} (${codeOf(r.family)}): ${r.closed} closed, ${r.open} open, ${r.pending} waiting to fill; average ${Number(r.avgR).toFixed(2)}R, shrunk ${Number(r.shrunkR).toFixed(2)}R since ${r.since}`).join('\n')
    + `\nBench strategies run on paper in their own ledger (no shared caps), counted in the stats, hidden from the floor. A desk needs ${need}+ closed trades and a clearly positive shrunk average; the Friday review decides.`
  return { text: `Bench (paper, off the floor): ${rows.map(one).join(' · ')} · a desk needs ${need}+ trades`, title }
}
