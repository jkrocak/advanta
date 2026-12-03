/** Live (forward) results only. Computed from closed paper positions. */
export interface ClosedResult {
  r: number;
  exitDate: string;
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
  let eq = 0, peak = 0, dd = 0;
  for (const t of ordered) {
    eq += t.r;
    peak = Math.max(peak, eq);
    dd = Math.max(dd, peak - eq);
  }
  const wins = closed.filter((t) => t.r > 0).length;
  return { trades: n, wins, winRate: n ? wins / n : null, avgR: n ? eq / n : null, totalR: eq, maxDrawdownR: dd };
}
