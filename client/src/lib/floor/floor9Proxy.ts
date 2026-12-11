/**
 * The page's side of the v9 floor worker (Dec 11). It looks like FloorScene9 to TradingFloor: the same calls, but each
 * one becomes a message to floor9.worker.ts, which renders on the canvas this proxy hands over. The overlay positions
 * (project) are computed here from the same manifest and camera (Cam9), so the HTML wall, side screens, tags and
 * monitor hit areas line up exactly as before. Data crosses as plain JSON copies (Vue proxies cannot be posted).
 *
 * Messages to the worker: init {canvas, w, h, dpr, reduced, base}, size, ticker {items}, desks {ids}, paint {id, d, scan,
 * cur, prev, fade}, lit, flash, trade, start, stop, render, dispose. From the worker: ready {man}, error, lost, stats.
 */
import type { TickerItems } from './ticker'
import type { DeskState, ScanInfo } from './desks'
import type { ShownStock } from './monitors'
import type { DeskBoard } from './board'
import { Cam9, ROOMS, roomFromUrl, slotsFor, type Manifest9, type Projected9 } from './scene9'
import { perfNote } from '../live/perf'

const plain = <T>(x: T): T => (x == null ? x : JSON.parse(JSON.stringify(x)))

export class Floor9Proxy {
  /** OffscreenCanvas with WebGL in a module worker; `?floorWorker=0` keeps the floor on the page. */
  static supported() {
    try {
      if (new URLSearchParams(location.search).get('floorWorker') === '0') return false
      return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype
    } catch { return false }
  }
  readonly renderer: { domElement: HTMLCanvasElement; info: { render: { calls: number; triangles: number } }; getPixelRatio: () => number }
  readonly ready: Promise<void>
  frames = 0
  lite = false
  onFrame: (() => void) | null = null
  private worker: Worker
  private view = new Cam9()
  private slotOf = new Map<string, number>()
  private room = roomFromUrl()
  private canvas: HTMLCanvasElement
  private ratio = 1

  constructor(host: HTMLElement, reduced: boolean) {
    const canvas = (this.canvas = document.createElement('canvas'))
    canvas.style.display = 'block'
    host.appendChild(canvas)
    this.renderer = { domElement: canvas, info: { render: { calls: 0, triangles: 0 } }, getPixelRatio: () => this.ratio }
    const off = canvas.transferControlToOffscreen()
    this.worker = new Worker(new URL('./floor9.worker.ts', import.meta.url), { type: 'module' })
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    this.view.setSize(w, h)
    this.ready = new Promise<void>((resolve, reject) => {
      this.worker.onmessage = (e: MessageEvent) => {
        const m = e.data
        if (m.t === 'ready') { this.view.setManifest(m.man as Manifest9); resolve() }
        else if (m.t === 'error') reject(new Error(m.msg))
        else if (m.t === 'lost') canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
        else if (m.t === 'stats') {
          this.frames = m.frames; this.lite = m.lite; this.ratio = m.ratio
          this.renderer.info.render = { calls: m.calls, triangles: m.triangles }
          perfNote('floor', `worker ${m.fps} fps, ${m.stallsNew} stalls/s (${m.stalls} total), ${m.px} px, ratio ${(+m.ratio).toFixed(2)}${m.lite ? ', lite' : ''}`)
        }
      }
      this.worker.onerror = (e) => reject(new Error(e.message || 'floor worker failed'))
    })
    this.worker.postMessage({ t: 'init', canvas: off, w, h, dpr: window.devicePixelRatio || 1, reduced, room: this.room, base: new URL(import.meta.env.BASE_URL ?? '/', location.href).href }, [off])
  }
  private post(m: unknown) { this.worker.postMessage(m) }

  private lit = new Map<string, number>()
  setDesks(ids: string[]) { this.slotOf = slotsFor(ids, ROOMS[this.room].order); this.post({ t: 'desks', ids: [...ids] }) }
  /** The worker draws the monitors itself (drawDesk); nothing to paint on the page. */
  deskCanvases(_id: string): HTMLCanvasElement[] { return [] }
  drawDesk(id: string, d: DeskState | null, scan: ScanInfo, cur: ShownStock | null, prev: ShownStock | null, fade: number) {
    if (!this.slotOf.has(id)) return
    this.post({ t: 'paint', id, d: plain(d), scan: plain(scan), cur: plain(cur), prev: plain(prev), fade })
  }
  drawBoard(id: string, b: DeskBoard) { if (this.slotOf.has(id)) this.post({ t: 'board', id, b: plain(b) }) }
  markScreens(_id: string) { /* drawDesk marks its own monitor */ }
  setDeskLit(id: string, v: number) { if (this.lit.get(id) === v) return; this.lit.set(id, v); this.post({ t: 'lit', id, v }) }
  flashDesk(id: string) { this.post({ t: 'flash', id }) }
  tradeDesk(id: string) { this.post({ t: 'trade', id }) }
  setTicker(items: TickerItems) { this.post({ t: 'ticker', items: plain(items) }) }
  setDeskGlow(_k: Record<string, number>) { /* the plate carries the desk lighting */ }
  setDeskTones(_t: unknown) { /* the monitor's own colours carry the tone */ }
  setSkyline(_v: unknown) {}
  setTowers(_v: unknown) {}
  setRoomDay(_v: number) {}
  setInset(_v: number) {}

  setSize(w: number, h: number) {
    this.view.setSize(w, h)
    this.canvas.style.width = Math.max(1, w) + 'px'; this.canvas.style.height = Math.max(1, h) + 'px'
    this.post({ t: 'size', w, h, dpr: window.devicePixelRatio || 1 })
  }
  project(): Projected9 { return this.view.project(this.slotOf) }
  start() { this.post({ t: 'start' }) }
  stop() { this.post({ t: 'stop' }) }
  renderOnce() { this.post({ t: 'render' }) }
  dispose() { this.post({ t: 'dispose' }); setTimeout(() => this.worker.terminate(), 200); this.canvas.remove() }
}
