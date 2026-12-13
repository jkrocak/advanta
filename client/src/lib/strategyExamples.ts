/**
 * Real examples for the Strategies dashboard (display only): the most recent trades of a strategy, from the payloads
 * lquid already serves (a sleeve's open and closed positions, bench trades, HI52 shadow rows). Nothing is estimated.
 */
export interface Example {
  symbol: string
  status: 'open' | 'closed' | 'pending' | 'shadow' | 'cancelled'
  side: 'long' | 'short'
  entryDate: string | null
  exitDate: string | null
  entry: number | null
  stop: number | null
  target: number | null
  exit: number | null
  r: number | null
  note: string | null
}

const num = (x: any) => (typeof x === 'number' && isFinite(x) ? x : null)
const reason = (x: any) => (x ? String(x).replace(/_/g, ' ') : null)

/** A portfolio sleeve (GET /api/lquid/paper/:id): open trades first, then the latest closed ones. */
export function fromSleeve(s: any, max = 3): Example[] {
  const open: Example[] = (s?.open ?? []).map((p: any) => ({
    symbol: p.symbol, status: 'open', side: 'long', entryDate: p.entryDate ?? null, exitDate: null, entry: num(p.entry), stop: num(p.stop ?? p.state?.stop), target: num(p.target ?? p.state?.target),
    exit: null, r: num(p.openR), note: num(p.openR) != null ? `open, now ${(p.openR > 0 ? '+' : '') + p.openR.toFixed(2)}R` : null,
  }))
  const closed: Example[] = [...(s?.closed ?? [])].sort((a: any, b: any) => String(b.exitDate ?? '').localeCompare(String(a.exitDate ?? ''))).map((p: any) => ({
    symbol: p.symbol, status: 'closed', side: 'long', entryDate: p.entryDate ?? null, exitDate: p.exitDate ?? null, entry: num(p.entry), stop: num(p.state?.initialStop ?? p.state?.stop), target: num(p.state?.target),
    exit: num(p.exit ?? p.exitPrice), r: num(p.r), note: reason(p.exitReason) ? `exit: ${reason(p.exitReason)}` : null,
  }))
  return [...open, ...closed].slice(0, max)
}

/** Bench trades (GET /api/lquid/lifecycle/bench) for one strategy family: open, then closed, then waiting. */
export function fromBench(rows: any[], family: string, max = 3): Example[] {
  const mine = (rows ?? []).filter((t) => (t.family ?? t.strategyId) === family && t.status !== 'cancelled')
  const rank = (t: any) => (t.status === 'open' ? 0 : t.status === 'closed' ? 1 : 2)
  return mine.sort((a, b) => rank(a) - rank(b) || String(b.exitDate ?? b.entryDate ?? b.signalDate ?? '').localeCompare(String(a.exitDate ?? a.entryDate ?? a.signalDate ?? ''))).slice(0, max).map((t) => ({
    symbol: t.symbol, status: t.status === 'pending' ? 'pending' : t.status, side: t.side === 'short' ? 'short' : 'long', entryDate: t.entryDate ?? t.signalDate ?? null, exitDate: t.exitDate ?? null,
    entry: num(t.entry ?? t.refPrice), stop: num(t.state?.initialStop ?? t.state?.stop ?? t.plan?.stop), target: num(t.state?.target ?? t.plan?.target), exit: num(t.exit), r: num(t.r),
    note: t.live?.replay ? 'filled by the nightly replay (missed live)' : t.live?.trigger === 'intraday' ? 'entered during the session' : reason(t.exitReason) ? `exit: ${reason(t.exitReason)}` : t.status === 'pending' ? 'buys at the next open' : null,
  }))
}

/** HI52 intraday shadow rows (GET /api/lquid/hi52-intraday): what it would have bought. */
export function fromShadow(rows: any[], max = 3): Example[] {
  return (rows ?? []).filter((r) => r.kind === 'shadow').slice(0, max).map((r) => ({
    symbol: r.symbol, status: 'shadow', side: 'long', entryDate: r.day ?? null, exitDate: null, entry: num(r.decision?.entry ?? r.quote?.price), stop: num(r.decision?.stop), target: null, exit: null, r: null,
    note: r.decision?.action === 'would-skip' ? `would skip: ${r.decision.reason}` : `would buy ${r.decision?.shares ?? ''} shares (practice only)`,
  }))
}
