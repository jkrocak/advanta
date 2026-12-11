/**
 * The v9 floor in a worker (Dec 11). The page hands over its canvas (OffscreenCanvas) and sends data messages; this
 * thread owns the render loop: the plate, the ticker ring and the 12 desk monitors (drawn here too). Nothing the page
 * does (Vue renders, data loads, timers) can stall it. Messages are listed in floor9Proxy.ts. Presentation only.
 */
import { FloorScene9 } from './scene9'
import { drawDeskV9 } from './monitors'
import { drawBoard9 } from './boardDraw'

let s: FloorScene9 | null = null
let statT: ReturnType<typeof setInterval> | undefined
const post = (m: unknown) => (self as unknown as Worker).postMessage(m)

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  if (m.t === 'init') {
    try {
      s = new FloorScene9(m.canvas as OffscreenCanvas, !!m.reduced, { base: m.base, dpr: m.dpr, room: m.room })
      s.onLost = () => post({ t: 'lost' })
      s.setSize(m.w, m.h, m.dpr)
      await s.ready
      post({ t: 'ready', man: s.manifest })
      let f0 = 0, st0 = 0
      statT = setInterval(() => { if (!s) return; const x = s.stats(); post({ t: 'stats', ...x, fps: x.frames - f0, stallsNew: x.stalls - st0 }); f0 = x.frames; st0 = x.stalls }, 1000)
    } catch (err) { post({ t: 'error', msg: String((err as Error)?.message ?? err) }) }
    return
  }
  if (!s) return
  switch (m.t) {
    case 'size': s.setSize(m.w, m.h, m.dpr); break
    case 'ticker': s.setTicker(m.items); break
    case 'desks': s.setDesks(m.ids); break
    case 'paint': { const cv = s.deskCanvases(m.id)[0]; if (cv) { drawDeskV9(cv, m.d, m.scan, m.cur, m.prev, m.fade); s.markScreens(m.id) } break }
    case 'board': { const cv = s.deskCanvases(m.id)[0]; if (cv) { drawBoard9(cv, m.b); s.markScreens(m.id) } break }
    case 'lit': s.setDeskLit(m.id, m.v); break
    case 'flash': s.flashDesk(m.id); break
    case 'trade': s.tradeDesk(m.id); break
    case 'start': s.start(); break
    case 'stop': s.stop(); break
    case 'render': s.renderOnce(); break
    case 'dispose': clearInterval(statT); s.dispose(); s = null; break
  }
}
