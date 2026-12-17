/** Live (forward) results only. Computed from closed paper positions. */
export interface ClosedResult {
  /** null for a strategy with no stop (alab_channel): no 1R exists */
  r: number | null;
  exitDate: string;
  /** dollars; decides a win only when there is no R */
  pnl?: number | null;
}

export interface Scorecard {
  trades: number;
  wins: number;
  winRate: number | null;
  avgR: number | null;
  totalR: number;
  maxDrawdownR: number;
}

export function scorecard(closed: ClosedResult[]): Scorecard {
  const n = closed.length;
  const ordered = [...closed].sort((a, b) => (a.exitDate < b.exitDate ? -1 : 1));
  let eq = 0, peak = 0, dd = 0, nr = 0;
  for (const t of ordered) {
    if (typeof t.r !== 'number' || !Number.isFinite(t.r)) continue; // no R (no stop): counted as a trade, not in the R totals
    nr++;
    eq += t.r;
    peak = Math.max(peak, eq);
    dd = Math.max(dd, peak - eq);
  }
  const wins = closed.filter((t) => (typeof t.r === 'number' && Number.isFinite(t.r) ? t.r > 0 : (t.pnl ?? 0) > 0)).length;
  return { trades: n, wins, winRate: n ? wins / n : null, avgR: nr ? eq / nr : null, totalR: eq, maxDrawdownR: dd };
}
