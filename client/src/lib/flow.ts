/**
 * Order Blocks / Flow view helpers (display only; docs/FLOW-VIEW.md). Read-only watch and learn: nothing here places an
 * order, emits a strategy signal or writes anything. The server computes every metric; this file formats and lays out.
 */
export type Dir = 'bull' | 'bear' | 'neutral' | null
export type Side = 'bull' | 'bear'
export type Mode = 'open' | 'prior'

export interface Check { key: 'vwap' | 'poc' | 'pressure'; dir: Dir; text: string; value: number | null }
export interface SideScore { side: Side; checks: number; checkPts: number; obPts: number; obExists: number; proximity: number; distancePct: number | null; zoneId: string | null; total: number }
export interface Row {
  symbol: string; kind: 'sector' | 'index' | 'stock'; etf: string | null; sector: string | null; status: 'ok' | 'halted' | 'nodata'; statusText: string | null
  date: string; price: number | null; rthOpen: number | null; prevClose: number | null; prevCloseSource: string | null
  movePct: number | null; gapPct: number | null; sincePrevPct: number | null; lastBarAt: string | null
  vwap: number | null; poc: number | null; vah: number | null; val: number | null; buyShare: number | null; netDelta: number | null
  checks: Check[]; bull: SideScore; bear: SideScore; side: Side | null; ob: { held: number; broken: number }; spark: number[]
  zone: { id: string; side: Side; low: number; high: number; state: 'untested' | 'held' | 'broken'; confirmedAt: string; prior: boolean } | null
  mini: { bars: number[][]; vwap: (number | null)[]; va: [number, number] | null } | null
}
export interface Breadth { up: number; flat: number; down: number; noData: number; of: number }
export interface SectorRow { etf: string; label: string; status: string; statusText: string | null; movePct: number | null; gapPct: number | null; sincePrevPct: number | null; upOpen: number; upPrior: number; total: number; spark: number[]; stocks: string[] }
export interface Board {
  version: string; readOnly: true; date: string; asOf: string; cutMs: number
  universe: { asOf: string; size: number; note: string | null; symbols: string[] }
  breadth: { sinceOpen: Breadth; sincePrior: Breadth }; ob: { held: number; broken: number }
  sectors: SectorRow[]; indexes: Row[]; rows: Row[]; bullish: Row[]; bearish: Row[]
}
export interface Overview {
  enabled: boolean; readOnly: true; source?: string
  session?: { state: 'pre' | 'waiting' | 'live' | 'post' | 'closed'; banner: string | null; showDate: string; expectedAsOf: string }
  stale?: boolean; staleText?: string | null; refreshing?: boolean; progress?: { done: number; of: number } | null; lastError?: string | null
  board?: Board | null
}

export const READ_ONLY_PILL = 'Read-only · watch & learn (no orders, no signals)'
export const SCORE_TIP = 'Descriptive score · not a signal'
export const PRESSURE_NOTE = '(est. from 1m bars — not bid/ask tape)'

export const pct = (x: number | null | undefined, d = 2) => (x == null || !Number.isFinite(x) ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(d)}%`)
export const price = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? '—' : x >= 1000 ? x.toFixed(1) : x.toFixed(2))
export const tone = (x: number | null | undefined) => (x == null || Math.abs(x) <= 0.001 ? 'flat' : x > 0 ? 'up' : 'down')
export const moveOf = (r: { movePct: number | null; sincePrevPct: number | null }, m: Mode) => (m === 'open' ? r.movePct : r.sincePrevPct)

export function breadthText(b: Breadth) {
  return `${b.up} up · ${b.flat} flat · ${b.down} down (of ${b.of} tracked)${b.noData ? ` · ${b.noData} no data` : ''}`
}
/** stacked breadth bar widths in % of the tracked list (no-data last) */
export function breadthBar(b: Breadth) {
  const of = Math.max(1, b.of)
  return [
    { k: 'up', w: (b.up / of) * 100 }, { k: 'flat', w: (b.flat / of) * 100 }, { k: 'down', w: (b.down / of) * 100 }, { k: 'none', w: (b.noData / of) * 100 },
  ].filter((x) => x.w > 0)
}

/** the server's ranking rule (flow.snapshot.ts): score, then |RTH move|, then symbol; strictly dominant side only */
export function rankSide(rows: Row[], side: Side, n = 3): Row[] {
  return rows
    .filter((r) => r.kind === 'stock' && r.status === 'ok' && r.side === side)
    .sort((a, b) => b[side].total - a[side].total || Math.abs(b.movePct ?? 0) - Math.abs(a.movePct ?? 0) || (a.symbol < b.symbol ? -1 : 1))
    .slice(0, n)
}

export const checksBadge = (r: Row, side: Side) => `${r[side].checks}/3 checks`
export const scoreText = (r: Row, side: Side) => `${Math.round(r[side].total)}/100`

export const CHECK_LABEL: Record<Check['key'], string> = { vwap: 'Price vs VWAP', poc: 'Price vs POC', pressure: 'Volume pressure' }
export function chipClass(c: Check) {
  return c.dir === 'bull' ? 'fl-bull' : c.dir === 'bear' ? 'fl-bear' : c.dir === 'neutral' ? 'fl-neutral' : 'fl-none'
}

/** plain-English explanation of one check with its live value (the "Why it scored X" drawer) */
export function explain(c: Check, r: Pick<Row, 'price' | 'vwap' | 'poc' | 'vah' | 'val' | 'buyShare' | 'netDelta'>): string {
  if (c.dir == null) return 'No volume yet this session, so this check scores nothing.'
  if (c.key === 'vwap') return `Price ${price(r.price)} vs VWAP ${price(r.vwap)} (${pct(c.value)}). Above +0.05% leans bullish, below −0.05% bearish, between is neutral.`
  if (c.key === 'poc') return `Price ${price(r.price)} vs the busiest price today (POC) ${price(r.poc)}; value area ${price(r.val)}–${price(r.vah)} holds 70% of the volume. Above the POC row leans bullish, below bearish.`
  const nd = r.netDelta == null ? '—' : `${r.netDelta > 0 ? '+' : r.netDelta < 0 ? '−' : ''}${Math.abs(Math.round(r.netDelta)).toLocaleString('en-US')}`
  return `Est. buy share ${r.buyShare == null ? '—' : (r.buyShare * 100).toFixed(1) + '%'}, est. net delta ${nd} shares ${PRESSURE_NOTE}. 55% or more leans bullish, 45% or less bearish.`
}

/** the score breakdown lines, in the order the formula adds them */
export function breakdown(s: SideScore) {
  return [
    { label: `Checks lined up ${s.side === 'bull' ? 'bullish' : 'bearish'}: ${s.checks} of 3 × 25`, pts: s.checkPts },
    { label: s.obExists ? 'An untested or held order block on this side' : 'No untested or held order block on this side', pts: s.obExists },
    { label: s.distancePct == null ? 'Distance to it: none' : `Distance to it ${s.distancePct.toFixed(2)}% (10 points at 0%, none past 1.5%)`, pts: s.proximity },
  ]
}

// ---------- geometry ----------

/** a diverging bar: left/width in % of the track for value x over the symmetric range ±maxAbs */
export function diverging(x: number | null, maxAbs: number) {
  if (x == null || !Number.isFinite(x) || maxAbs <= 0) return { left: 50, width: 0 }
  const w = Math.min(50, (Math.abs(x) / maxAbs) * 50)
  return x >= 0 ? { left: 50, width: w } : { left: 50 - w, width: w }
}
export const sharedMax = (xs: (number | null)[], floor = 0.005) => Math.max(floor, ...xs.filter((x): x is number => x != null && Number.isFinite(x)).map(Math.abs))

/** sparkline polyline points for a % path on a shared axis (±maxAbs); one point per real 5m close, nothing invented */
export function sparkPoints(path: number[], maxAbs: number, w = 100, h = 24) {
  if (path.length < 2) return ''
  const y = (v: number) => h / 2 - (v / maxAbs) * (h / 2)
  return path.map((v, i) => `${((i / (path.length - 1)) * w).toFixed(2)},${Math.max(0, Math.min(h, y(v))).toFixed(2)}`).join(' ')
}

/** mini chart (SVG units) from real 5m bars only: candles, dashed VWAP, faint value area, the zone */
export function miniGeometry(mini: NonNullable<Row['mini']>, zone: Row['zone'], W = 120, H = 56, slots = 78) {
  const bars = mini.bars.filter((b) => b && b.every((v) => Number.isFinite(v)))
  const vals = [...bars.flatMap((b) => [b[1], b[2]]), ...(mini.va ?? []), ...(zone ? [zone.low, zone.high] : [])].filter((v) => Number.isFinite(v))
  if (!bars.length || !vals.length) return null
  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (hi === lo) { hi += 0.5; lo -= 0.5 }
  const pad = (hi - lo) * 0.06
  lo -= pad; hi += pad
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H
  const bw = W / Math.max(slots, bars.length)
  const candles = bars.map(([o, h, l, c], i) => ({ x: i * bw + bw / 2, w: Math.max(0.6, bw * 0.62), yH: y(h), yL: y(l), yT: y(Math.max(o, c)), yB: y(Math.min(o, c)), up: c >= o }))
  const vw = mini.vwap.slice(0, bars.length).map((v, i) => (v == null ? null : `${(i * bw + bw / 2).toFixed(2)},${y(v).toFixed(2)}`)).filter(Boolean).join(' ')
  return {
    candles, vwap: vw,
    va: mini.va ? { y: y(mini.va[1]), h: Math.max(0.5, y(mini.va[0]) - y(mini.va[1])) } : null,
    zone: zone ? { y: y(zone.high), h: Math.max(0.8, y(zone.low) - y(zone.high)), dashed: zone.state === 'held' } : null,
  }
}

/** ET wall-clock as a UTC timestamp in seconds (lightweight-charts shows UTC, so the axis reads New York time) */
export function etWallSec(ms: number): number {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) / 1000
}

/** polling: quick while a pass runs or nothing is loaded yet, otherwise once a minute (the server refreshes at most per 5m bar) */
export const pollMs = (o: Overview | null) => (!o || !o.enabled ? 60_000 : o.refreshing || !o.board ? 8_000 : 60_000)

export function loadingText(o: Overview | null) {
  const p = o?.progress
  return p ? `Loading the first snapshot · ${p.done} of ${p.of} symbols (about a minute)` : 'Loading the first snapshot…'
}
