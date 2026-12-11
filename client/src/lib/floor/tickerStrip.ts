/**
 * The v9 ceiling ticker strip (Dec 9, Jeremy t2914u). One canvas per ring face, undistorted type (the strip's pixel
 * density matches the ring's: `vw` canvas px = one trip round the ring at the canvas height), items laid end to end
 * with their gap included so the strip tiles seamlessly; the canvas is `vw / n` wide (n whole copies fit the ring, so
 * there is no seam on the drum). Item = symbol (bold, tone colour) + headline + source/time (muted). Pure drawing.
 */
import type { TickerItem, TickerTone } from './ticker'
import { ctx2d, mkCanvas } from './canvas'

const COL: Record<TickerTone, { sym: string; ink: string; glow: string }> = {
  up: { sym: '#5cff98', ink: '#e4fff0', glow: 'rgba(92,255,152,0.5)' },
  down: { sym: '#ff8a8a', ink: '#ffe6e6', glow: 'rgba(255,90,90,0.45)' },
  flat: { sym: '#b4cbbd', ink: '#e8f0ea', glow: 'rgba(0,0,0,0)' },
}
const FONT = 'Inter, system-ui, sans-serif'
/** `slice`: draw only part i of n (left to right) so a hidden strip can be drawn over several frames; the layout is the same for every slice. */
export interface StripOpts { H: number; vw: number; maxW: number; inside: boolean; slice?: { i: number; n: number } }

let probeCtx: CanvasRenderingContext2D | null = null
/** Returns the strip width and `used` = how many of `items` fit on one lap (from the front of the list). */
export function drawStrip(c: HTMLCanvasElement, items: TickerItem[], o: StripOpts): { W: number; used: number } {
  const { H, vw, inside } = o
  const S = Math.round(H * (inside ? 0.46 : 0.42)), gap = H * 0.95
  const fSym = `800 ${S}px ${FONT}`, fTxt = `600 ${S}px ${FONT}`, fSrc = `500 ${Math.round(S * 0.62)}px ${FONT}`
  const probe = (probeCtx ??= ctx2d(mkCanvas())) // works on the page and in the floor worker
  const w = (f: string, t: string) => { probe.font = f; return t ? probe.measureText(t).width : 0 }
  const space = S * 0.34
  const parts = items.map((it) => {
    const a = w(fSym, it.sym ?? ''), b = w(fTxt, it.text), s = w(fSrc, it.src ?? '')
    return { a, b, s, width: a + (a && b ? space : 0) + b + (s ? space * 1.4 + s : 0) }
  })
  let list = items.slice(), pw = parts.slice()
  const nMin = Math.max(1, Math.ceil(vw / o.maxW))
  const tot = () => pw.reduce((t, p) => t + p.width + gap, 0)
  while (list.length > 1 && tot() > vw / nMin) { list = list.slice(0, -1); pw = pw.slice(0, -1) }
  const total = tot()
  const n = list.length ? Math.max(nMin, Math.floor(vw / total)) : nMin
  const W = Math.round(vw / n)
  const sl = o.slice
  if ((!sl || sl.i === 0) && (c.width !== W || c.height !== H)) { c.width = W; c.height = H }
  const x = c.getContext('2d')!
  const x0 = sl ? Math.floor((W * sl.i) / sl.n) : 0, x1 = sl ? Math.ceil((W * (sl.i + 1)) / sl.n) : W
  x.save(); x.beginPath(); x.rect(x0, 0, x1 - x0, H); x.clip()
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#06100b'); bg.addColorStop(0.5, '#0a1610'); bg.addColorStop(1, '#06100b')
  x.fillStyle = bg; x.fillRect(x0, 0, x1 - x0, H)
  x.fillStyle = '#5cff98'; x.shadowColor = 'rgba(92,255,152,0.8)'; x.shadowBlur = 6; x.fillRect(x0 - 8, 0, x1 - x0 + 16, 4); x.fillRect(x0 - 8, H - 4, x1 - x0 + 16, 4)
  x.shadowBlur = 0
  if (!list.length) { x.restore(); return { W, used: 0 } }
  const extra = Math.max(0, W - total) / list.length
  x.textBaseline = 'middle'; x.textAlign = 'left'
  let px = 0
  const cy = H / 2 + 2
  const pad = H * 0.2 // glow reach: an item just outside the slice still bleeds into it
  list.forEach((it, i) => {
    const col = COL[it.tone], p = pw[i]
    const span = p.width + gap + extra
    if (px + span < x0 - pad || px > x1 + pad) { // outside this slice: only the separator dots (cheap)
      x.fillStyle = 'rgba(141,255,184,0.4)'
      for (const dx of [px + span, px + span - W]) { x.beginPath(); x.arc(dx, cy, H * 0.04, 0, Math.PI * 2); x.fill() }
      px += span; return
    }
    let cx = px + (gap + extra) / 2
    if (it.sym) {
      x.font = fSym; x.fillStyle = col.sym; x.shadowColor = col.glow; x.shadowBlur = inside ? 4 : 8
      x.fillText(it.sym, cx, cy); cx += p.a + space
    }
    x.font = fTxt; x.fillStyle = col.ink; x.shadowColor = col.glow; x.shadowBlur = inside ? 3 : 6
    x.fillText(it.text, cx, cy); cx += p.b
    if (it.src) { x.font = fSrc; x.fillStyle = 'rgba(190,210,198,0.72)'; x.shadowBlur = 0; x.fillText(it.src, cx + space * 1.4, cy + 1) }
    x.shadowBlur = 0
    x.fillStyle = 'rgba(141,255,184,0.4)'
    for (const dx of [px + p.width + gap + extra, px + p.width + gap + extra - W]) { x.beginPath(); x.arc(dx, cy, H * 0.04, 0, Math.PI * 2); x.fill() }
    px += p.width + gap + extra
  })
  x.restore()
  return { W, used: list.length }
}
