/**
 * Performance view (display only): the portfolio against the S&P 500 and the Nasdaq-100 since the start, its drawdown,
 * and each strategy's share of the result with how many closed trades back it. Built from GET /api/lquid/portfolio.
 */
export const MIN_TRADES = 30 // below this a strategy's record is "too early to tell" (docs/strategy-lifecycle.md: 30+ closed trades)

export interface PerfPoint { d: string; port: number; spy: number | null; qqq: number | null; dd: number; equity: number }
export interface Contribution { id: string; name: string; short: string; usd: number; realized: number; open: number; closed: number; rTotal: number; rCount: number; avgR: number | null; wins: number; verdict: { text: string; tone: 'muted' | 'up' | 'down' } }

const rel = (v: number | null | undefined, v0: number | null) => (v == null || v0 == null || !v0 ? null : v / v0 - 1)

export function perfSeries(pf: any): PerfPoint[] {
  const curve: { d: string; equity: number }[] = pf?.equityCurve ?? []
  const start = pf?.startingEquity || curve[0]?.equity
  if (!curve.length || !start) return []
  const spy: (number | null)[] = pf.benchCurve?.spy ?? [], qqq: (number | null)[] = pf.benchCurve?.qqq ?? []
  const spy0 = spy.find((v) => v != null) ?? null, qqq0 = qqq.find((v) => v != null) ?? null
  const pts = curve.map((c, i) => ({ d: c.d, equity: c.equity, spy: rel(spy[i], spy0), qqq: rel(qqq[i], qqq0) }))
  // the session in progress: today's marked equity (the indexes only close at night)
  if (pf.session && pf.session > curve[curve.length - 1].d && typeof pf.equity === 'number') pts.push({ d: pf.session, equity: pf.equity, spy: null, qqq: null })
  let peak = -Infinity
  return pts.map((p) => { peak = Math.max(peak, p.equity); return { ...p, port: p.equity / start - 1, dd: p.equity / peak - 1 } })
}

export function verdictOf(rCount: number, avgR: number | null): Contribution['verdict'] {
  if (rCount < MIN_TRADES) return { text: `too early · ${rCount} of ${MIN_TRADES} trades`, tone: 'muted' }
  return avgR != null && avgR > 0 ? { text: `positive so far · ${rCount} trades`, tone: 'up' } : { text: `not positive so far · ${rCount} trades`, tone: 'down' }
}

export function contributions(pf: any): { rows: Contribution[]; other: number } {
  const sleeves: any[] = pf?.sleeves ?? []
  const rows = sleeves.map((s) => {
    const realized = s.realized ?? 0, open = s.unrealized ?? 0, rCount = s.rCount ?? 0, avgR = s.avgR ?? null, closed = s.closed ?? 0
    // a strategy with no stop (alab_channel) has no 1R: judged by its dollars and closed cycles, never "too early in R"
    const verdict: Contribution['verdict'] = s.noStop ? { text: `${closed} ${closed === 1 ? 'cycle' : 'cycles'} closed · no stop, so no R`, tone: 'muted' } : verdictOf(rCount, avgR)
    return { id: s.id, name: s.name, short: s.short ?? s.name, usd: realized + open, realized, open, closed, rTotal: s.rTotal ?? 0, rCount, avgR, wins: s.wins ?? 0, verdict }
  }).filter((r) => r.closed > 0 || r.open !== 0 || r.realized !== 0)
    .sort((a, b) => b.usd - a.usd)
  // what the listed desks don't explain (retired desks, rounding): shown so the parts add up to the whole
  const total = typeof pf?.equity === 'number' && pf?.startingEquity ? pf.equity - pf.startingEquity : 0
  const other = total - rows.reduce((a, r) => a + r.usd, 0)
  return { rows, other: Math.abs(other) >= 1 ? other : 0 }
}

/** headline numbers: return vs each index, drawdown now and worst, the closed-trade record */
export function perfStats(pf: any, pts: PerfPoint[], rows: Contribution[]) {
  const last = pts[pts.length - 1]
  const lastIdx = (k: 'spy' | 'qqq') => [...pts].reverse().find((p) => p[k] != null)?.[k] ?? null
  const n = rows.reduce((a, r) => a + r.rCount, 0), rSum = rows.reduce((a, r) => a + r.rTotal, 0)
  const closed = rows.reduce((a, r) => a + r.closed, 0), wins = rows.reduce((a, r) => a + r.wins, 0)
  return {
    ret: last?.port ?? pf?.returnPct ?? null,
    spy: lastIdx('spy'), qqq: lastIdx('qqq'),
    dd: last?.dd ?? null, maxDd: pts.length ? Math.min(...pts.map((p) => p.dd)) : null,
    closed, winRate: closed ? wins / closed : null, avgR: n ? rSum / n : null, rSum,
  }
}
