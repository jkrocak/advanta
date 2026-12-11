/**
 * A 2D canvas that works both on the page and inside a worker (Dec 11: the v9 floor renders in a worker so the page's
 * own work never stalls the ticker). On the page it is a <canvas>; in a worker an OffscreenCanvas. Both draw the same.
 */
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas

export function mkCanvas(w = 1, h = 1): AnyCanvas {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
  return new OffscreenCanvas(w, h)
}

/** The 2D context of either kind (their drawing APIs match for everything the floor draws). */
export const ctx2d = (c: AnyCanvas) => c.getContext('2d') as CanvasRenderingContext2D
