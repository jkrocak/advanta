/**
 * R runway on Live In Trades cards (display only, Dec 9, 2026; CC-31). A thin track along the bottom of an open paper
 * trade's card: the left end is the stop (-1R), a tick marks the entry (0R) and the right end is the target, or +1R when
 * the strategy has no fixed target. A dot sits at the latest price, so the card shows at a glance how far the trade is
 * from its stop and its goal. Read from the position's stored `stop` / `target` (pf.open); nothing is estimated and it
 * never feeds a decision. Pure.
 */
export interface Runway {
  /** price position on the track, 0 (stop) to 1 (target or +1R), clamped */
  p: number
  /** entry tick position, 0 to 1 */
  e: number
  /** true when the right end is a real target (else +1R) */
  hasTarget: boolean
  /** open R: (price - entry) / (entry - stop) */
  r: number
  tone: 'up' | 'down' | 'flat'
  title: string
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const usd = (v: number) => `$${v.toFixed(2)}`

export function runway(x: { entry?: number | null; price?: number | null; stop?: number | null; target?: number | null; pending?: boolean; symbol?: string }): Runway | null {
  if (!x || x.pending) return null
  const { entry, price, stop } = x
  if (!fin(entry) || !fin(price) || !fin(stop) || entry <= 0 || stop <= 0 || stop >= entry) return null
  const risk = entry - stop
  const r = (price - entry) / risk
  const hasTarget = fin(x.target) && x.target > entry
  const hi = hasTarget ? ((x.target as number) - entry) / risk : 1
  const span = 1 + hi
  const p = Math.min(1, Math.max(0, (r + 1) / span))
  const e = 1 / span
  const tone = r > 0.05 ? 'up' : r < -0.05 ? 'down' : 'flat'
  const rs = `${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(2)}R`
  const goal = hasTarget ? `target ${usd(x.target as number)} (+${hi.toFixed(1)}R)` : 'no fixed target (right end = +1R)'
  const where = r <= -1 ? 'at or below the stop' : hasTarget && r >= hi ? 'at or past the target' : `${Math.round(p * 100)}% of the way from stop to ${hasTarget ? 'target' : '+1R'}`
  const title = `${x.symbol ? x.symbol + ' ' : ''}open ${rs} (paper): stop ${usd(stop)} · entry ${usd(entry)} · ${goal} · price ${usd(price)}, ${where}.\nDisplay only, no rule change.`
  return { p, e, hasTarget, r, tone, title }
}
