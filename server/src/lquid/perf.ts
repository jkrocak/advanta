/**
 * Performance view helpers (display only; never feeds a trading decision).
 * benchOnDays: a benchmark's close on each equity-curve day (the last close on or before it), so the portfolio and the
 * index can be drawn on one chart. rStats: one strategy's closed-trade record in R.
 */
export function benchOnDays(days: string[], bars: { d: string; c: number }[] | undefined | null): (number | null)[] {
  if (!bars?.length) return days.map(() => null)
  const out: (number | null)[] = []
  let j = 0, last: number | null = null
  for (const d of days) {
    while (j < bars.length && bars[j].d <= d) { last = bars[j].c; j++ }
    out.push(last)
  }
  return out
}

export function rStats(closed: { r?: number | null; pnl?: number | null }[]) {
  const rs = closed.map((p) => p.r).filter((r): r is number => typeof r === 'number' && Number.isFinite(r))
  const n = rs.length, sum = rs.reduce((a, r) => a + r, 0)
  const wins = closed.filter((p) => (p.pnl ?? 0) > 0).length
  return { rTotal: sum, rCount: n, avgR: n ? sum / n : null, wins }
}
