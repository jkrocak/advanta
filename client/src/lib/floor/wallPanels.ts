/**
 * Market wall helpers (display only; nothing here feeds a strategy, an order or an account):
 * weekly bars from daily bars, a volume-by-price profile for the main chart, and the portfolio's period changes
 * (Day, Week, Month, Year, Total) from the stored equity curve.
 */
export interface Bar { d: string; o: number; h: number; l: number; c: number; v: number }

/** Monday (UTC) of the week a YYYY-MM-DD date falls in. */
const weekOf = (d: string) => { const t = new Date(d.slice(0, 10) + 'T12:00:00Z'); const w = (t.getUTCDay() + 6) % 7; return new Date(+t - w * 864e5).toISOString().slice(0, 10) }

/** Daily bars → weekly bars (open of the first day, close of the last, high/low/volume over the week); oldest first. */
export function weekly(bars: Bar[]): Bar[] {
  const out: Bar[] = []
  let key = ''
  for (const b of bars) {
    if (!b || !isFinite(b.o) || !isFinite(b.c)) continue
    const k = weekOf(b.d)
    const last = out[out.length - 1]
    if (k !== key || !last) { out.push({ d: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }); key = k; continue }
    last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v || 0
  }
  return out
}

/** Daily bars → monthly bars (calendar months), oldest first. */
export function monthly(bars: Bar[]): Bar[] {
  const out: Bar[] = []
  for (const b of bars) {
    if (!b || !isFinite(b.o) || !isFinite(b.c)) continue
    const k = b.d.slice(0, 7) + '-01', last = out[out.length - 1]
    if (!last || last.d !== k) { out.push({ d: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }); continue }
    last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v || 0
  }
  return out
}

export interface ProfileRow { lo: number; hi: number; up: number; down: number }
/**
 * Volume by price over the given bars: `rows` equal price buckets from lo to hi; each bar's volume is spread evenly over
 * the buckets its high-low range covers, counted as up (close ≥ open) or down. `poc` = the bucket with the most volume.
 */
export function volumeProfile(bars: Bar[], rows = 24, lo?: number, hi?: number): { rows: ProfileRow[]; max: number; poc: number } {
  const k = bars.filter((b) => b && isFinite(b.h) && isFinite(b.l) && (b.v || 0) > 0)
  if (!k.length || rows < 1) return { rows: [], max: 0, poc: -1 }
  const L = lo ?? Math.min(...k.map((b) => b.l)), H = hi ?? Math.max(...k.map((b) => b.h)), step = (H - L) / rows || 1
  const out: ProfileRow[] = Array.from({ length: rows }, (_, i) => ({ lo: L + i * step, hi: L + (i + 1) * step, up: 0, down: 0 }))
  for (const b of k) {
    const i0 = Math.max(0, Math.min(rows - 1, Math.floor((b.l - L) / step))), i1 = Math.max(0, Math.min(rows - 1, Math.floor((b.h - L) / step)))
    const share = b.v / (i1 - i0 + 1)
    for (let i = i0; i <= i1; i++) { if (b.c >= b.o) out[i].up += share; else out[i].down += share }
  }
  let max = 0, poc = -1
  out.forEach((r, i) => { const t = r.up + r.down; if (t > max) { max = t; poc = i } })
  return { rows: out, max, poc }
}

export type PfKey = 'D' | 'W' | 'M' | 'Y' | 'All'
export interface PfPeriod { k: PfKey; label: string; change: number | null; pct: number | null; curve: number[]; since: string | null }
const LONG: Record<PfKey, string> = { D: 'Today', W: 'This week', M: 'This month', Y: 'This year', All: 'Since start' }
const SPAN: Record<PfKey, number> = { D: 1, W: 7, M: 30, Y: 365, All: Infinity }

/**
 * The portfolio's change over each period from the stored equity curve ({d, equity}, oldest first) and the live equity.
 * Day uses the portfolio's own day change. A period longer than the history is labelled "since start (date)".
 */
export function pfPeriods(curve: { d: string; equity: number }[] | null | undefined, equity: number | null, today: { change: number | null; pct: number | null }, startedOn: string | null, returnPct: number | null = null, now = Date.now()): PfPeriod[] {
  const c = (curve ?? []).filter((x) => x && typeof x.d === 'string' && isFinite(x.equity))
  const first = startedOn ?? c[0]?.d ?? null
  const short = (d: string) => { const t = new Date(d.slice(0, 10) + 'T12:00:00Z'); return isNaN(+t) ? d : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) }
  return (['D', 'W', 'M', 'Y', 'All'] as PfKey[]).map((k) => {
    if (k === 'D') return { k, label: LONG.D, change: today.change, pct: today.pct, curve: [], since: null } // no intraday curve is stored: no line
    const from = k === 'All' ? '' : new Date(now - SPAN[k] * 864e5).toISOString().slice(0, 10)
    // the base: the last stored point on or before the period's start; none that old → the first point (since start)
    let base = -1
    for (let i = 0; i < c.length; i++) if (from && c[i].d.slice(0, 10) <= from) base = i
    const sinceStart = base < 0
    const b = sinceStart ? 0 : base
    const pts = c.slice(b).map((x) => x.equity)
    const end = equity ?? pts[pts.length - 1] ?? null
    if (end != null && pts.length && pts[pts.length - 1] !== end) pts.push(end)
    const start = c[b]?.equity ?? null
    let change = start != null && end != null ? end - start : null, pct = change != null && start ? change / start : null
    // Total: the portfolio's own return since start (against its starting capital), the same figure the page shows elsewhere
    if (k === 'All' && returnPct != null && end != null) { pct = returnPct; change = end - end / (1 + returnPct) }
    return { k, label: sinceStart && k !== 'All' ? `${LONG[k]} · since start` : LONG[k], change, pct, curve: pts, since: sinceStart && first ? short(first) : null }
  })
}

export interface PfCandle { o: number; h: number; l: number; c: number }
/**
 * Portfolio candles from the stored daily equity points (display only). Only one value a day is stored, so a day's
 * candle opens at the previous value and closes at its own (no wick). Past `max` days, consecutive days are grouped
 * (a week or more per candle) and the wicks are the highest and lowest daily values inside the group.
 */
export function pfCandles(pts: number[], max = 26): PfCandle[] {
  const v = pts.filter((x) => Number.isFinite(x))
  const n = v.length - 1
  if (n < 1) return []
  const g = Math.max(1, Math.ceil(n / max)), out: PfCandle[] = []
  for (let s = 0; s < n; s += g) {
    const seg = v.slice(s, Math.min(n, s + g) + 1) // the open (previous value) and the group's own values
    out.push({ o: seg[0], c: seg[seg.length - 1], h: Math.max(...seg), l: Math.min(...seg) })
  }
  return out
}
