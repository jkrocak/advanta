/**
 * Live Floor data model: pure functions over the existing read-only endpoints
 * (/lquid/provisional and /lquid/portfolio). No trading logic lives here.
 * All instants are UTC on the wire and shown in the viewer's own time zone.
 */
export type WaitKind = 'likely' | 'confirmed' | 'order'
export interface WaitItem { key: string; symbol: string; strategyId: string; short: string; kind: WaitKind; firstSeen: number; tf: string; met: number; of: number; stillMet: boolean; spark: number[]; firstPrice: number | null; price: number | null }
/** pending: a daily order placed at the close that fills at the next open (no position yet, so no P&L). */
export interface TradeItem { key: string; symbol: string; strategyId: string; short: string; pnlPct: number; entry: number; price: number; stop: number | null; target: number | null; pending?: boolean; label?: string; markAtTs?: string; control?: boolean; /** $ P&L of the position (unrealized; from the API, else (price - entry) x shares); null when unknown or pending */ pnl?: number | null; /** entry x shares (the money in the position), for the combined % of a stock held under several strategies; null when unknown */ cost?: number | null; /** entry time (ms) from the position's entryDate, for the In-trades age/date sort; the earliest when a stock is held under several strategies */ entryAt?: number }
/** Label of a daily order waiting for its open fill (the morning open-fill job records it shortly after 09:30 ET). */
export const PENDING_LABEL = 'Pending - fills at the open'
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

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * In Trades "updated …" stamp. Always an ET clock with an ET suffix, so a stale mark cannot look current
 * in the viewer's local zone. Includes the date when the mark is not from today (ET).
 */
export function updatedLabel(markAtTs: string | number | Date, now = Date.now()): string {
  const t = typeof markAtTs === 'number' ? markAtTs : new Date(markAtTs).getTime()
  if (!Number.isFinite(t)) return ''
  const p = etParts(t)
  const n = etParts(now)
  const hm = `${p.hour % 12 || 12}:${String(p.minute).padStart(2, '0')} ET`
  if (p.date === n.date) return `updated ${hm}`
  const mon = MONTH[+p.date.slice(5, 7) - 1]
  const day = +p.date.slice(8, 10)
  const year = p.date.slice(0, 4) !== n.date.slice(0, 4) ? `, ${p.date.slice(0, 4)}` : ''
  return `updated ${mon} ${day}${year}, ${hm}`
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
    out.set(key, { key, symbol: o.symbol, strategyId: o.strategyId, short: short(o.strategyId), kind: 'order', firstSeen: toInstant(o.signalDate), tf: rungOf(pf, o.strategyId), met: 1, of: 1, stillMet: true, spark: [], firstPrice: o.refPrice ?? null, price: o.refPrice ?? null })
  }
  // Board rows stay until the morning clear, including confirmed ones the nightly vetoed, skipped, cancelled or already filled.
  // Potential Buys is the live list: pending orders (added above) plus still-open likely setups, and confirmed only while the
  // order is still pending. Vetoed names are hidden (the original cards never marked them as vetoed; they just kept them).
  const settledAway = (s: unknown) => s === 'vetoed' || s === 'skipped' || s === 'cancelled' || s === 'filled'
  for (const r of prov?.board || []) {
    const live = r.status === 'likely' || (r.status === 'confirmed' && !settledAway(r.orderStatus))
    if (!live) continue
    const key = `${r.strategyId}|${r.symbol}`
    if (out.has(key)) continue
    out.set(key, { key, symbol: r.symbol, strategyId: r.strategyId, short: short(r.strategyId), kind: r.status, firstSeen: ms(r.firstSeen ?? r.createdAt), tf: r.tf ?? 'daily', met: r.met ?? 0, of: r.of ?? 0, stillMet: r.stillMet !== false, spark: Array.isArray(r.spark) ? r.spark : [], firstPrice: r.firstPrice ?? null, price: r.price ?? null })
  }
  const rank = { order: 0, confirmed: 1, likely: 2 }
  // importance: real orders, then confirmed, then closest to tripping (all conditions met right now first)
  return [...out.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || closeness(b) - closeness(a) || (b.firstSeen || 0) - (a.firstSeen || 0) || a.symbol.localeCompare(b.symbol))
}

export const closeness = (w: WaitItem) => (w.of ? w.met / w.of : 0) * (w.stillMet ? 1 : 0.8)
const rungOf = (pf: any, id: string) => (pf?.sleeves || []).find((s: any) => s.id === id)?.rung ?? 'daily'

/** One strategy behind a merged card. */
export interface Strat { id: string; short: string; kind: string; met: number; of: number; tf: string }
export type Card<T> = T & { keys: string[]; strats: Strat[] }
/**
 * One card per stock: items arrive sorted by importance, so the first one per symbol leads (closest strategy first)
 * and the rest of that stock's strategies follow as extra dots. `keys` keeps every per-strategy key, so splashes,
 * arrivals and slides that speak in strategy|symbol keys still find the card.
 */
export function bySymbol<T extends { key: string; symbol: string; strategyId: string; short: string }>(items: T[], strat: (x: T) => Strat): Card<T>[] {
  const out = new Map<string, Card<T>>()
  for (const x of items) {
    const c = out.get(x.symbol)
    if (c) { c.keys.push(x.key); if (!c.strats.some((s) => s.id === x.strategyId)) c.strats.push(strat(x)); continue }
    out.set(x.symbol, { ...x, key: `sym|${x.symbol}`, keys: [x.key], strats: [strat(x)] })
  }
  return [...out.values()]
}

/**
 * In-trades cards, one per stock (bySymbol), with the $ and % of a stock held under several strategies summed across
 * them (not the lead strategy's alone): $ = the sum of every strategy's $ P&L (unknown when any is unknown), % = that
 * sum over the money in the positions (entry x shares), else the plain average of the %. Real and shadow (control)
 * rows are not mixed: a card totals the rows of its own kind. Pending orders carry no P&L.
 */
export function tradeCards<T extends TradeItem>(items: T[], strat: (x: T) => Strat): Card<T>[] {
  return bySymbol(items, strat).map((c) => {
    if (c.pending) return c
    const same = items.filter((x) => x.symbol === c.symbol && !x.pending && !!x.control === !!c.control)
    if (same.length < 2) return c
    const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
    const pnl = same.every((x) => fin(x.pnl)) ? same.reduce((a, x) => a + (x.pnl as number), 0) : null
    const cost = same.every((x) => fin(x.cost) && (x.cost as number) > 0) ? same.reduce((a, x) => a + (x.cost as number), 0) : null
    const pnlPct = pnl != null && cost ? pnl / cost : same.reduce((a, x) => a + x.pnlPct, 0) / same.length
    const ats = same.map((x) => x.entryAt).filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    return { ...c, pnl, pnlPct, ...(ats.length ? { entryAt: Math.min(...ats) } : {}) }
  })
}

/**
 * Open positions (largest move first), then the daily orders that fill at the next open, flagged pending (muted, no
 * P&L: the price shown is the signal close). The random controls (pf.controlOpen) are each range strategy's logged
 * "counterpart" metric, never trades: they are not listed here (Jeremy, Dec 4). Intraday (1h / 4h) orders are not included; they fill on the next bar.
 */
export function deriveTrades(pf: any): TradeItem[] {
  const short = shortMap(pf)
  const row = (p: any, control: boolean): TradeItem => {
    const entryAt = toInstant(p.entryDate)
    return {
      key: `${p.strategyId}|${p.symbol}`, symbol: p.symbol, strategyId: p.strategyId, short: control ? p.sleeveName ?? short(p.strategyId) : short(p.strategyId),
      pnlPct: p.unrealizedPct ?? 0, pnl: typeof p.unrealized === 'number' ? p.unrealized : p.shares && p.price != null && p.entry != null ? (p.price - p.entry) * p.shares : null, cost: p.shares && p.entry ? p.shares * p.entry : null, entry: p.entry, price: p.price, stop: p.stop ?? null, target: p.target ?? null,
      ...(p.markAtTs ? { markAtTs: String(p.markAtTs) } : {}), ...(Number.isFinite(entryAt) ? { entryAt } : {}), ...(control ? { control: true } : {}),
    }
  }
  const byMove = (a: TradeItem, b: TradeItem) => Math.abs(b.pnlPct) - Math.abs(a.pnlPct)
  const open: TradeItem[] = [
    ...(pf?.open || []).map((p: any) => row(p, false)).sort(byMove),
  ]
  const have = new Set(open.map((t) => t.key))
  const pending: TradeItem[] = (pf?.pending || [])
    .filter((o: any) => (o.side ?? 'buy') === 'buy' && (o.status ?? 'pending') === 'pending' && rungOf(pf, o.strategyId) === 'daily' && !have.has(`${o.strategyId}|${o.symbol}`))
    .map((o: any) => ({ key: `${o.strategyId}|${o.symbol}`, symbol: o.symbol, strategyId: o.strategyId, short: short(o.strategyId), pnlPct: 0, entry: o.refPrice ?? 0, price: o.refPrice ?? 0, stop: null, target: null, pending: true, label: PENDING_LABEL }))
    .sort((a: TradeItem, b: TradeItem) => a.symbol.localeCompare(b.symbol))
  return [...open, ...pending]
}

/** Potential buys without the daily orders already listed under In trades as pending (one stock, one place). */
export function withoutPending<T extends { key: string; kind: string }>(waiting: T[], trades: TradeItem[]): T[] {
  const pend = new Set(trades.filter((t) => t.pending).map((t) => t.key))
  return waiting.filter((w) => !(w.kind === 'order' && pend.has(w.key)))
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

/**
 * The Live status pill's closed-market line, by ET wall time: weekend says when the next session is, a weekday
 * before the open says when it opens, otherwise tonight's nightly run settles the list. Display only (US market
 * holidays are not known here and read as a normal closed weekday).
 */
export function closedLine(now = Date.now()): string {
  const p = etParts(now)
  if (!WEEKDAY(p.weekday)) return 'Weekend, market closed. Next session Monday 9:30 AM ET.'
  if (p.hour * 60 + p.minute < 9 * 60 + 30) return 'Market closed. Opens at 9:30 AM ET.'
  return 'Market closed. Tonight’s run settles the list.'
}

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

/* ---------- news droplets (record-only sentiment_dir scores + price move; nothing here trades) ---------- */
export interface Headline { symbol: string; headline: string; source: string; publishedAt: string; score: number; label: 'bullish' | 'bearish' | 'neutral'; broad?: boolean }
export interface NewsDrop { symbol: string; dir: 'bull' | 'bear'; importance: number; heat: 0 | 1 | 2 | 3; items: Headline[]; scored: number; move: number | null }

/**
 * One droplet per stock, only when at least one headline in the window was scored bullish or bearish.
 * Direction = sign of the summed scores of the scored headlines. Importance mixes the mean |score|, how many
 * scored headlines arrived (a burst) and today's price move. Heat 0–3 drives the tremble.
 */
export function newsDrops(rows: Headline[], moves: Record<string, number | null>, now: number, windowH = 48): Record<string, NewsDrop> {
  const out: Record<string, NewsDrop> = {}
  const by = new Map<string, Headline[]>()
  for (const r of rows) if (r.headline) (by.get(r.symbol) ?? by.set(r.symbol, []).get(r.symbol)!).push(r)
  for (const [sym, all] of by) {
    const recent = all.filter((r) => now - Date.parse(r.publishedAt) <= windowH * 3600e3)
    const scored = recent.filter((r) => r.label === 'bullish' || r.label === 'bearish')
    if (!scored.length) continue
    const sum = scored.reduce((a, r) => a + r.score, 0)
    if (sum === 0) continue
    const meanAbs = scored.reduce((a, r) => a + Math.abs(r.score), 0) / scored.length
    const move = moves[sym] ?? null
    const burst = Math.min(1, (scored.length - 1) / 4)
    const moveBoost = move == null ? 0 : Math.min(1, Math.abs(move) / 0.06)
    const importance = Math.min(1, 0.5 * meanAbs + 0.25 * burst + 0.25 * moveBoost)
    const heat = (importance >= 0.75 ? 3 : importance >= 0.55 ? 2 : importance >= 0.35 ? 1 : 0) as NewsDrop['heat']
    out[sym] = { symbol: sym, dir: sum > 0 ? 'bull' : 'bear', importance, heat, items: [...all].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 8), scored: scored.length, move }
  }
  return out
}

/** Today's move from a spark series (last vs the one before). */
export const moveOf = (spark: number[] | undefined) => (spark && spark.length > 1 && spark[spark.length - 2] ? spark[spark.length - 1] / spark[spark.length - 2] - 1 : null)

/**
 * Potential-buys order (round 7, Jeremy): two groups, alphabetical by ticker inside each. Group one = stocks that carry
 * the check mark (a confirmed signal or a real order for the next open), group two = the rest (still likely).
 * A merged card takes the kind of its strongest strategy (bySymbol puts that one first).
 */
export function sortWaitCards<T extends { kind: string; symbol: string }>(cards: T[]): T[] {
  const g = (c: T) => (c.kind === 'likely' ? 1 : 0)
  return [...cards].sort((a, b) => g(a) - g(b) || a.symbol.localeCompare(b.symbol, 'en'))
}

/**
 * In-trades order (round 7, Jeremy): real open trades by $ P&L, best first (unknown $ last, then by %); then the daily
 * orders waiting for the open (alphabetical); then the shadow benchmark rows (random controls, muted) by $ P&L.
 */
export function sortTradeCards<T extends { symbol: string; pnlPct: number; pnl?: number | null; pending?: boolean; control?: boolean }>(cards: T[]): T[] {
  const g = (c: T) => (c.pending ? 1 : c.control ? 2 : 0)
  const v = (c: T) => (typeof c.pnl === 'number' && Number.isFinite(c.pnl) ? c.pnl : null)
  return [...cards].sort((a, b) => {
    if (g(a) !== g(b)) return g(a) - g(b)
    if (g(a) === 1) return a.symbol.localeCompare(b.symbol, 'en')
    const x = v(a), y = v(b)
    if (x != null && y != null && x !== y) return y - x
    if ((x == null) !== (y == null)) return x == null ? 1 : -1
    return b.pnlPct - a.pnlPct || a.symbol.localeCompare(b.symbol, 'en')
  })
}


/** In-trades panel view (display only): sort and filter never change the full list the desks/bubbles use. */
export type TradeSortKey = 'pnl' | 'pnlPct' | 'symbol' | 'strategy' | 'age'
export type TradeSortDir = 'asc' | 'desc'
/** Side/status: winners and losers are held positions by signed P&L; open = held positions only; pending = daily orders waiting for the next open. */
export type TradeSideFilter = 'all' | 'winners' | 'losers' | 'open' | 'pending'
export interface TradeViewPrefs { sort: TradeSortKey; dir: TradeSortDir; strategy: string; side: TradeSideFilter }
export const TRADE_VIEW_DEFAULTS: TradeViewPrefs = { sort: 'pnl', dir: 'desc', strategy: '', side: 'all' }
export const TRADE_SORT_KEYS: TradeSortKey[] = ['pnl', 'pnlPct', 'symbol', 'strategy', 'age']
export const TRADE_SIDE_FILTERS: TradeSideFilter[] = ['all', 'winners', 'losers', 'open', 'pending']

export function parseTradeView(raw: unknown): TradeViewPrefs {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const sort = TRADE_SORT_KEYS.includes(o.sort as TradeSortKey) ? (o.sort as TradeSortKey) : TRADE_VIEW_DEFAULTS.sort
  const dir = o.dir === 'asc' || o.dir === 'desc' ? o.dir : TRADE_VIEW_DEFAULTS.dir
  const strategy = typeof o.strategy === 'string' ? o.strategy : ''
  const side = TRADE_SIDE_FILTERS.includes(o.side as TradeSideFilter) ? (o.side as TradeSideFilter) : TRADE_VIEW_DEFAULTS.side
  return { sort, dir, strategy, side }
}

/** $ P&L when known, else the %. Used to tell winners from losers. */
export function tradeSignedPnl<T extends { pnl?: number | null; pnlPct: number }>(t: T): number | null {
  return typeof t.pnl === 'number' && Number.isFinite(t.pnl) ? t.pnl : Number.isFinite(t.pnlPct) ? t.pnlPct : null
}

export function tradeFilterOn(prefs: Pick<TradeViewPrefs, 'strategy' | 'side'>): boolean {
  return !!prefs.strategy || prefs.side !== 'all'
}

type ViewCard = { symbol: string; pending?: boolean; strategyId?: string; short?: string; pnlPct: number; pnl?: number | null; entryAt?: number; strats?: { id: string; short: string }[] }

export function filterTradeCards<T extends ViewCard>(cards: T[], prefs: Pick<TradeViewPrefs, 'strategy' | 'side'>): T[] {
  return cards.filter((c) => {
    if (prefs.strategy) {
      const ids = c.strats?.length ? c.strats.map((s) => s.id) : [c.strategyId]
      if (!ids.includes(prefs.strategy)) return false
    }
    if (prefs.side === 'all') return true
    if (prefs.side === 'pending') return !!c.pending
    if (c.pending) return false // winners, losers and open are held positions only
    if (prefs.side === 'open') return true
    const v = tradeSignedPnl(c)
    if (v == null) return false
    return prefs.side === 'winners' ? v > 0 : v < 0
  })
}

export function sortTradeCardsBy<T extends ViewCard>(cards: T[], sort: TradeSortKey, dir: TradeSortDir): T[] {
  const sign = dir === 'asc' ? 1 : -1
  const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  const strat = (c: T) => c.strats?.[0]?.short || c.short || c.strategyId || ''
  const cmpNum = (x: number | null, y: number | null, fallback: number) => {
    if (x != null && y != null && x !== y) return (x - y) * sign
    if ((x == null) !== (y == null)) return x == null ? 1 : -1 // unknowns last, either direction
    return fallback
  }
  return [...cards].sort((a, b) => {
    const bySym = a.symbol.localeCompare(b.symbol, 'en')
    if (sort === 'symbol') return bySym * sign
    if (sort === 'strategy') return strat(a).localeCompare(strat(b), 'en') * sign || bySym
    if (sort === 'age') return cmpNum(fin(a.entryAt) ? a.entryAt! : null, fin(b.entryAt) ? b.entryAt! : null, bySym)
    if (sort === 'pnlPct') return cmpNum(fin(a.pnlPct) ? a.pnlPct : null, fin(b.pnlPct) ? b.pnlPct : null, bySym)
    // P&L $: known $ first (best/worst by direction), unknown $ last then by %
    const x = fin(a.pnl) ? a.pnl! : null
    const y = fin(b.pnl) ? b.pnl! : null
    return cmpNum(x, y, (a.pnlPct - b.pnlPct) * sign || bySym)
  })
}

export function arrangeTradeCards<T extends ViewCard>(cards: T[], prefs: TradeViewPrefs): T[] {
  return sortTradeCardsBy(filterTradeCards(cards, prefs), prefs.sort, prefs.dir)
}

/** Pinned first (hot news / about to trip), then pages of `cap`. Pinned stay on every page (they are page one's head). */
export function pageOf<T>(items: T[], cap: number, page: number, pinned: (x: T) => boolean): { shown: T[]; pages: number; page: number } {
  if (items.length <= cap) return { shown: items, pages: 1, page: 0 }
  // hot items lead page one only; then a plain slice, so no two pages ever share an item
  const order = [...items.filter(pinned), ...items.filter((x) => !pinned(x))]
  const pages = Math.ceil(order.length / cap)
  const p = ((page % pages) + pages) % pages
  return { shown: order.slice(p * cap, p * cap + cap), pages, page: p }
}

/* ---------- event pop-ups (real fills only) ---------- */
export interface Alert {
  id: string; kind: 'buy' | 'win' | 'loss'; symbol: string; strategyId: string; short: string; at: number
  price: number | null; shares: number | null; stop: number | null; entry: number | null
  pnl?: number | null; pnlPct?: number | null; heldMs?: number | null; test?: boolean
}
/** Compare the previous open positions with the current ones: new key = bought, gone key = closed (exit fill from activity). */
export function tradeAlerts(prev: any[] | null, now: any[], activity: any[], short: (id: string) => string, at = Date.now()): Alert[] {
  if (!prev) return [] // first load is the baseline, never a pop-up
  const k = (p: any) => `${p.strategyId}|${p.symbol}`
  const was = new Map(prev.map((p) => [k(p), p])), is = new Map(now.map((p) => [k(p), p]))
  const out: Alert[] = []
  for (const [key, p] of is) if (!was.has(key))
    out.push({ id: `buy|${key}|${p.entryDate ?? ''}`, kind: 'buy', symbol: p.symbol, strategyId: p.strategyId, short: short(p.strategyId), at, price: p.entry ?? null, shares: p.shares ?? null, stop: p.stop ?? null, entry: p.entry ?? null })
  for (const [key, p] of was) if (!is.has(key)) {
    const fill = (activity || []).find((a: any) => a.kind === 'exit' && a.symbol === p.symbol && (a.sleeve ?? p.strategyId) === p.strategyId)
    const px = fill?.price ?? p.price ?? null
    const pnl = px != null && p.entry ? (px - p.entry) * (p.shares ?? 0) : null
    const pnlPct = px != null && p.entry ? px / p.entry - 1 : null
    const t0 = p.entryDate ? toInstant(p.entryDate) : NaN
    out.push({ id: `close|${key}|${p.entryDate ?? ''}`, kind: (pnl ?? 0) >= 0 ? 'win' : 'loss', symbol: p.symbol, strategyId: p.strategyId, short: short(p.strategyId), at, price: px, shares: p.shares ?? null, stop: p.stop ?? null, entry: p.entry ?? null, pnl, pnlPct, heldMs: isFinite(t0) ? at - t0 : null })
  }
  return out
}
/** "3d 4h", "5h 10m", "12m" */
export function heldLabel(ms: number | null | undefined) {
  if (ms == null || !isFinite(ms) || ms < 0) return '—'
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24)
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`
}
