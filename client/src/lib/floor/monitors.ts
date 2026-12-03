/**
 * Desk monitor screens (2D canvas, mapped onto the 3D monitors): big type so a large TV can read them from the room.
 * Primary = the stock this strategy is looking at now (chart, price, move since it was flagged); left = its
 * conditions; right = the strategy's watch list with the current one highlighted. Empty, failed and inactive desks
 * say so plainly.
 */
import type { Candidate, DeskState, ScanInfo } from './desks'
import { tfShort } from './desks'

const F = 'Inter, ui-sans-serif, system-ui, sans-serif'
const UP = '#3ED67A', DOWN = '#E8858F', INK = '#EDF5EF', MUTED = '#8FA396'
const tm = (t: number | null) => (t == null ? '—' : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))

function bg(x: CanvasRenderingContext2D, w: number, h: number, tint = 0) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, tint ? '#0e2016' : '#0b1510'); g.addColorStop(1, '#050a07')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.strokeStyle = 'rgba(62,214,122,0.18)'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2)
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
function wrap(x: CanvasRenderingContext2D, text: string, X: number, Y: number, w: number, lh: number, max: number) {
  const words = text.split(/\s+/); let ln = '', n = 0
  for (const wd of words) { const t = ln ? ln + ' ' + wd : wd; if (x.measureText(t).width > w && ln) { x.fillText(n === max - 1 ? ln + '…' : ln, X, Y + n * lh); n++; ln = wd; if (n >= max) return } else ln = t }
  if (ln && n < max) x.fillText(ln, X, Y + n * lh)
}
const chg = (c: Candidate) => (c.price != null && c.firstPrice ? c.price / c.firstPrice - 1 : null)

export function drawDesk(cv: HTMLCanvasElement[], d: DeskState, ix: number, scan: ScanInfo) {
  const [L, P, R] = cv
  const c = d.candidates.length ? d.candidates[ix % d.candidates.length] : null
  // primary
  { const x = P.getContext('2d')!, w = P.width, h = P.height; bg(x, w, h, c ? 1 : 0)
    if (c) {
      const ch = chg(c), col = (ch ?? 0) >= 0 ? UP : DOWN
      x.fillStyle = INK; x.font = `700 ${Math.round(h * 0.17)}px ${F}`; x.textBaseline = 'top'; x.fillText(c.symbol, w * 0.05, h * 0.06)
      const sw = x.measureText(c.symbol).width
      x.font = `600 ${Math.round(h * 0.075)}px ${F}`; x.fillStyle = MUTED; x.fillText(tfShort(c.tf), w * 0.05 + sw + 14, h * 0.13)
      x.textAlign = 'right'; x.fillStyle = INK; x.font = `600 ${Math.round(h * 0.12)}px ${F}`; x.fillText(c.price != null ? c.price.toFixed(2) : '—', w * 0.95, h * 0.06)
      if (ch != null) { x.fillStyle = col; x.font = `600 ${Math.round(h * 0.085)}px ${F}`; x.fillText(`${ch >= 0 ? '+' : '−'}${Math.abs(ch * 100).toFixed(1)}% since flagged`, w * 0.95, h * 0.2) }
      x.textAlign = 'left'
      line(x, c.price != null ? [...c.spark, c.price] : c.spark, w * 0.05, h * 0.36, w * 0.9, h * 0.44, col, true, c.firstPrice)
      x.fillStyle = MUTED; x.font = `500 ${Math.round(h * 0.07)}px ${F}`; x.fillText(`${d.name} · ${ix % d.candidates.length + 1} of ${d.candidates.length}`, w * 0.05, h * 0.86)
    } else {
      x.textBaseline = 'top'; x.fillStyle = INK; x.font = `700 ${Math.round(h * 0.13)}px ${F}`; x.fillText(d.name, w * 0.06, h * 0.1)
      x.fillStyle = d.status === 'error' ? DOWN : MUTED; x.font = `500 ${Math.round(h * 0.085)}px ${F}`
      const msg = d.status === 'disabled' ? `${tfShort(d.tf)} rung inactive` : d.status === 'error' ? 'Watch step failed · last known list' : 'No candidates right now'
      x.fillText(msg, w * 0.06, h * 0.34)
      x.fillStyle = MUTED; x.fillText(`Last check ${tm(scan.lastAt)}${scan.checked ? ` · ${scan.checked} checked` : ''}`, w * 0.06, h * 0.5)
      x.fillText(scan.marketOpen ? `Next check ${tm(scan.nextAt)}` : 'Market closed', w * 0.06, h * 0.64)
    }
  }
  // left: conditions
  { const x = L.getContext('2d')!, w = L.width, h = L.height; bg(x, w, h); x.textBaseline = 'top'
    x.fillStyle = MUTED; x.font = `600 ${Math.round(h * 0.085)}px ${F}`; x.fillText('CONDITIONS', w * 0.07, h * 0.08)
    if (c) {
      x.fillStyle = c.of && c.met >= c.of ? UP : INK; x.font = `700 ${Math.round(h * 0.2)}px ${F}`; x.fillText(`${c.met} / ${c.of}`, w * 0.07, h * 0.21)
      const bw = w * 0.86, by = h * 0.47; x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(w * 0.07, by, bw, h * 0.04); x.fillStyle = UP; x.fillRect(w * 0.07, by, bw * (c.of ? c.met / c.of : 0), h * 0.04)
      x.fillStyle = INK; x.font = `500 ${Math.round(h * 0.075)}px ${F}`; wrap(x, c.trigger || (c.status === 'confirmed' ? 'Confirmed at the bar close' : 'Likely: met at the last check'), w * 0.07, h * 0.58, w * 0.86, h * 0.1, 4)
    } else { x.fillStyle = MUTED; x.font = `500 ${Math.round(h * 0.08)}px ${F}`; wrap(x, d.long || d.name, w * 0.07, h * 0.24, w * 0.86, h * 0.11, 5) }
  }
  // right: watch list
  { const x = R.getContext('2d')!, w = R.width, h = R.height; bg(x, w, h); x.textBaseline = 'top'
    x.fillStyle = MUTED; x.font = `600 ${Math.round(h * 0.085)}px ${F}`; x.fillText(`WATCH LIST · ${d.opportunityCount}`, w * 0.07, h * 0.08)
    const n = d.candidates.length, rows = Math.min(5, n), start = n > 5 ? Math.max(0, Math.min(n - 5, (ix % n) - 2)) : 0
    for (let k = 0; k < rows; k++) {
      const j = start + k, cc = d.candidates[j], y = h * (0.22 + k * 0.145), on = j === ix % n
      if (on) { x.fillStyle = 'rgba(62,214,122,0.16)'; x.fillRect(w * 0.04, y - h * 0.015, w * 0.92, h * 0.13) }
      x.fillStyle = on ? INK : '#C9D6CD'; x.font = `${on ? 700 : 600} ${Math.round(h * 0.085)}px ${F}`; x.fillText(cc.symbol, w * 0.07, y)
      const ch = chg(cc); line(x, cc.spark, w * 0.42, y, w * 0.3, h * 0.09, (ch ?? 0) >= 0 ? UP : DOWN, false)
      x.textAlign = 'right'; x.fillStyle = MUTED; x.font = `500 ${Math.round(h * 0.07)}px ${F}`; x.fillText(`${cc.met}/${cc.of}`, w * 0.93, y + h * 0.01); x.textAlign = 'left'
    }
    if (!n) { x.fillStyle = MUTED; x.font = `500 ${Math.round(h * 0.08)}px ${F}`; x.fillText('Nothing on the list', w * 0.07, h * 0.3) }
    x.fillStyle = scan.ok && !scan.stale ? MUTED : DOWN; x.font = `500 ${Math.round(h * 0.065)}px ${F}`
    x.fillText(!scan.ok ? 'Last watch step failed' : scan.stale ? `Delayed · as of ${tm(scan.lastAt)}` : `Latest list · ${tm(scan.lastAt)}`, w * 0.07, h * 0.88)
  }
}
