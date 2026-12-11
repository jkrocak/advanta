/**
 * v9 desk scoreboard drawing (Dec 11): the desk as a trader at work, shown between its stocks. Strategy name and state
 * on top, one big number (open P&L while it holds trades, else its closed net), won–lost on the right, a faint
 * cumulative P&L line behind, and the latest action along the bottom. Few, large elements: the monitor is small on
 * screen. Same colours and type as the stock monitors (monitors.ts). Works on a <canvas> or an OffscreenCanvas.
 */
import type { BoardTone, DeskBoard } from './board'

const F = 'Inter, ui-sans-serif, system-ui, sans-serif'
const UP = '#3ED67A', DOWN = '#E8858F', INK = '#EDF5EF', MUTED = '#8FA396', AMBER = '#FCD34D'
const toneCol = (t: BoardTone) => (t === 'up' ? UP : t === 'down' ? DOWN : t === 'warn' ? AMBER : MUTED)
const usd = (v: number) => `${v > 0.005 ? '+' : v < -0.005 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2, maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 })}`

function fitText(x: CanvasRenderingContext2D, t: string, X: number, Y: number, maxW: number) {
  const w = x.measureText(t).width, k = Math.min(1, maxW / Math.max(1, w))
  x.save(); x.translate(X, Y); x.scale(k, 1); x.fillText(t, 0, 0); x.restore()
}

/**
 * Dec 11 (second pass): three large lines only, because the monitor is ~200 px wide on screen and tilted: the name, one big
 * number with won–lost beside it, and the latest action. The desk's state is the colour of the left edge bar (green
 * making money, rose losing, amber a failed check or pause, grey quiet) and of the action line.
 */
export function drawBoard9(P: HTMLCanvasElement, b: DeskBoard, _now = Date.now()) {
  const x = P.getContext('2d')!, w = P.width, h = P.height
  const bar = w * 0.03, pad = bar + w * 0.035, right = w - w * 0.04
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#081A10'); g.addColorStop(1, '#040C07')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.fillStyle = toneCol(b.stateTone === 'flat' && b.open.n ? 'up' : b.stateTone); x.fillRect(0, 0, bar, h)
  x.textBaseline = 'alphabetic'; x.textAlign = 'left'
  // 1: the name
  x.fillStyle = INK; x.font = `800 ${Math.round(h * 0.2)}px ${F}`; fitText(x, b.name, pad, h * 0.26, right - pad)
  // 2: the big number (open P&L, else closed net, else the state in words) and won–lost on the right
  const hasOpen = b.open.n > 0 && b.open.pnl != null
  const big = hasOpen ? b.open.pnl! : b.closed.n ? b.closed.net : null
  let wl = 0
  if (b.closed.n) { x.font = `800 ${Math.round(h * 0.24)}px ${F}`; x.fillStyle = MUTED; x.textAlign = 'right'; const t = `${b.closed.won}–${b.closed.lost}`; x.fillText(t, right, h * 0.6); wl = x.measureText(t).width + w * 0.05; x.textAlign = 'left' }
  x.font = `800 ${Math.round(h * 0.3)}px ${F}`
  if (big != null) { x.fillStyle = big > 0.005 ? UP : big < -0.005 ? DOWN : INK; fitText(x, usd(big), pad, h * 0.62, right - pad - wl) }
  else { x.fillStyle = MUTED; x.font = `700 ${Math.round(h * 0.2)}px ${F}`; fitText(x, b.state, pad, h * 0.58, right - pad - wl) }
  // 3: the latest action (else the state)
  x.fillStyle = 'rgba(2,10,6,0.72)'; x.fillRect(bar, h * 0.72, w - bar, h * 0.28)
  const line = b.last ? b.last.text : b.state, tone: BoardTone = b.last ? b.last.tone : b.stateTone
  x.fillStyle = tone === 'flat' ? '#C9D6CD' : toneCol(tone); x.font = `700 ${Math.round(h * 0.17)}px ${F}`
  fitText(x, line, pad, h * 0.92, right - pad)
}
