/**
 * What a desk monitor shows (v5 floor visuals, ?room=v5): one stock at a time from the desk's list, most important
 * first (the list's existing order: confirmed before likely, then closeness), each for DESK_SHOW.dwellMs with a short
 * cross-fade into the next. One shared clock for the whole floor; each desk is offset by its own phase so the floor
 * never flips all at once. The desk's colour FOLLOWS THE STOCK SHOWN: green if that stock is up today, red if down,
 * flat if 0.00% once rounded. Only a desk with nothing to show (empty list, or no day value for the shown stock) falls
 * back to its strategy's open P&L (deskTone). Desk-level figures (open P&L, "x of y up") never change with the rotation.
 * Reduced motion: no rotation and no fades; the first (most important) stock stays on, and the colour matches it.
 * Pure: no DOM, no Three.js. Presentation only, read only.
 */
import { deskTone, type DeskTone } from './deskTone'

/** Dec 11: 20 s a stock and a clean switch (no cross-fade: each fade repainted and re-uploaded the monitor ~6 times); the data only changes every 5 minutes. */
export const DESK_SHOW = { dwellMs: 20_000, fadeMs: 0 } as const

export interface ShowStock { symbol: string; day: number | null }
export interface DeskShowOpts {
  reduced?: boolean
  /** this desk's offset on the shared clock (ms; see deskShowPhase) */
  phaseMs?: number
  dwellMs?: number
  fadeMs?: number
  /** the desk's open P&L: its colour only when there is no stock (or no day value) to show */
  fallbackPnl?: number | null
}
/**
 * index/stock = the stock on screen (the incoming one during a fade); prev/prevIndex = the outgoing one, only while the
 * fade runs (else null / -1); fade = the incoming stock's weight while fading (0..1, rising), 0 when settled.
 * tone = deskShowTone of `stock`: it switches to the incoming stock the moment its fade starts.
 */
export interface DeskShow { index: number; stock: ShowStock | null; prevIndex: number; prev: ShowStock | null; fade: number; tone: DeskTone }

const ok = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * The stocks a desk rotates through, most important first: its candidates in their existing (ranked) order, each once,
 * with today's change (fraction, 0.01 = 1%) from dayOf; null when unknown.
 */
export function deskShowStocks(candidates: readonly { symbol: string }[] | null | undefined, dayOf?: (symbol: string) => number | null | undefined): ShowStock[] {
  const seen = new Set<string>(), out: ShowStock[] = []
  for (const c of candidates ?? []) {
    if (!c?.symbol || seen.has(c.symbol)) continue
    seen.add(c.symbol)
    const d = dayOf?.(c.symbol)
    out.push({ symbol: c.symbol, day: ok(d) ? d : null })
  }
  return out
}

/**
 * The desk's colour: from the shown stock's day change (two decimals, as the floor shows them: 0.00% once rounded is
 * flat). No stock, or no day value: the strategy's open P&L (deskTone) instead, and only then.
 */
export function deskShowTone(day: number | null | undefined, fallbackPnl?: number | null): DeskTone {
  if (ok(day)) return Math.round(day * 10000) === 0 ? 'flat' : day > 0 ? 'up' : 'down'
  return deskTone(fallbackPnl)
}

/** Desk i of n's phase: the desks spread evenly over one dwell, so about one desk switches at a time. */
export const deskShowPhase = (i: number, n: number, dwellMs: number = DESK_SHOW.dwellMs) => (n > 0 ? ((((i % n) + n) % n) * dwellMs) / n : 0)

/** Which stock a desk shows at nowMs (the shared clock, e.g. Date.now()). */
export function deskShowAt(stocks: readonly ShowStock[], nowMs: number, opts: DeskShowOpts = {}): DeskShow {
  const n = stocks.length, dwell = Math.max(1, opts.dwellMs ?? DESK_SHOW.dwellMs), fadeMs = Math.max(0, Math.min(dwell, opts.fadeMs ?? DESK_SHOW.fadeMs))
  const settled = (index: number): DeskShow => {
    const stock = index >= 0 ? stocks[index] : null
    return { index, stock, prevIndex: -1, prev: null, fade: 0, tone: deskShowTone(stock?.day, opts.fallbackPnl) }
  }
  if (!n) return settled(-1)
  if (opts.reduced || n === 1 || !Number.isFinite(nowMs)) return settled(0)
  const t = nowMs + (opts.phaseMs ?? 0), k = Math.floor(t / dwell), into = t - k * dwell
  const index = ((k % n) + n) % n
  if (!(into < fadeMs)) return settled(index)
  const prevIndex = (index + n - 1) % n, s = settled(index)
  return { ...s, prevIndex, prev: stocks[prevIndex], fade: into / fadeMs }
}

/** The desk's "x of y up": its stocks up today (rounded above 0.00%) of all of them. Desk-level: not the rotation. */
export function deskUpCount(stocks: readonly { day?: number | null }[] | null | undefined): { up: number; held: number } {
  const list = stocks ?? []
  return { up: list.filter((s) => ok(s.day) && Math.round(s.day * 10000) > 0).length, held: list.length }
}

/**
 * The desk's row on the floor, for the monitor's layout tier: front (nearest the viewer), mid, back (nearest the wall).
 * i = its place in the ranked order the scene lays out (busiest first), n = desk count; follows FloorScene.layout (1 row
 * up to 3 desks, 2 up to 6, 3 up to 15, else 4; the front row fills first; extra desks go to the rows nearest the wall).
 */
export function deskTier(i: number, n: number): 'front' | 'mid' | 'back' {
  const rows = n <= 3 ? 1 : n <= 6 ? 2 : n <= 15 ? 3 : 4
  const base = Math.floor(n / rows), extra = n % rows
  let start = 0
  for (let r = rows - 1; r >= 0; r--) { // the scene walks rows from the front (r = rows - 1) to the wall (r = 0)
    const k = base + (r < extra ? 1 : 0)
    if (i < start + k) return r === rows - 1 ? 'front' : r === 0 ? 'back' : 'mid'
    start += k
  }
  return 'back'
}
