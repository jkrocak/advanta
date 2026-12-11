/**
 * Frame-stall diagnostics for the live floor (Dec 11). Off unless the URL has `?perf`. Labeled work is timed with
 * perfTime(); the 3D loop calls perfFrame() once per frame. A frame that took over STALL_MS is recorded with the labels
 * that ran since the previous frame; the rest of the gap is "other" (layout, style, GC, CSS). A small fixed panel shows
 * fps and the latest stalls, drawn with plain DOM every 500 ms so it does not add Vue work. Display only.
 */
export const perfOn = typeof location !== 'undefined' && new URLSearchParams(location.search).has('perf')

const STALL_MS = 45
const since = new Map<string, number>()
const stalls: { at: number; gap: number; parts: [string, number][]; ev: string[] }[] = []
const events: { t: number; label: string }[] = []
/** A marker (data load, chart batch, ticker swap, wall change, page turn): a stall lists the markers just before it. */
export function perfEvent(label: string) { if (!perfOn) return; events.push({ t: performance.now(), label }); if (events.length > 40) events.shift() }
const totals = new Map<string, { n: number; ms: number }>()
let count = 0, frames = 0, frameT0 = 0, fps = 0, el: HTMLDivElement | null = null, t0 = 0

export function perfAdd(label: string, ms: number) {
  if (!perfOn) return
  since.set(label, (since.get(label) ?? 0) + ms)
}
export function perfTime<T>(label: string, fn: () => T): T {
  if (!perfOn) return fn()
  const t = performance.now()
  try { return fn() } finally { perfAdd(label, performance.now() - t) }
}
/** Called by the 3D loop at the start of each frame with the gap since the previous frame (ms). */
export function perfFrame(gap: number) {
  if (!perfOn) return
  const now = performance.now()
  if (!t0) { t0 = now; frameT0 = now }
  frames++
  if (now - frameT0 >= 1000) { fps = Math.round((frames * 1000) / (now - frameT0)); frames = 0; frameT0 = now }
  if (gap > STALL_MS && now - t0 > 3000) {
    const parts = [...since].sort((a, b) => b[1] - a[1])
    const known = parts.reduce((s, p) => s + p[1], 0)
    parts.push(['other', Math.max(0, gap - known)])
    const ev = events.filter((e) => e.t >= now - gap - 400).map((e) => e.label)
    stalls.unshift({ at: now, gap, parts, ev }); count++
    if (stalls.length > 12) stalls.pop()
    for (const [k, ms] of parts) { const x = totals.get(k) ?? { n: 0, ms: 0 }; x.n++; x.ms += ms; totals.set(k, x) }
  }
  since.clear()
  mount()
}
/* The browser's own long-frame report (Chrome/Edge: long-animation-frame): script time by what called it, style and
   layout, and the rest of the frame's rendering. Absent (Safari): the panel says so. */
const loaf = { n: 0, ms: 0, style: 0, render: 0, script: new Map<string, number>() }
let loafOk = false
if (perfOn && typeof PerformanceObserver !== 'undefined' && (PerformanceObserver.supportedEntryTypes ?? []).includes('long-animation-frame')) {
  loafOk = true
  new PerformanceObserver((l) => {
    for (const e of l.getEntries() as any[]) {
      loaf.n++; loaf.ms += e.duration
      const end = e.startTime + e.duration
      if (e.styleAndLayoutStart > 0) loaf.style += end - e.styleAndLayoutStart
      if (e.renderStart > 0) loaf.render += (e.styleAndLayoutStart > 0 ? e.styleAndLayoutStart : end) - e.renderStart
      for (const sc of e.scripts ?? []) {
        const k = `${sc.invokerType}:${String(sc.invoker ?? '').slice(0, 28)}${sc.sourceFunctionName ? ' ' + sc.sourceFunctionName.slice(0, 18) : ''}`
        loaf.script.set(k, (loaf.script.get(k) ?? 0) + sc.duration)
        loaf.style += sc.forcedStyleAndLayoutDuration ?? 0
      }
    }
  }).observe({ type: 'long-animation-frame', buffered: false })
}
const notes = new Map<string, string>()
export function perfNote(k: string, v: string) { if (perfOn) notes.set(k, v) }
let shownAt = 0
function mount() {
  const now = performance.now()
  if (now - shownAt < 500) return
  shownAt = now
  if (!el) {
    el = document.createElement('div')
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;max-width:440px;padding:8px 10px;border-radius:10px;background:rgba(7,17,10,.92);border:1px solid #1C3324;color:#EDF5EF;font:12px/1.35 ui-monospace,monospace;pointer-events:none;white-space:pre'
    document.body.appendChild(el)
  }
  const up = Math.round((now - t0) / 1000)
  const f = (n: number) => n.toFixed(0).padStart(4)
  const top = [...totals].sort((a, b) => b[1].ms - a[1].ms).slice(0, 6).map(([k, v]) => `  ${k.padEnd(12)} ${f(v.ms)} ms in ${v.n} stalls`)
  const last = stalls.slice(0, 6).map((s) => `  ${f(s.gap)} ms @${Math.round((s.at - t0) / 1000)}s  ${s.parts.filter((p) => p[1] >= 2).map(([k, ms]) => `${k} ${ms.toFixed(0)}`).join(', ')}${s.ev.length ? '  [' + [...new Set(s.ev)].join(' ') + ']' : ''}`)
  const scr = [...loaf.script].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, ms]) => `  ${f(ms)} ms  ${k}`)
  const br = loafOk ? `\nbrowser long frames: ${loaf.n}, ${f(loaf.ms)} ms\n  style+layout ${f(loaf.style)} ms, render steps ${f(loaf.render)} ms\nscripts:\n${scr.join('\n') || '  none'}` : '\nbrowser long-frame report: not available here'
  el.textContent = `perf  ${fps} fps  ${count} stalls  ${up}s\n${[...notes].map(([k, v]) => `${k}: ${v}\n`).join('')}by cause:\n${top.join('\n') || '  none yet'}\nlatest:\n${last.slice(0, 4).join('\n') || '  none yet'}${br}`
}
