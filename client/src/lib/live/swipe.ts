/**
 * One-finger swipe on one axis (touch and pen; a left-button mouse drag too when `mouse` is set). Display only.
 * The gesture starts once the finger has moved `slop` px mostly along the axis; then it follows the finger (onMove with
 * the distance), and on release onEnd gets the distance and the speed (px/ms). A swipe never counts as a tap: the
 * click that follows it is swallowed by `guard` (bind it as a capture-phase click listener).
 */
export interface SwipeOpts {
  axis: 'x' | 'y'
  slop?: number
  /** Dec 14: also follow a left-button mouse drag (desktop); a plain click still goes through */
  mouse?: boolean
  onStart?: () => void
  onMove: (d: number) => void
  onEnd: (d: number, v: number) => void
}

export function swipe(o: SwipeOpts) {
  const slop = o.slop ?? 10
  let st: 'idle' | 'wait' | 'drag' | 'off' = 'idle', id = -1, x0 = 0, y0 = 0, d = 0, swallowUntil = 0
  let samples: { t: number; d: number }[] = []
  const along = (e: PointerEvent) => (o.axis === 'x' ? e.clientX - x0 : e.clientY - y0)
  const across = (e: PointerEvent) => (o.axis === 'x' ? e.clientY - y0 : e.clientX - x0)
  return {
    down(e: PointerEvent) {
      if ((e.pointerType === 'mouse' && (!o.mouse || e.button !== 0)) || st !== 'idle') return
      st = 'wait'; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; d = 0; samples = []
    },
    move(e: PointerEvent) {
      if (e.pointerId !== id || st === 'idle' || st === 'off') return
      const a = along(e), b = across(e)
      if (st === 'wait') {
        if (Math.max(Math.abs(a), Math.abs(b)) < slop) return
        if (Math.abs(a) < Math.abs(b)) { st = 'off'; return } // mostly the other way: not this swipe
        st = 'drag'
        try { (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId) } catch { /* the element may be gone */ }
        o.onStart?.()
      }
      d = a
      const t = performance.now()
      samples.push({ t, d }); while (samples.length > 2 && t - samples[0].t > 100) samples.shift()
      o.onMove(d)
    },
    up(e: PointerEvent) {
      if (e.pointerId !== id) return
      if (st === 'drag') {
        const a = samples[0], b = samples[samples.length - 1], v = a && b && b.t > a.t ? (b.d - a.d) / (b.t - a.t) : 0
        swallowUntil = performance.now() + 400
        o.onEnd(d, e.type === 'pointercancel' ? 0 : v)
      }
      st = 'idle'; id = -1
    },
    /** a second finger came down (pinch): drop this gesture; a drag in progress ends where it is, with no fling */
    cancel() { if (st === 'idle') return; if (st === 'drag') { swallowUntil = performance.now() + 400; o.onEnd(0, 0) } st = 'off' }, // its finger lifting brings it back to idle
    /** capture-phase click: drop the click a finished swipe would otherwise send */
    guard(e: Event) { if (performance.now() < swallowUntil) { e.stopImmediatePropagation(); e.preventDefault() } },
  }
}
