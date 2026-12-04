/**
 * Desk monitor screens (2D canvas, mapped onto the 3D monitors): the stock this strategy is looking at now as a
 * full-bleed chart with a small ticker/price overlay. Failed and inactive desks say so plainly; empty ones idle.
 */
import type { Candidate, DeskState, ScanInfo } from './desks'
import { tfShort } from './desks'

const F = 'Inter, ui-sans-serif, system-ui, sans-serif'
const UP = '#3ED67A', DOWN = '#E8858F', INK = '#EDF5EF', MUTED = '#8FA396'
const tm = (t: number | null) => (t == null ? '—' : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))

function bg(x: CanvasRenderingContext2D, w: number, h: number, tint = 0) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, tint ? '#0c1d13' : '#0b1510'); g.addColorStop(1, '#030705')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
}
function line(x: CanvasRenderingContext2D, v: number[], X: number, Y: number, w: number, h: number, col: string, fill = true, level?: number | null) {
  const s = v.filter((a) => isFinite(a))
  if (s.length < 2) { x.fillStyle = MUTED; x.font = `500 ${Math.round(h * 0.14)}px ${F}`; x.fillText('chart unavailable', X, Y + h / 2); return }
  const lo = Math.min(...s, level ?? Infinity), hi = Math.max(...s, level ?? -Infinity), sp = hi - lo || 1
  const px = (i: number) => X + (i / (s.length - 1)) * w, py = (a: number) => Y + h - ((a - lo) / sp) * h
  if (level != null) { x.setLineDash([8, 7]); x.strokeStyle = 'rgba(237,245,239,0.35)'; x.lineWidth = 2; x.beginPath(); x.moveTo(X, py(level)); x.lineTo(X + w, py(level)); x.stroke(); x.setLineDash([]) }
  x.beginPath(); s.forEach((a, i) => (i ? x.lineTo(px(i), py(a)) : x.moveTo(px(i), py(a))))
  if (fill) { x.save(); x.lineTo(X + w, Y + h); x.lineTo(X, Y + h); x.closePath(); const g = x.createLinearGradient(0, Y, 0, Y + h); g.addColorStop(0, col + '55'); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fill(); x.restore(); x.beginPath(); s.forEach((a, i) => (i ? x.lineTo(px(i), py(a)) : x.moveTo(px(i), py(a)))) }
  x.strokeStyle = col; x.lineWidth = Math.max(2, h * 0.018); x.lineJoin = 'round'; x.stroke()
}
const chg = (c: Candidate) => (c.price != null && c.firstPrice ? c.price / c.firstPrice - 1 : null)

export interface Bar { o: number; h: number; l: number; c: number; v?: number }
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
