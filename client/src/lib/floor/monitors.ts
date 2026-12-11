/**
 * Desk monitor screens (2D canvas, mapped onto the 3D monitors): the stock this strategy is looking at now as a
 * full-bleed chart with a small ticker/price overlay. Failed and inactive desks say so plainly; empty ones idle.
 */
import type { Candidate, DeskState, ScanInfo } from './desks'
import { tfShort } from './desks'
import { etParts } from '../live/clock'
import { mkCanvas } from './canvas'

const F = 'Inter, ui-sans-serif, system-ui, sans-serif'
const UP = '#3ED67A', DOWN = '#E8858F', INK = '#EDF5EF', MUTED = '#8FA396'
const tm = (t: number | null) => (t == null ? '—' : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))

function bg(x: CanvasRenderingContext2D, w: number, h: number, tint = 0) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, tint ? '#0c1d13' : '#0b1510'); g.addColorStop(1, '#030705')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
}
function line(x: CanvasRenderingContext2D, v: number[], X: number, Y: number, w: number, h: number, col: string, fill = true, level?: number | null, fa = '55') {
  const s = v.filter((a) => isFinite(a))
  if (s.length < 2) { x.fillStyle = MUTED; x.font = `500 ${Math.round(h * 0.14)}px ${F}`; x.fillText('chart unavailable', X, Y + h / 2); return }
  const lo = Math.min(...s, level ?? Infinity), hi = Math.max(...s, level ?? -Infinity), sp = hi - lo || 1
  const px = (i: number) => X + (i / (s.length - 1)) * w, py = (a: number) => Y + h - ((a - lo) / sp) * h
  if (level != null) { x.setLineDash([8, 7]); x.strokeStyle = 'rgba(237,245,239,0.35)'; x.lineWidth = 2; x.beginPath(); x.moveTo(X, py(level)); x.lineTo(X + w, py(level)); x.stroke(); x.setLineDash([]) }
  x.beginPath(); s.forEach((a, i) => (i ? x.lineTo(px(i), py(a)) : x.moveTo(px(i), py(a))))
  if (fill) { x.save(); x.lineTo(X + w, Y + h); x.lineTo(X, Y + h); x.closePath(); const g = x.createLinearGradient(0, Y, 0, Y + h); g.addColorStop(0, col + fa); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fill(); x.restore(); x.beginPath(); s.forEach((a, i) => (i ? x.lineTo(px(i), py(a)) : x.moveTo(px(i), py(a)))) }
  x.strokeStyle = col; x.lineWidth = Math.max(2, h * 0.018); x.lineJoin = 'round'; x.stroke()
}
const chg = (c: Candidate) => (c.price != null && c.firstPrice ? c.price / c.firstPrice - 1 : null)

export interface Bar { o: number; h: number; l: number; c: number; v?: number; d?: string }
export interface DeskChart { bars: Bar[]; change: number | null; last: number | null }

/** Candles (and volume along the bottom) across the whole box; head = the share kept clear at the top for the overlay. */
function candles(x: CanvasRenderingContext2D, k: Bar[], X: number, Y: number, w: number, h: number, head = 0) {
  const vh = h * 0.16, top = Y + h * head, ph = Y + h - vh - 4 - top
  const lo = Math.min(...k.map((b) => b.l)), hi = Math.max(...k.map((b) => b.h)), sp = hi - lo || 1, vmax = Math.max(...k.map((b) => b.v || 0), 1)
  const bw = w / k.length, y = (v: number) => top + ph - ((v - lo) / sp) * ph
  x.strokeStyle = 'rgba(143,163,150,0.12)'; x.lineWidth = 1
  for (let g = 1; g < 4; g++) { x.beginPath(); x.moveTo(X, Y + (h * g) / 4); x.lineTo(X + w, Y + (h * g) / 4); x.stroke() }
  k.forEach((b, i) => {
    const col = b.c >= b.o ? UP : DOWN, cx = X + i * bw + bw / 2
    x.strokeStyle = col; x.fillStyle = col; x.lineWidth = Math.max(1.5, bw * 0.14)
    x.beginPath(); x.moveTo(cx, y(b.h)); x.lineTo(cx, y(b.l)); x.stroke()
    const t = y(Math.max(b.o, b.c)), bt = y(Math.min(b.o, b.c)); x.fillRect(cx - bw * 0.33, t, bw * 0.66, Math.max(2, bt - t))
    if (b.v) { x.globalAlpha = 0.4; const vv = (b.v / vmax) * vh; x.fillRect(cx - bw * 0.33, Y + h - vv, bw * 0.66, vv); x.globalAlpha = 1 }
  })
}

/** An empty list: a dim, flat idle chart (faint grid, a dashed level line, a row of small flat grey dojis). Visual only, no data. */
function idle(x: CanvasRenderingContext2D, w: number, h: number) {
  x.strokeStyle = 'rgba(143,163,150,0.08)'; x.lineWidth = 1
  for (let g = 1; g < 4; g++) { x.beginPath(); x.moveTo(0, (h * g) / 4); x.lineTo(w, (h * g) / 4); x.stroke() }
  const mid = h * 0.55, n = 28, bw = w / n
  x.setLineDash([8, 7]); x.strokeStyle = 'rgba(143,163,150,0.22)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, mid); x.lineTo(w, mid); x.stroke(); x.setLineDash([])
  x.fillStyle = 'rgba(143,163,150,0.28)'; x.strokeStyle = 'rgba(143,163,150,0.28)'; x.lineWidth = Math.max(1.5, bw * 0.12)
  for (let i = 0; i < n; i++) {
    const cx = i * bw + bw / 2, wick = h * (0.03 + 0.02 * ((i * 7) % 3)) // fixed, tiny wicks: a market at rest, not a series
    x.beginPath(); x.moveTo(cx, mid - wick); x.lineTo(cx, mid + wick); x.stroke()
    x.fillRect(cx - bw * 0.3, mid - 1.5, bw * 0.6, 3)
  }
}

/**
 * One large flat monitor per desk: the stock this strategy is showing now as a candle chart running edge to edge
 * across the whole screen, with the ticker (top left) and price and day change (top right) as a small overlay inside
 * the chart. No filler: failed and inactive desks say so in one line; an empty list shows a dim idle chart.
 */
export function drawDesk(cv: HTMLCanvasElement[], d: DeskState, ix: number, scan: ScanInfo, chart: DeskChart | null) {
  const P = cv[0]; if (!P) return
  if (cv[1]) drawReadout(cv[1], d)
  const x = P.getContext('2d')!, w = P.width, h = P.height
  const c = d.candidates.length ? d.candidates[ix % d.candidates.length] : null
  bg(x, w, h, c ? 1 : 0)
  if (!c && d.status !== 'disabled' && d.status !== 'error') { idle(x, w, h); return } // an empty list: a quiet idle chart, no small print
  if (!c) {
    const msg = d.status === 'disabled' ? 'Strategy inactive' : 'Last check failed'
    x.fillStyle = INK; x.font = `600 ${Math.round(h * 0.17)}px ${F}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(msg, w / 2, h * 0.5)
    x.fillStyle = MUTED; x.font = `500 ${Math.round(h * 0.1)}px ${F}`; x.fillText(`Next check ${tm(scan.nextAt)}`, w / 2, h * 0.7); x.textAlign = 'left'
    return
  }
  // the chart fills the whole face
  if (chart && chart.bars.length > 1) candles(x, chart.bars.slice(-64), 0, 0, w, h, 0.2)
  else line(x, c.spark, 0, h * 0.22, w, h * 0.74, (chg(c) ?? 0) >= 0 ? UP : DOWN, true) // real recent closes until the candles arrive
  // the overlay: a soft dark fade behind it, ticker top left, price and change top right
  const fade = x.createLinearGradient(0, 0, 0, h * 0.26); fade.addColorStop(0, 'rgba(3,8,5,0.82)'); fade.addColorStop(1, 'rgba(3,8,5,0)')
  x.fillStyle = fade; x.fillRect(0, 0, w, h * 0.26)
  const pad = w * 0.022, base = h * 0.15
  x.textBaseline = 'alphabetic'; x.textAlign = 'left'
  x.fillStyle = INK; x.font = `700 ${Math.round(h * 0.13)}px ${F}`; x.fillText(c.symbol, pad, base)
  const symW = x.measureText(c.symbol).width
  x.fillStyle = MUTED; x.font = `600 ${Math.round(h * 0.075)}px ${F}`; x.fillText(tfShort(c.tf), pad + symW + w * 0.012, base)
  const price = c.price ?? chart?.last ?? null, ch = chart?.change ?? null
  x.textAlign = 'right'
  let rx = w - pad
  if (ch != null) { x.fillStyle = ch >= 0 ? UP : DOWN; x.font = `700 ${Math.round(h * 0.1)}px ${F}`; const t = `${ch >= 0 ? '▲' : '▼'} ${ch >= 0 ? '+' : '−'}${Math.abs(ch * 100).toFixed(2)}%`; x.fillText(t, rx, base); rx -= x.measureText(t).width + w * 0.022 }
  if (price != null) { x.fillStyle = INK; x.font = `700 ${Math.round(h * 0.12)}px ${F}`; x.fillText(price.toFixed(2), rx, base) }
  x.textAlign = 'left'
}

/**
 * v5 (?room=v5): what a desk's monitor shows for one stock (deskShow): a background tinted by the stock's tone (dark
 * green when up or flat, dark red when down), its day change large at the top right, and a filled red/green line
 * (area) chart of the day below it (round 7: no candles and no ticker on the desk monitors; the desk's tag above the
 * monitor names the stock; the big back screen keeps its candles). Tiered loosely by the desk's row (back desks: bigger
 * type; front desks: also the strategy's open P&L and "x of y up", both desk-level, fixed through the rotation).
 * The flag-off monitor (drawDesk) is unchanged.
 */
export interface DeskShowInfo { tier: 'front' | 'mid' | 'back'; pnl: number | null; up: number; held: number }
export interface ShownStock { c: Candidate; day: number | null; chart: DeskChart | null }
const V5_BG = { up: '#04110B', down: '#110607' }
function drawShown(P: HTMLCanvasElement, s: ShownStock, info: DeskShowInfo) {
  const x = P.getContext('2d')!, w = P.width, h = P.height, { c, day, chart } = s, down = day != null && Math.round(day * 10000) < 0
  x.fillStyle = down ? V5_BG.down : V5_BG.up; x.fillRect(0, 0, w, h)
  const back = info.tier === 'back', front = info.tier === 'front'
  const head = back ? 0.36 : 0.3, foot = front ? 0.16 : 0
  // the chart: a filled line (area) in the stock's tone, below the header
  const cy = h * head, ch = h * (1 - head - foot) - 4, col = down ? DOWN : UP
  line(x, chart && chart.bars.length > 1 ? chart.bars.map((b) => b.c) : c.spark, w * 0.02, cy + ch * 0.04, w * 0.96, ch * 0.92, col, true, null, '8C')
  // the header: the day change, large, at the right (bigger further back)
  const pad = w * 0.025, base = h * (back ? 0.31 : 0.255), fs = back ? 0.3 : 0.25
  x.textBaseline = 'alphabetic'
  if (day != null) {
    const z = Math.round(day * 10000) === 0
    x.textAlign = 'right'; x.fillStyle = z ? MUTED : col; x.font = `800 ${Math.round(h * fs)}px ${F}`
    x.fillText(`${z ? '' : down ? '▼ −' : '▲ +'}${Math.abs(Math.round(day * 10000) / 100).toFixed(2)}%`, w - pad, base)
  }
  // front row only: the strategy's open P&L and its "x of y up" (desk-level)
  if (front) {
    const fy = h - h * foot * 0.3
    x.fillStyle = 'rgba(3,8,5,0.7)'; x.fillRect(0, h - h * foot, w, h * foot)
    x.font = `600 ${Math.round(h * 0.085)}px ${F}`; x.textAlign = 'left'; x.fillStyle = MUTED; x.fillText('Open P&L', pad, fy)
    const lw = x.measureText('Open P&L ').width, pnl = info.pnl
    x.fillStyle = pnl == null || Math.abs(pnl) < 0.005 ? INK : pnl > 0 ? UP : DOWN
    x.fillText(pnl == null ? '—' : `${pnl >= 0 ? '+' : '−'}$${Math.abs(Math.round(pnl)).toLocaleString()}`, pad + lw, fy)
    if (info.held) { x.textAlign = 'right'; x.fillStyle = MUTED; x.fillText(`${info.up} of ${info.held} up`, w - pad, fy) }
  }
  x.textAlign = 'left'
}
let fadeCanvas: HTMLCanvasElement | null = null
/**
 * v5: draw a desk's monitor for the stock it shows now; while it cross-fades, the outgoing stock first and the incoming
 * one over it at `fade` opacity. No stock (empty list, inactive, failed): exactly as drawDesk.
 */
export function drawDeskV5(cv: HTMLCanvasElement[], d: DeskState, scan: ScanInfo, cur: ShownStock | null, prev: ShownStock | null, fade: number, info: DeskShowInfo) {
  const P = cv[0]; if (!P) return
  if (!cur) { drawDesk(cv, { ...d, candidates: [] }, 0, scan, null); return }
  if (cv[1]) drawReadout(cv[1], d)
  if (!prev || fade >= 1) { drawShown(P, cur, info); return }
  drawShown(P, prev, info)
  if (fade <= 0) return
  const o = (fadeCanvas ??= document.createElement('canvas'))
  if (o.width !== P.width || o.height !== P.height) { o.width = P.width; o.height = P.height }
  drawShown(o, cur, info)
  const x = P.getContext('2d')!; x.globalAlpha = fade; x.drawImage(o, 0, 0); x.globalAlpha = 1
}

const LED = '#5cff98', LED_HI = '#9DFFC4', LCD_F = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace'
/**
 * The slim LED/LCD readout along the bottom of a desk monitor: the strategy's name (left) and its count of potential
 * buys (right), in glowing green segments on near-black glass. Dim when the desk has nothing.
 */
export function drawReadout(R: HTMLCanvasElement, d: DeskState) {
  const x = R.getContext('2d')!, w = R.width, h = R.height
  x.fillStyle = '#010603'; x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(62,214,122,0.05)'; for (let i = 0; i < w; i += 6) x.fillRect(i, 0, 3, h) // the LCD's dot grid
  const on = d.opportunityCount > 0 && d.status !== 'disabled', col = on ? LED : 'rgba(92,255,152,0.42)'
  const name = d.name.toUpperCase(), n = String(d.opportunityCount), fs = Math.round(h * 0.7)
  x.font = `700 ${fs}px ${LCD_F}`; x.textBaseline = 'middle'
  // the count sits in a lit box at the right
  const nw = Math.max(x.measureText('00').width, x.measureText(n).width) + h * 0.7, bx = w - nw - h * 0.2
  x.fillStyle = on ? 'rgba(62,214,122,0.18)' : 'rgba(62,214,122,0.06)'; x.fillRect(bx, h * 0.12, nw, h * 0.76)
  x.shadowColor = on ? LED : 'transparent'; x.shadowBlur = h * 0.35
  x.fillStyle = on ? LED_HI : col; x.textAlign = 'center'; x.fillText(n, bx + nw / 2, h * 0.54)
  // the name (fitted to the room left of the count; letter-spaced like a segment display)
  x.fillStyle = col; x.textAlign = 'left'
  const room = bx - h * 0.6, tw = x.measureText(name).width + name.length * h * 0.06
  const k = Math.min(1, room / tw)
  x.save(); x.translate(h * 0.35, h * 0.54); x.scale(k, 1)
  let px = 0; for (const ch of name) { x.fillText(ch, px, 0); px += x.measureText(ch).width + h * 0.06 }
  x.restore(); x.shadowBlur = 0
}

/*
 * v9 (dec9e floor): 2:1 desk monitors. Each desk rotates through its strategy's charts, In Trades first, then Potential
 * Buys (the desk's list order). A chart is an open trade by default; a potential buy carries a small hollow target
 * glyph in the upper-left corner above the chart and a cool blue "potential" tint, so it never reads as a trade.
 * The tag under the monitor names the strategy (strategyCode), so the monitor shows the stock's ticker itself.
 */
export const V9_MON = { w: 1120, h: 560 } as const
const V9_BG = { up: '#04110B', down: '#110607', pot: '#061420' }
const POT = '#8FD3FF'
export const isPotential = (c: Candidate) => c.status !== 'open'
/** The potential-buy glyph: a hollow target (two rings and an open centre). */
function potGlyph(x: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  x.save(); x.strokeStyle = POT; x.lineWidth = Math.max(2, r * 0.16); x.shadowColor = 'rgba(143,211,255,0.6)'; x.shadowBlur = r * 0.5
  x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke()
  x.beginPath(); x.arc(cx, cy, r * 0.52, 0, Math.PI * 2); x.stroke()
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.beginPath(); x.moveTo(cx + dx * r * 1.05, cy + dy * r * 1.05); x.lineTo(cx + dx * r * 1.38, cy + dy * r * 1.38); x.stroke() }
  x.restore()
}
function drawShown9(P: HTMLCanvasElement, s: ShownStock) {
  const x = P.getContext('2d')!, w = P.width, h = P.height, { c, day, chart } = s, down = day != null && Math.round(day * 10000) < 0
  const pot = isPotential(c)
  x.fillStyle = pot ? V9_BG.pot : down ? V9_BG.down : V9_BG.up; x.fillRect(0, 0, w, h)
  if (pot) { x.strokeStyle = 'rgba(143,211,255,0.35)'; x.lineWidth = Math.max(3, h * 0.008); x.setLineDash([h * 0.04, h * 0.03]); x.strokeRect(h * 0.012, h * 0.012, w - h * 0.024, h * 0.976 - h * 0.012); x.setLineDash([]) }
  const head = 0.27, col = down ? DOWN : UP
  const cy = h * head, ch = h * (1 - head) - h * 0.05
  line(x, chart && chart.bars.length > 1 ? chart.bars.map((b) => b.c) : c.spark, w * 0.03, cy + ch * 0.04, w * 0.94, ch * 0.92, col, true, pot ? c.firstPrice : null, pot ? '55' : '8C')
  if (!pot) entryMark9(x, s, w * 0.03, cy + ch * 0.04, w * 0.94, ch * 0.92)
  const pad = w * 0.03, base = h * 0.2
  x.textBaseline = 'alphabetic'
  // right side first (day change, then price if it fits), then the left side fitted into what is left
  x.textAlign = 'right'
  let rx = w - pad
  if (day != null) {
    const z = Math.round(day * 10000) === 0
    x.fillStyle = z ? MUTED : col; x.font = `800 ${Math.round(h * 0.13)}px ${F}`
    const t = `${z ? '' : down ? '▼ −' : '▲ +'}${Math.abs(Math.round(day * 10000) / 100).toFixed(2)}%`
    x.fillText(t, rx, base); rx -= x.measureText(t).width + w * 0.025
  }
  let lx = pad
  if (pot) { const r = h * 0.07; potGlyph(x, lx + r * 1.4, base - h * 0.055, r); lx += r * 3.1 }
  x.font = `800 ${Math.round(h * 0.16)}px ${F}`
  const symW = x.measureText(c.symbol).width
  x.font = `700 ${Math.round(h * 0.07)}px ${F}`
  const tf = tfShort(c.tf), tfW = x.measureText(tf).width
  const price = c.price ?? chart?.last ?? null
  x.font = `700 ${Math.round(h * 0.1)}px ${F}`
  const pt = price != null ? price.toFixed(2) : '', pW = pt ? x.measureText(pt).width : 0
  const leftEnd = lx + symW + w * 0.012 + tfW
  if (pt && leftEnd + w * 0.03 + pW <= rx) { x.fillStyle = INK; x.fillText(pt, rx, base) }
  x.textAlign = 'left'
  const room = Math.max(10, rx - lx - w * 0.02), k = Math.min(1, room / (symW + w * 0.012 + tfW))
  x.save(); x.translate(lx, base); x.scale(k, 1)
  x.fillStyle = pot ? '#DDF1FF' : INK; x.font = `800 ${Math.round(h * 0.16)}px ${F}`; x.fillText(c.symbol, 0, 0)
  x.fillStyle = pot ? POT : MUTED; x.font = `700 ${Math.round(h * 0.07)}px ${F}`; x.fillText(tf, symW + w * 0.012, 0)
  x.restore()
  if (!pot) pnlUnder9(x, c, lx, w, h)

}
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** v9 in-trade monitors (t2919u): the position's gain/loss since entry, bold % then smaller $ P&L, under the ticker. */
function pnlUnder9(x: CanvasRenderingContext2D, c: Candidate, lx: number, w: number, h: number) {
  const entry = c.firstPrice
  if (!fin(entry) || !entry || !fin(c.price)) return
  const pct = c.price / entry - 1, r = Math.round(pct * 1000) / 10
  const col = r === 0 ? INK : r > 0 ? UP : DOWN
  const t1 = `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}%`
  const usd = fin(c.pnl) ? `${c.pnl > 0.005 ? '+' : c.pnl < -0.005 ? '−' : ''}$${Math.abs(c.pnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''
  const p1 = Math.round(h * 0.078), p2 = Math.round(h * 0.056), by = h * 0.305
  x.font = `800 ${p1}px ${F}`; const w1 = x.measureText(t1).width
  x.font = `600 ${p2}px ${F}`; const w2 = usd ? x.measureText(usd).width : 0
  const padx = h * 0.03, gap = usd ? h * 0.035 : 0, bw = w1 + gap + w2 + padx * 2, bh = h * 0.105
  x.fillStyle = 'rgba(2,10,6,0.62)'; x.beginPath(); x.roundRect(lx, by - p1 * 0.82 - bh * 0.12, bw, bh, bh * 0.22); x.fill()
  x.textAlign = 'left'; x.textBaseline = 'alphabetic'
  x.fillStyle = col; x.font = `800 ${p1}px ${F}`; x.fillText(t1, lx + padx, by)
  if (usd) { x.font = `600 ${p2}px ${F}`; x.globalAlpha = 0.92; x.fillText(usd, lx + padx + w1 + gap, by); x.globalAlpha = 1 }
}
/** v9 in-trade monitors (t2920u): faint dashed horizontal line at the entry price (only if inside the chart's own
 *  y-range) and a small dot where the entry was made (only if the entry day is inside the chart window). No vertical line. */
function entryMark9(x: CanvasRenderingContext2D, s: ShownStock, X: number, Y: number, w: number, h: number) {
  const { c, chart } = s, entry = c.firstPrice
  if (!fin(entry) || !entry) return
  const bars = chart && chart.bars.length > 1 ? chart.bars.filter((b) => isFinite(b.c)) : []
  const v = bars.length > 1 ? bars.map((b) => b.c) : c.spark.filter((a) => isFinite(a))
  if (v.length < 2) return
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1
  const px = (i: number) => X + (i / (v.length - 1)) * w, py = (a: number) => Y + h - ((a - lo) / sp) * h
  if (entry >= lo && entry <= hi) {
    x.save(); x.setLineDash([h * 0.035, h * 0.03]); x.strokeStyle = 'rgba(237,245,239,0.34)'; x.lineWidth = Math.max(1.5, h * 0.007)
    x.beginPath(); x.moveTo(X, py(entry)); x.lineTo(X + w, py(entry)); x.stroke(); x.restore()
  }
  if (bars.length !== v.length || !fin(c.entryAt) || !bars[0].d) return
  const ed = etParts(c.entryAt).date
  if (ed < bars[0].d!) return
  let i = bars.findIndex((b) => b.d != null && b.d >= ed)
  if (i < 0) i = bars.length - 1
  const cx = px(i), cy = py(entry), r = Math.max(3.5, h * 0.028)
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fillStyle = '#F4FBF6'; x.fill()
  x.lineWidth = Math.max(1.5, r * 0.45); x.strokeStyle = 'rgba(2,10,6,0.85)'; x.stroke(); x.restore()
}
let fade9: HTMLCanvasElement | null = null
/** v9: a desk monitor for the stock it shows now (cross-fading from the previous one). No stock: exactly as drawDesk. */
export function drawDeskV9(P: HTMLCanvasElement, d: DeskState | null, scan: ScanInfo, cur: ShownStock | null, prev: ShownStock | null, fade: number) {
  if (!d || !cur) { drawDesk([P], d ? { ...d, candidates: [] } : { strategyId: '', name: '', long: '', tf: 'daily', status: 'idle', opportunityCount: 0, candidates: [], open: 0, lastUpdatedAt: null }, 0, scan, null); return }
  if (!prev || fade >= 1) { drawShown9(P, cur); return }
  drawShown9(P, prev)
  if (fade <= 0) return
  const o = (fade9 ??= mkCanvas() as HTMLCanvasElement) // a <canvas> on the page, an OffscreenCanvas in the floor worker
  if (o.width !== P.width || o.height !== P.height) { o.width = P.width; o.height = P.height }
  drawShown9(o, cur)
  const x = P.getContext('2d')!; x.globalAlpha = fade; x.drawImage(o, 0, 0); x.globalAlpha = 1
}
