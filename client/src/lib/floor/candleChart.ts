/**
 * The big-screen candle chart (display only), shared by the wall's main screen and the detail view that opens over it,
 * so both draw the same picture: candles with volume bars, a trade's level lines, the since-entry shading and the
 * volume-by-price column on the right. Draws into a canvas that is already sized; returns the geometry for a crosshair.
 */
import { volumeProfile, type ProfileRow } from './wallPanels'
import { liquidityMap, liquidityHeat, heatRuns, heatColor, heatAlpha, LIQ_NOTE, type LiqHeat, type LiqMap } from '../liquidity'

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
  /** LQ-17: the liquidity map and its heatmap grid (null when off) */
  liq: LiqMap | null; heat: LiqHeat | null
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
  // LQ-17: the liquidity heatmap sits behind the candles; its colour scale is a thin bar at the far right, past the volume column
  const liq = ch.liq ? liquidityMap(k) : null, tfs = Math.round(fs * 0.8)
  const pw = hasVol ? Math.round(w * 0.13) : 0, gap = pw ? Math.round(w * 0.02) : 0
  const sw = 4 * dpr, scale = liq ? sw + 4 * dpr : 0 // the scale's strip: the volume rows end where it starts
  let lane = 0
  if (liq && !pw) { x.font = `600 ${tfs}px Inter, sans-serif`; lane = Math.round(Math.max(...['Most', 'Least'].map((t) => x.measureText(t).width)) + 6 * dpr) }
  const cw = w - pw - gap - lane // the candles stop at the volume column's edge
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
  const heat = liq ? liquidityHeat(k, lo, hi, HEAT_ROWS) : null
  if (liq) drawLiquidity(x, liq, heat, { bw, cw, ph, y, dpr, tfs })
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
      const len = (tot / vp.max) * (pw - scale), lu = (row.up / tot) * len, top = ph - (i + 1) * rh + rh * 0.12, hh = rh * 0.76
      const hot = i === vp.poc
      x.globalAlpha = hot ? 0.75 : 0.4
      // anchored at the right edge, growing left (down volume outside, up volume nearest the edge)
      const re = w - scale
      x.fillStyle = '#3ED67A'; x.fillRect(re - lu, top, lu, hh)
      x.fillStyle = '#E8858F'; x.fillRect(re - len, top, len - lu, hh)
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
  if (liq) drawHeatScale(x, { w, sw, ph, dpr, tfs })
  if (liq) { // the map is an estimate: said under the chart whenever it is on
    x.fillStyle = 'rgba(201,214,205,0.7)'; x.font = `500 ${Math.round(fs * 0.8)}px Inter, sans-serif`; x.textBaseline = 'top'
    x.fillText(LIQ_NOTE, 4 * dpr, ph + 3 * dpr)
  }
  return { k, w, h, dpr, cw, ph, bw, lo, hi, vx: pw ? w - pw : 0, rows, poc, liq, heat }
}

/** LQ-17: the heatmap's price rows on the big chart */
export const HEAT_ROWS = 90
const INK = (a: number) => `rgba(201,214,205,${a})`

/**
 * The liquidity heatmap behind the candles (bands from where each level formed until price takes it, coloured from
 * little to most), the VWAP as a dotted curve (the colour scale is drawn by drawHeatScale).
 */
function drawLiquidity(x: CanvasRenderingContext2D, m: LiqMap, h: LiqHeat | null, o: { bw: number; cw: number; ph: number; y: (v: number) => number; dpr: number; tfs: number }) {
  const { bw, cw, ph, y, dpr, tfs } = o
  if (h) {
    const rh = ph / h.rows
    for (const u of heatRuns(h, 24)) { x.fillStyle = heatColor(u.t, heatAlpha(u.t)); x.fillRect(Math.floor(u.a * bw), Math.floor(ph - (u.r + 1) * rh), Math.ceil((u.z - u.a) * bw), Math.ceil(rh)) }
  }
  // VWAP anchored at the first bar on screen, named at its right end
  const vw = m.vwap, lv = vw.at(-1)
  if (vw.some((v) => v != null)) {
    x.strokeStyle = INK(0.6); x.lineWidth = Math.max(1, dpr * 1.2); x.setLineDash([1.5 * dpr, 3 * dpr]); x.beginPath()
    let pen = false
    vw.forEach((v, i) => { if (v == null) return; const px = i * bw + bw / 2, py = y(v); if (pen) x.lineTo(px, py); else { x.moveTo(px, py); pen = true } })
    if (lv != null) x.lineTo(cw, y(lv))
    x.stroke(); x.setLineDash([])
    if (lv != null) {
      const ly = Math.max(tfs + 2 * dpr, y(lv) - 2 * dpr)
      x.font = `600 ${tfs}px Inter, sans-serif`; x.fillStyle = INK(0.85); x.textAlign = 'right'; x.textBaseline = 'bottom'
      x.fillText('VWAP', cw - 2 * dpr, ly); x.textAlign = 'left'; x.textBaseline = 'alphabetic'
    }
  }
}

/** The heatmap's colour scale: a thin bar at the chart's far right edge (past the volume column), most at the top, its names above and below it. */
function drawHeatScale(x: CanvasRenderingContext2D, o: { w: number; sw: number; ph: number; dpr: number; tfs: number }) {
  const { w, sw, ph, dpr, tfs } = o
  const sx = w - sw, top = tfs * 1.4, bot = ph - tfs * 1.4, g = x.createLinearGradient(0, bot, 0, top)
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, heatColor(i / 8))
  x.fillStyle = g; x.fillRect(sx, top, sw, bot - top)
  x.font = `600 ${tfs}px Inter, sans-serif`; x.fillStyle = INK(0.85); x.textAlign = 'right'
  x.textBaseline = 'bottom'; x.fillText('Most', w, top - 2 * dpr)
  x.textBaseline = 'top'; x.fillText('Least', w, bot + 2 * dpr)
  x.textAlign = 'left'; x.textBaseline = 'alphabetic'
}

/** Price at a canvas y (device pixels) inside the price area. */
export const priceAt = (g: CandleGeo, py: number) => g.hi - (py / g.ph) * (g.hi - g.lo)
/** Canvas y of a price. */
export const yOfPrice = (g: CandleGeo, v: number) => g.ph - ((v - g.lo) / (g.hi - g.lo)) * g.ph
