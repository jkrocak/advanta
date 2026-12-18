/**
 * LQ-10: zoom window for the stock detail chart (display only). The normal view (64 days, 100 weeks or 40 months) is
 * the widest it goes: a window is a run of those bars, `s` (first bar, may be fractional while zooming) and `n` (how
 * many bars are on screen). Zooming keeps the bar under the cursor or fingers in place; panning slides the window.
 */
export interface ZoomWin { s: number; n: number }

/** The fewest bars a zoom shows (or all of them, when there are fewer). */
export const MIN_BARS = 10

export const fullWin = (total: number): ZoomWin => ({ s: 0, n: Math.max(0, total) })

const minBars = (total: number) => Math.min(total, MIN_BARS)

/** Keep a window inside the bars: never wider than all of them, never narrower than the minimum, never past an edge. */
export function clampWin(w: ZoomWin, total: number): ZoomWin {
  if (total <= 0) return { s: 0, n: 0 }
  const n = Math.max(minBars(total), Math.min(total, w.n))
  const s = Math.max(0, Math.min(total - n, w.s))
  return { s, n }
}

/** Zoomed in at all (anything narrower than the normal view)? */
export const isZoomed = (w: ZoomWin, total: number) => total > 0 && w.n < total - 1e-6

/**
 * Zoom by `factor` (below 1 zooms in, above 1 zooms out) around `at`, the anchor's place across the price area
 * (0 = left edge, 1 = right edge): the bar under the anchor stays under it.
 */
export function zoomAt(w: ZoomWin, total: number, factor: number, at: number): ZoomWin {
  if (total <= 0 || !Number.isFinite(factor) || factor <= 0) return clampWin(w, total)
  const f = Math.max(0, Math.min(1, at))
  const n = Math.max(minBars(total), Math.min(total, w.n * factor))
  const a = w.s + f * w.n // the bar position under the anchor
  return clampWin({ s: a - f * n, n }, total)
}

/** Slide the window by `bars` (positive = later bars, negative = earlier ones). */
export const panBy = (w: ZoomWin, total: number, bars: number): ZoomWin => clampWin({ s: w.s + bars, n: w.n }, total)

/** The whole bars to draw for a window: [from, to) indexes into the normal view's bars. */
export function winRange(w: ZoomWin, total: number): [number, number] {
  const c = clampWin(w, total)
  const n = Math.max(Math.min(total, 2), Math.round(c.n))
  const from = Math.max(0, Math.min(total - n, Math.round(c.s)))
  return [from, from + n]
}

/** A wheel event's zoom factor: one notch (about 100 px) zooms by about 15%; ctrl (a trackpad pinch) is finer-grained. */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean): number {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1)
  return Math.exp(Math.max(-1, Math.min(1, px * (pinch ? 0.01 : 0.0015))))
}
