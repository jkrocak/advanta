/**
 * The big-screen candle chart (display only), shared by the wall's main screen and the detail view that opens over it,
 * so both draw the same picture: candles with volume bars, a trade's level lines, the since-entry shading and the
 * volume-by-price column on the right. Draws into a canvas that is already sized; returns the geometry for a crosshair.
 */
import { volumeProfile, type ProfileRow } from './wallPanels'
import { liquidityMap, LIQ_NOTE, LIQ_TAG, type LiqMap, type LiqZone } from '../liquidity'

export interface CandleBar { d?: string; o: number; h: number; l: number; c: number; v: number }
export type LevelKind = 'entry' | 'stop' | 'target' | 'flag'
/** LQ-17: `liq` draws the estimated liquidity map (computed from the bars on screen) behind the candles */
export interface CandleChartData { candles: CandleBar[]; bars?: number; levels?: { v: number; k: LevelKind }[]; entryAt?: string | null; liq?: boolean }
export interface CandleGeo {
  k: CandleBar[]; w: number; h: number; dpr: number
  /** price area: width, height, bar width; lo..hi is the price scale */
  cw: number; ph: number; bw: number; lo: number; hi: number
  /** the volume column: x start (0 when there is none), its rows bottom to top, the busiest row */
  vx: number; rows: ProfileRow[]; poc: number
  /** LQ-17: the liquidity map drawn (null when off) */
  liq: LiqMap | null
}

export const VP_ROWS = 28
const LV: Record<LevelKind, [string, string]> = { entry: ['#DDEFE3', 'Entry'], stop: ['#ff7b86', 'Stop'], target: ['#5cff98', 'Target'], flag: ['#8FD3FF', 'Flagged'] }

export function drawCandles(c: HTMLCanvasElement, ch: CandleChartData, o: { dpr: number; glow: boolean }): CandleGeo | null {
  const x = c.getContext('2d')!, w = c.width, h = c.height, dpr = o.dpr, k = ch.candles.slice(-(ch.bars ?? 64))
  x.clearRect(0, 0, w, h)
  if (k.length < 2) { x.fillStyle = '#8FA396'; x.font = `${Math.round(h * 0.08)}px Inter, sans-serif`; x.fillText('Chart unavailable', 10, h / 2); return null }
  const levels = (ch.levels ?? []).filter((l) => l && isFinite(l.v) && l.v > 0)
  const hasVol = k.some((b) => (b.v || 0) > 0)
  // the price area on the left; the volume-by-price profile in a strip on the right (over the same bars and price scale)
  const fs = Math.max(9 * dpr, Math.round(h * 0.045))
  // LQ-17: the liquidity map's zones sit behind the candles; their names get a lane of their own between the candles and the volume column
  const liq = ch.liq ? liquidityMap(k) : null, tfs = Math.round(fs * 0.72)
  let lane = 0
  if (liq && (liq.zones.length || liq.vwap.some((v) => v != null))) { x.font = `600 ${tfs}px Inter, sans-serif`; lane = Math.round(Math.max(x.measureText('VWAP').width, ...liq.zones.map((z) => x.measureText(LIQ_TAG[z.kind]).width)) + 10 * dpr) }
  const pw = hasVol ? Math.round(w * 0.13) : 0, gap = pw ? Math.round(w * 0.02) : 0, cw = w - pw - gap - lane // the candles stop at the volume column's (or the liquidity names') edge
  const ph = h * 0.8
  let lo = Math.min(...k.map((b) => b.l)), hi = Math.max(...k.map((b) => b.h))
  for (const l of levels) { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v) }
  const pad = (hi - lo) * 0.04 || 1; lo -= pad; hi += pad
  const sp = hi - lo || 1, vmax = Math.max(...k.map((b) => b.v || 0), 1)
  const bw = cw / k.length, y = (v: number) => ph - ((v - lo) / sp) * ph
  x.strokeStyle = 'rgba(143,163,150,0.12)'; x.lineWidth = 1
  for (let g = 1; g < 4; g++) { x.beginPath(); x.moveTo(0, (ph * g) / 4); x.lineTo(cw, (ph * g) / 4); x.stroke() }
  // since entry: a faint band behind the bars from the entry day on
  if (ch.entryAt) {
    const d0 = ch.entryAt.slice(0, 10), i0 = k.findIndex((b) => (b.d ?? '').slice(0, 10) >= d0)
    if (i0 >= 0) { x.fillStyle = 'rgba(62,214,122,0.07)'; x.fillRect(i0 * bw, 0, cw - i0 * bw, ph) }
  }
  if (liq) drawLiquidity(x, liq, { bw, cw, lane, ph, y, dpr, tfs })
  k.forEach((b, i) => {
    const up = b.c >= b.o, cx = i * bw + bw / 2, col = up ? '#3ED67A' : '#E8858F'
    x.strokeStyle = col; x.fillStyle = col; x.lineWidth = Math.max(1, bw * 0.12)
    if (o.glow) { x.shadowColor = up ? 'rgba(92,255,152,0.75)' : 'rgba(232,133,143,0.5)'; x.shadowBlur = 5 * dpr }
    x.beginPath(); x.moveTo(cx, y(b.h)); x.lineTo(cx, y(b.l)); x.stroke()
    const top = y(Math.max(b.o, b.c)), bot = y(Math.min(b.o, b.c)); x.fillRect(cx - bw * 0.32, top, bw * 0.64, Math.max(1, bot - top))
    x.shadowBlur = 0
    if (b.v) { x.globalAlpha = 0.35; x.fillRect(cx - bw * 0.32, h - (b.v / vmax) * h * 0.16, bw * 0.64, (b.v / vmax) * h * 0.16); x.globalAlpha = 1 }
  })
  // a trade's levels: dashed lines with a small label at the left
  x.font = `600 ${fs}px Inter, sans-serif`; x.textBaseline = 'bottom'
  for (const l of levels) {
    const [col, name] = LV[l.k], yy = Math.round(y(l.v)) + 0.5
    x.strokeStyle = col; x.globalAlpha = 0.85; x.lineWidth = Math.max(1, dpr * 1.2); x.setLineDash([6 * dpr, 5 * dpr])
    x.beginPath(); x.moveTo(0, yy); x.lineTo(cw, yy); x.stroke(); x.setLineDash([])
    const t = `${name} ${l.v.toFixed(2)}`, tw = x.measureText(t).width, below = yy - fs - 4 * dpr < 0 // near the top: the label goes under its line
    const by = below ? yy + fs + 3 * dpr : yy - 2 * dpr
    x.globalAlpha = 1; x.fillStyle = 'rgba(3,12,7,0.75)'; x.fillRect(4 * dpr, by - fs - 1 * dpr, tw + 8 * dpr, fs + 2 * dpr)
    x.fillStyle = col; x.fillText(t, 8 * dpr, by)
  }
  x.globalAlpha = 1
  // volume by price over the bars on screen: up volume green, down volume red, the busiest row brighter
  let rows: ProfileRow[] = [], poc = -1
  if (pw) {
    const vp = volumeProfile(k as any, VP_ROWS, lo, hi), x0 = w - pw, rh = ph / VP_ROWS
    rows = vp.rows; poc = vp.poc
    vp.rows.forEach((row, i) => {
      const tot = row.up + row.down
      if (!tot) return
      const len = (tot / vp.max) * pw, lu = (row.up / tot) * len, top = ph - (i + 1) * rh + rh * 0.12, hh = rh * 0.76
      const hot = i === vp.poc
      x.globalAlpha = hot ? 0.75 : 0.4
      // anchored at the right edge, growing left (down volume outside, up volume nearest the edge)
      x.fillStyle = '#3ED67A'; x.fillRect(w - lu, top, lu, hh)
      x.fillStyle = '#E8858F'; x.fillRect(w - len, top, len - lu, hh)
    })
    x.globalAlpha = 1
    if (vp.poc >= 0) { // the busiest price, as a faint line across the bars
      const yy = Math.round(ph - (vp.poc + 0.5) * rh) + 0.5
      x.strokeStyle = 'rgba(221,239,227,0.22)'; x.lineWidth = 1; x.setLineDash([2 * dpr, 4 * dpr]); x.beginPath(); x.moveTo(0, yy); x.lineTo(cw, yy); x.stroke(); x.setLineDash([])
    }
    x.strokeStyle = 'rgba(143,163,150,0.18)'; x.beginPath(); x.moveTo(x0 - gap / 2, 0); x.lineTo(x0 - gap / 2, ph); x.stroke()
    x.fillStyle = 'rgba(169,199,180,0.7)'; x.font = `600 ${Math.round(fs * 0.8)}px Inter, sans-serif`; x.textBaseline = 'top'
    x.textAlign = 'right'; x.fillText('VOL @ PRICE', w, ph + 3 * dpr); x.textAlign = 'left'
  }
  if (liq) { // the map is an estimate: said under the chart whenever it is on
    x.fillStyle = 'rgba(201,214,205,0.62)'; x.font = `500 ${Math.round(fs * 0.72)}px Inter, sans-serif`; x.textBaseline = 'top'
    x.fillText(LIQ_NOTE, 4 * dpr, ph + 3 * dpr)
  }
  return { k, w, h, dpr, cw, ph, bw, lo, hi, vx: pw ? w - pw : 0, rows, poc, liq }
}

/** LQ-17: one neutral ink for every liquidity mark (the soft body text colour), so it never reads as up/down or a trade level */
const LQ_INK = (a: number) => `rgba(201,214,205,${a})`
const POOL = new Set<LiqZone['kind']>(['eqh', 'eql', 'swh', 'swl'])

/**
 * The liquidity map behind the candles: resting-stop pools (equal highs and lows, untested swings) as dashed lines from
 * where they formed, order blocks as faint bands from their candle, high- and low-volume zones as faint full-width bands,
 * and the VWAP as a dotted curve. Names go in the lane right of the candles, nudged apart so they never overlap.
 */
function drawLiquidity(x: CanvasRenderingContext2D, m: LiqMap, o: { bw: number; cw: number; lane: number; ph: number; y: (v: number) => number; dpr: number; tfs: number }) {
  const { bw, cw, lane, ph, y, dpr, tfs } = o, right = cw + lane
  const tags: { y: number; t: string }[] = []
  for (const z of m.zones) {
    const x0 = z.kind === 'hvn' || z.kind === 'lvn' ? 0 : Math.max(0, z.i0 * bw), top = Math.max(0, Math.min(y(z.hi), ph)), bot = Math.max(0, Math.min(y(z.lo), ph))
    const hh = Math.max(2 * dpr, bot - top), yt = bot - top < 2 * dpr ? (top + bot) / 2 - dpr : top
    if (POOL.has(z.kind)) {
      x.fillStyle = LQ_INK(0.1); x.fillRect(x0, yt, right - x0, hh)
      x.strokeStyle = LQ_INK(0.6); x.lineWidth = Math.max(1, dpr); x.setLineDash([3 * dpr, 3 * dpr])
      const edge = Math.round(z.kind === 'eqh' || z.kind === 'swh' ? yt : yt + hh) + 0.5
      x.beginPath(); x.moveTo(x0, edge); x.lineTo(right, edge); x.stroke(); x.setLineDash([])
    } else if (z.kind === 'obBull' || z.kind === 'obBear') {
      x.fillStyle = LQ_INK(0.11); x.fillRect(x0, yt, right - x0, hh)
      x.strokeStyle = LQ_INK(0.3); x.lineWidth = 1; x.strokeRect(Math.round(x0) + 0.5, Math.round(yt) + 0.5, right - x0, hh)
    } else {
      x.fillStyle = LQ_INK(z.kind === 'hvn' ? 0.07 : 0.035); x.fillRect(x0, yt, right - x0, hh)
      if (z.kind === 'lvn') { x.strokeStyle = LQ_INK(0.22); x.lineWidth = 1; x.setLineDash([1 * dpr, 3 * dpr]); for (const e of [yt, yt + hh]) { x.beginPath(); x.moveTo(x0, Math.round(e) + 0.5); x.lineTo(right, Math.round(e) + 0.5); x.stroke() } x.setLineDash([]) }
    }
    tags.push({ y: yt + hh / 2, t: LIQ_TAG[z.kind] })
  }
  // VWAP anchored at the first bar on screen
  const vw = m.vwap
  if (vw.some((v) => v != null)) {
    x.strokeStyle = LQ_INK(0.55); x.lineWidth = Math.max(1, dpr * 1.2); x.setLineDash([1.5 * dpr, 3 * dpr]); x.beginPath()
    let pen = false
    vw.forEach((v, i) => { if (v == null) return; const px = i * bw + bw / 2, py = y(v); if (pen) x.lineTo(px, py); else { x.moveTo(px, py); pen = true } })
    const lv = vw.at(-1)
    if (lv != null) { x.lineTo(cw, y(lv)); tags.push({ y: y(lv), t: 'VWAP' }) }
    x.stroke(); x.setLineDash([])
  }
  if (!lane) return
  // names in their lane, top to bottom, at least one line apart
  tags.sort((a, b) => a.y - b.y)
  const gapY = tfs + 2 * dpr
  for (let i = 0; i < tags.length; i++) tags[i].y = Math.max(tags[i].y, i ? tags[i - 1].y + gapY : tfs / 2)
  for (let i = tags.length - 1; i >= 0; i--) tags[i].y = Math.min(tags[i].y, i < tags.length - 1 ? tags[i + 1].y - gapY : ph - tfs / 2)
  x.font = `600 ${tfs}px Inter, sans-serif`; x.textBaseline = 'middle'; x.fillStyle = LQ_INK(0.85)
  for (const t of tags) x.fillText(t.t, cw + 5 * dpr, t.y)
  x.textBaseline = 'alphabetic'
}

/** Price at a canvas y (device pixels) inside the price area. */
export const priceAt = (g: CandleGeo, py: number) => g.hi - (py / g.ph) * (g.hi - g.lo)
/** Canvas y of a price. */
export const yOfPrice = (g: CandleGeo, v: number) => g.ph - ((v - g.lo) / (g.hi - g.lo)) * g.ph
