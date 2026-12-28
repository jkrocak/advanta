/**
 * LQ-17: the estimated structural liquidity map (display only; nothing here feeds a strategy, an order or an account).
 *
 * Estimated from price and volume bars, NOT live Level 2 order-book depth. It marks where unfilled orders and stops are
 * likely to sit, from the bars the chart already has (daily, weekly or monthly), using the Flow view's formulas
 * (server/src/lquid/flow/flow.core.ts, docs/FLOW-VIEW.md) applied to those bars instead of 5-minute bars:
 *  - swings: a high (low) above (below) the 2 bars on each side, strictly (Flow's swing rule);
 *  - untested swings: a swing high no later bar has traded up to (buy-side stops above), mirrored for lows;
 *  - equal highs / lows: 2+ swings within EQ_TOL x the median bar range of each other, not yet taken out;
 *  - order blocks: Flow's rule (the last opposite candle before a leg of <= 3 bars of >= 2.0 x its range that breaks the
 *    last confirmed swing); only zones still untested or held;
 *  - VWAP: sum(typical price x volume) / sum(volume), anchored at the first bar given;
 *  - high- and low-volume zones: Flow's volume profile (28 rows, each bar's volume spread evenly over the rows its range
 *    touches, POC tie rules); high = rows with >= HVN_SHARE of the POC row's volume, low = inner rows <= LVN_SHARE of it.
 * Fixed, versioned rules: change them only with a written reason and a new LIQ_VERSION.
 */

export const LIQ_VERSION = 'liquidity_map@1.0.0'
export const SWING_N = 2
export const OB_DISPLACE = 2.0
export const OB_MAX_LEG = 3
export const PROFILE_ROWS = 28
export const EQ_TOL = 0.25
export const HVN_SHARE = 0.7
export const LVN_SHARE = 0.25
/** how many zones to keep on each side of the last close (nearest first) */
export const NEAR = 3
const EPS = 1e-9

export interface LiqBar { d?: string; o: number; h: number; l: number; c: number; v: number }
export type LiqKind = 'eqh' | 'eql' | 'swh' | 'swl' | 'obBull' | 'obBear' | 'hvn' | 'lvn'
export interface LiqZone {
  kind: LiqKind
  lo: number
  hi: number
  /** index of the bar the zone starts at (a swing, the order-block candle); 0 for volume zones (they cover the whole run) */
  i0: number
  /** where it sits against the last close */
  side: 'above' | 'below' | 'at'
  /** distance from the last close, as a share of it (0 inside the zone) */
  dist: number
}
export interface LiqMap { zones: LiqZone[]; vwap: (number | null)[]; price: number | null }

export const LIQ_TAG: Record<LiqKind, string> = { eqh: 'Eq. highs', eql: 'Eq. lows', swh: 'Swing high', swl: 'Swing low', obBull: 'Order block', obBear: 'Order block', hvn: 'High volume', lvn: 'Low volume' }
export const LIQ_WHAT: Record<LiqKind, string> = {
  eqh: 'Equal highs: stops likely rest just above',
  eql: 'Equal lows: stops likely rest just below',
  swh: 'Untested swing high: stops likely rest above',
  swl: 'Untested swing low: stops likely rest below',
  obBull: 'Bullish order block (untested or held): buyers stepped in here',
  obBear: 'Bearish order block (untested or held): sellers stepped in here',
  hvn: 'High-volume zone: heavy two-way trade, price tends to slow here',
  lvn: 'Low-volume zone: thin trade, price tends to move through fast',
}
export const LIQ_NOTE = 'Liquidity heatmap: estimated from price and volume, not live Level 2 order-book depth'
/** LQ-17: the heatmap explained, for the chart's help (the chart itself carries no label) */
export const LIQ_HELP = [
  'Liquidity heatmap (behind the candles): estimated from price and volume, not live Level 2 order-book depth or liquidation data.',
  'Each band starts where a high, low or order block formed and stops where price trades through it. Purple is little, then teal and green, yellow is the most.',
]

const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const clean = (bars: LiqBar[]) => bars.filter((b) => b && fin(b.o) && fin(b.h) && fin(b.l) && fin(b.c) && b.h >= b.l)

export interface Swing { i: number; price: number }
/** Flow's swing rule: bar i's high (low) strictly above (below) the 2 bars before and after it. */
export function swings(b: LiqBar[]): { highs: Swing[]; lows: Swing[] } {
  const highs: Swing[] = [], lows: Swing[] = []
  for (let i = SWING_N; i < b.length - SWING_N; i++) {
    const nb = [b[i - 2], b[i - 1], b[i + 1], b[i + 2]]
    if (nb.every((y) => b[i].h > y.h)) highs.push({ i, price: b[i].h })
    if (nb.every((y) => b[i].l < y.l)) lows.push({ i, price: b[i].l })
  }
  return { highs, lows }
}

/** Cumulative VWAP at each bar, anchored at the first bar: sum(TP x V) / sum(V), TP = (H + L + C) / 3; null until there is volume. */
export function vwapSeries(b: LiqBar[]): (number | null)[] {
  let pv = 0, v = 0
  return b.map((x) => { const vv = x.v > 0 ? x.v : 0; pv += ((x.h + x.l + x.c) / 3) * vv; v += vv; return v > 0 ? pv / v : null })
}

export interface ObZone { side: 'bull' | 'bear'; low: number; high: number; k: number; state: 'untested' | 'held' | 'broken' }
/**
 * Flow's order blocks (flow.core.ts stepBook) on a run of bars, one bar at a time: (1) zones confirmed earlier move one way
 * on this bar's close (untested -> held when its range enters, -> broken when it closes past the far edge); (2) a swing
 * 2 bars back is confirmed; (3) a new block confirmed by this bar is added. Daily, weekly and monthly bars are one series
 * (Flow's same-session guard does not apply).
 */
export function orderBlocks(B: LiqBar[]): ObZone[] {
  const zones: (ObZone & { at: number })[] = [], used = new Set<number>()
  let swH: number | null = null, swL: number | null = null
  for (let j = 0; j < B.length; j++) {
    const bar = B[j]
    for (const z of zones) {
      if (z.state === 'broken' || z.at >= j) continue
      const past = z.side === 'bull' ? bar.c < z.low : bar.c > z.high
      const enters = z.side === 'bull' ? bar.l <= z.high : bar.h >= z.low
      if (past) z.state = 'broken'
      else if (enters && z.state === 'untested') z.state = 'held'
    }
    if (j >= 4) {
      const i = j - 2, x = B[i], nb = [B[i - 2], B[i - 1], B[i + 1], B[i + 2]]
      if (nb.every((y) => x.h > y.h)) swH = x.h
      if (nb.every((y) => x.l < y.l)) swL = x.l
    }
    for (const side of ['bull', 'bear'] as const) {
      const opp = (b: LiqBar) => (side === 'bull' ? b.c < b.o : b.c > b.o)
      if (opp(bar)) continue
      let k = -1
      for (let q = j - 1; q >= Math.max(0, j - OB_MAX_LEG); q--) if (opp(B[q])) { k = q; break }
      if (k < 0 || used.has(k)) continue
      const ob = B[k]
      if (ob.h === ob.l || ob.o === ob.c) continue
      const closes = B.slice(k + 1, j + 1).map((b) => b.c)
      const leg = side === 'bull' ? Math.max(...closes) - ob.c : ob.c - Math.min(...closes)
      const sw = side === 'bull' ? swH : swL
      const bos = sw != null && (side === 'bull' ? bar.c > sw : bar.c < sw)
      if (leg >= OB_DISPLACE * (ob.h - ob.l) && bos) { used.add(k); zones.push({ side, low: ob.l, high: ob.h, k, state: 'untested', at: j }) }
    }
  }
  return zones.map(({ at: _at, ...z }) => z)
}

/** Flow's volume profile rows (each bar's volume spread evenly over the rows its range touches) and its POC row. */
export function profileRows(b: LiqBar[], n = PROFILE_ROWS): { lo: number; step: number; rows: number[]; poc: number } | null {
  const k = b.filter((x) => x.v > 0)
  if (!k.length) return null
  const lo = Math.min(...k.map((x) => x.l)), hi = Math.max(...k.map((x) => x.h))
  if (!(hi > lo)) return null
  const step = (hi - lo) / n, idx = (p: number) => Math.max(0, Math.min(n - 1, Math.floor((p - lo) / step)))
  const rows = new Array(n).fill(0)
  for (const x of k) { const a = idx(x.l), z = idx(x.h), s = x.v / (z - a + 1); for (let i = a; i <= z; i++) rows[i] += s }
  const vw = vwapSeries(k).at(-1) ?? null, mid = (i: number) => lo + (i + 0.5) * step
  const same = (x: number, y: number) => Math.abs(x - y) <= EPS * Math.max(1, Math.abs(x), Math.abs(y))
  let poc = 0
  for (let i = 1; i < n; i++) {
    if (rows[i] > rows[poc] && !same(rows[i], rows[poc])) poc = i
    else if (same(rows[i], rows[poc])) { const di = vw == null ? 0 : Math.abs(mid(i) - vw), dp = vw == null ? 0 : Math.abs(mid(poc) - vw); if (di < dp - EPS || (same(di, dp) && i > poc)) poc = i }
  }
  return { lo, step, rows, poc }
}

/** runs of consecutive rows that pass `ok`, as [first, last] */
function runs(rows: number[], ok: (v: number, i: number) => boolean): [number, number][] {
  const out: [number, number][] = []
  let a = -1
  rows.forEach((v, i) => { if (ok(v, i)) { if (a < 0) a = i } else if (a >= 0) { out.push([a, i - 1]); a = -1 } })
  if (a >= 0) out.push([a, rows.length - 1])
  return out
}

function median(xs: number[]): number {
  const s = xs.filter(fin).sort((a, b) => a - b), m = s.length >> 1
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0
}

/** Equal highs (lows): clusters of 2+ swings within `tol` of their neighbours by price, not taken out by a later bar. */
function equals(b: LiqBar[], sw: Swing[], hi: boolean, tol: number): { lo: number; hi: number; i0: number; members: Set<number> }[] {
  const s = [...sw].sort((a, c) => a.price - c.price), out: { lo: number; hi: number; i0: number; members: Set<number> }[] = []
  let g: Swing[] = []
  const flush = () => {
    if (g.length >= 2) {
      const lo = Math.min(...g.map((x) => x.price)), top = Math.max(...g.map((x) => x.price)), last = Math.max(...g.map((x) => x.i))
      const taken = b.slice(last + 1).some((x) => (hi ? x.h > top : x.l < lo))
      if (!taken) out.push({ lo, hi: top, i0: Math.min(...g.map((x) => x.i)), members: new Set(g.map((x) => x.i)) })
    }
    g = []
  }
  for (const x of s) { if (g.length && x.price - g[g.length - 1].price > tol) flush(); g.push(x) }
  flush()
  return out
}

/**
 * The liquidity map for a run of bars (oldest first): every zone, then the NEAR nearest on each side of the last close
 * (plus any zone the close is inside), and the VWAP at each bar.
 */
export function liquidityMap(bars: LiqBar[], near = NEAR): LiqMap {
  const b = clean(bars)
  if (b.length < 2 * SWING_N + 1) return { zones: [], vwap: vwapSeries(b), price: b.at(-1)?.c ?? null }
  const price = b[b.length - 1].c, tol = EQ_TOL * median(b.map((x) => x.h - x.l))
  const all: Omit<LiqZone, 'side' | 'dist'>[] = []
  const { highs, lows } = swings(b)
  const eqh = equals(b, highs, true, tol), eql = equals(b, lows, false, tol)
  for (const z of eqh) all.push({ kind: 'eqh', lo: z.lo, hi: z.hi, i0: z.i0 })
  for (const z of eql) all.push({ kind: 'eql', lo: z.lo, hi: z.hi, i0: z.i0 })
  const inEq = (set: typeof eqh, i: number) => set.some((z) => z.members.has(i))
  for (const s of highs) if (!inEq(eqh, s.i) && !b.slice(s.i + 1).some((x) => x.h >= s.price)) all.push({ kind: 'swh', lo: s.price, hi: s.price, i0: s.i })
  for (const s of lows) if (!inEq(eql, s.i) && !b.slice(s.i + 1).some((x) => x.l <= s.price)) all.push({ kind: 'swl', lo: s.price, hi: s.price, i0: s.i })
  for (const z of orderBlocks(b)) if (z.state !== 'broken') all.push({ kind: z.side === 'bull' ? 'obBull' : 'obBear', lo: z.low, hi: z.high, i0: z.k })
  const pf = profileRows(b)
  if (pf) {
    const top = pf.rows[pf.poc], at = (a: number, z: number) => ({ lo: pf.lo + a * pf.step, hi: pf.lo + (z + 1) * pf.step, i0: 0 })
    for (const [a, z] of runs(pf.rows, (v) => v >= HVN_SHARE * top - EPS)) all.push({ kind: 'hvn', ...at(a, z) })
    for (const [a, z] of runs(pf.rows, (v) => v <= LVN_SHARE * top + EPS)) if (a > 0 && z < pf.rows.length - 1) all.push({ kind: 'lvn', ...at(a, z) })
  }
  const placed: LiqZone[] = all.map((z) => {
    const side = z.lo > price ? 'above' : z.hi < price ? 'below' : 'at'
    const dist = side === 'above' ? (z.lo - price) / price : side === 'below' ? (price - z.hi) / price : 0
    return { ...z, side, dist }
  })
  const pick = (s: LiqZone['side'], n: number) => placed.filter((z) => z.side === s).sort((a, c) => a.dist - c.dist || c.i0 - a.i0).slice(0, n)
  return { zones: [...pick('above', near), ...pick('at', 2), ...pick('below', near)], vwap: vwapSeries(b), price }
}

/** Plain words for the zones at a price (the crosshair). */
export function zonesAt(m: LiqMap | null | undefined, lo: number, hi: number): LiqZone[] {
  return (m?.zones ?? []).filter((z) => z.hi >= lo && z.lo <= hi)
}

/*
 * The liquidity heatmap (LQ-17, Dec 28: drawn like a liquidation heatmap, horizontal bands behind the candles coloured from
 * little to most). Every level is estimated from the bars on screen, never from order-book or liquidation data:
 *  - each bar's high (buy stops above) and low (sell stops below), weighted by that bar's volume against the median
 *    volume (clamped to HEAT_VOL_MIN..HEAT_VOL_MAX; weight 1 each when there is no volume);
 *  - a Flow swing high or low (2 bars each side, strictly) weighs HEAT_SWING_W times as much;
 *  - a Flow order block weighs HEAT_OB_W times its candle's weight on every row of its range.
 * Equal highs and lows need no rule of their own: their levels land on the same rows and add up.
 * A level runs right from the bar after it formed until a later bar takes it: trades up to a high, down to a low, or
 * closes past an order block's far edge (Flow's "broken"). The colour is each cell's total against the 97th percentile
 * of the cells that have any (so one huge bar does not wash the rest out).
 */
export const HEAT_VERSION = 'liquidity_heat@1.0.0'
export const HEAT_SWING_W = 3
export const HEAT_OB_W = 2
export const HEAT_VOL_MIN = 0.25
export const HEAT_VOL_MAX = 4
export const HEAT_NORM_PCT = 0.97

export interface HeatLevel { lo: number; hi: number; w: number; from: number; to: number }
/** every estimated level: price range, weight, the bar it formed at, and the bar that took it (bars.length when none has) */
export function heatLevels(bars: LiqBar[]): HeatLevel[] {
  const b = clean(bars), n = b.length, out: HeatLevel[] = []
  if (n < 2) return out
  const medV = median(b.map((x) => x.v).filter((v) => v > 0))
  const wOf = (x: LiqBar) => (medV > 0 ? Math.max(HEAT_VOL_MIN, Math.min(HEAT_VOL_MAX, (x.v > 0 ? x.v : 0) / medV)) : 1)
  const { highs, lows } = swings(b)
  const swH = new Set(highs.map((s) => s.i)), swL = new Set(lows.map((s) => s.i))
  for (let i = 0; i < n; i++) {
    const w = wOf(b[i])
    let to = n
    for (let j = i + 1; j < n; j++) if (b[j].h >= b[i].h) { to = j; break }
    out.push({ lo: b[i].h, hi: b[i].h, w: w * (swH.has(i) ? HEAT_SWING_W : 1), from: i, to })
    to = n
    for (let j = i + 1; j < n; j++) if (b[j].l <= b[i].l) { to = j; break }
    out.push({ lo: b[i].l, hi: b[i].l, w: w * (swL.has(i) ? HEAT_SWING_W : 1), from: i, to })
  }
  for (const z of orderBlocks(b)) {
    let to = n
    for (let j = z.k + 1; j < n; j++) if (z.side === 'bull' ? b[j].c < z.low : b[j].c > z.high) { to = j; break }
    out.push({ lo: z.low, hi: z.high, w: HEAT_OB_W * wOf(b[z.k]), from: z.k, to })
  }
  return out
}

export interface LiqHeat { n: number; rows: number; lo: number; hi: number; cells: Float32Array; norm: number }
/** the heatmap grid over n bars x `rows` price rows from lo to hi (row 0 at the bottom); a thin level spreads half its weight to the rows next to it */
export function liquidityHeat(bars: LiqBar[], lo: number, hi: number, rows: number): LiqHeat | null {
  const n = clean(bars).length
  if (n < 2 || !(hi > lo) || rows < 2) return null
  const cells = new Float32Array(rows * n), step = (hi - lo) / rows
  const row = (p: number) => Math.floor((p - lo) / step)
  const add = (r: number, a: number, z: number, w: number) => { if (r < 0 || r >= rows) return; for (let i = a; i < z; i++) cells[r * n + i] += w }
  for (const L of heatLevels(bars)) {
    const a = L.from + 1, z = L.to
    if (z <= a) continue
    const r0 = row(L.lo), r1 = row(L.hi)
    if (r0 === r1) { add(r0, a, z, L.w); add(r0 - 1, a, z, L.w / 2); add(r0 + 1, a, z, L.w / 2) }
    else for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) add(r, a, z, L.w * 0.7)
  }
  const nz = Array.from(cells).filter((v) => v > 0).sort((x, y) => x - y)
  const norm = nz.length ? nz[Math.min(nz.length - 1, Math.floor(nz.length * HEAT_NORM_PCT))] : 0
  return { n, rows, lo, hi, cells, norm }
}
/** a cell's strength, 0..1 */
export const heatAt = (h: LiqHeat, r: number, i: number) => (h.norm > 0 && r >= 0 && r < h.rows && i >= 0 && i < h.n ? Math.min(1, h.cells[r * h.n + i] / h.norm) : 0)

/** the heatmap scale, little to most: deep purple, blue, teal, green, yellow (a perceptual data scale, used only for the heatmap) */
export const HEAT_STOPS: [number, number, number][] = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]]
export function heatColor(t: number, a = 1): string {
  const x = Math.max(0, Math.min(1, t)) * (HEAT_STOPS.length - 1), i = Math.min(HEAT_STOPS.length - 2, Math.floor(x)), f = x - i
  const [r, g, b] = HEAT_STOPS[i].map((c, k) => Math.round(c + (HEAT_STOPS[i + 1][k] - c) * f))
  return `rgba(${r},${g},${b},${a})`
}
/** how opaque a cell is drawn: faint for a little, strong for the most */
export const heatAlpha = (t: number) => 0.32 + 0.6 * t
/** plain words for a cell's strength (the crosshair) */
export const heatWord = (t: number) => (t <= 0 ? 'None' : t < 0.34 ? 'Low' : t < 0.67 ? 'Medium' : 'High')

/** runs of cells in one row with the same strength step (steps 1..q), from bar a to bar z (exclusive), at least `min` */
export interface HeatRun { r: number; a: number; z: number; t: number }
export function heatRuns(h: LiqHeat, q: number, min = 1): HeatRun[] {
  const out: HeatRun[] = []
  for (let r = 0; r < h.rows; r++) {
    let a = 0, cur = 0
    for (let i = 0; i <= h.n; i++) {
      const s = i < h.n ? Math.round(heatAt(h, r, i) * q) : 0
      if (s !== cur) { if (cur >= min) out.push({ r, a, z: i, t: cur / q }); a = i; cur = s }
    }
  }
  return out
}

/** LQ-17: the small charts' heatmap (Trade Rail, Potential Buys, In Trades) in their own SVG units: only the stronger cells, so the card stays readable */
export interface MiniHeat { x: number; y: number; w: number; h: number; fill: string }
export function miniHeat(bars: LiqBar[], vw: number, vh: number, lo: number, hi: number, rows = 30): MiniHeat[] {
  const h = liquidityHeat(bars, lo, hi, rows)
  if (!h || bars.length < 5) return []
  const step = vw / h.n, rh = vh / rows
  return heatRuns(h, 6, 2).map((u) => ({ x: u.a * step, y: vh - (u.r + 1) * rh, w: (u.z - u.a) * step, h: rh, fill: heatColor(u.t, heatAlpha(u.t)) }))
}
