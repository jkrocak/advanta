/**
 * v11 (Dec 21): the curved wall's NEWS & MARKET INFO ribbon is one line, where the ring had two faces (green and neutral
 * outside, red inside). Merge the faces back into one list: the LAST CLOSE tag first (once), then the two faces
 * interleaved in proportion so neither colour bunches up, each face keeping its own order; no item twice. Display only.
 */
import { TICKER_CLOSED, type TickerItem, type TickerItems } from './ticker'
import { smoothstep } from './stripPath'

/** LQ-14: a headline's words, each its own piece on the curved glass */
export const ribbonWords = (s: string) => s.split(/\s+/).filter(Boolean)

/**
 * LQ-14: where one piece of the moving ribbon sits (p, px from the window's left edge) and how visible it is (a, 0-1).
 * x is the piece's place in the whole list (px from its start), w its width; the list loops every L px. Each piece
 * wraps by itself, so a headline half out on the left keeps its words still in the window; pieces fade over `fade` px
 * at both ends. A list that fits the window stands still at full strength. null: not on show.
 */
export function ribbonPiece(x: number, w: number, scroll: number, L: number, winW: number, fade: number, fits: boolean): { p: number; a: number } | null {
  if (fits) return x < winW ? { p: x, a: 1 } : null
  const p = (((x - scroll) % L) + L) % L
  const a = Math.min(smoothstep(p / fade), smoothstep((winW - (p + w)) / fade))
  return a <= 0.001 || p >= winW ? null : { p, a }
}

export function ribbonItems(t: TickerItems): TickerItem[] {
  const isTag = (i: TickerItem) => i.text === TICKER_CLOSED.text && !i.sym
  const tag = [...t.up, ...t.down].some(isTag)
  const a = t.up.filter((i) => !isTag(i)), b = t.down.filter((i) => !isTag(i))
  const out: TickerItem[] = tag ? [TICKER_CLOSED] : []
  const seen = new Set<string>()
  const add = (i: TickerItem) => { const k = i.id ?? `${i.sym ?? ''}|${i.text}`; if (!seen.has(k)) { seen.add(k); out.push(i) } }
  const n = a.length + b.length
  let ia = 0, ib = 0
  for (let k = 0; k < n; k++) {
    // take from the face that is furthest behind its share
    const wantA = a.length ? (ia + 1) / a.length : Infinity, wantB = b.length ? (ib + 1) / b.length : Infinity
    if (ia < a.length && (ib >= b.length || wantA <= wantB)) add(a[ia++])
    else if (ib < b.length) add(b[ib++])
  }
  return out
}
