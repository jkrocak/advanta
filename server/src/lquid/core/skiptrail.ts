/**
 * Skipped since (display only, CC-31): what the signals a shared cap blocked did afterwards. For each skipped order
 * in the cap window, the move from the skip day's open (the price the open fill would have paid) to the latest
 * stored daily close. Learning only: it never feeds a decision, sizing or a cap. Reads lq_daily_bars.
 */
export interface Bar { d: string; o?: number; c: number }
export interface TrailRow { symbol: string; sleeve?: string; cap: string; day: string; from: number; last: number; lastDay: string; pct: number }
export interface SkipTrail { n: number; up: number; down: number; avgPct: number | null; rows: TrailRow[] }

/**
 * @param skipped skipped orders already reduced to their skip `day` and the `cap` that blocked them (null = not a cap)
 * @param barsOf daily bars per symbol (oldest first)
 * @param from first session of the window (inclusive); older skips are ignored
 */
export function skipTrail(
  skipped: { day: string; symbol?: string; sleeve?: string; cap: string | null }[],
  barsOf: Map<string, Bar[]>,
  from: string | null,
): SkipTrail {
  const rows: TrailRow[] = [];
  for (const s of skipped) {
    const day = String(s.day ?? '').slice(0, 10);
    if (!s.cap || !s.symbol || !from || day < from) continue;
    const bars = barsOf.get(s.symbol) ?? [];
    const b0 = bars.find((b) => b.d === day);
    const last = bars[bars.length - 1];
    if (!b0 || !last) continue;
    const ref = b0.o && b0.o > 0 ? b0.o : b0.c;
    if (!(ref > 0) || !(last.c > 0)) continue;
    rows.push({ symbol: s.symbol, sleeve: s.sleeve, cap: s.cap, day, from: ref, last: last.c, lastDay: last.d, pct: last.c / ref - 1 });
  }
  rows.sort((a, b) => b.pct - a.pct || a.symbol.localeCompare(b.symbol));
  const n = rows.length;
  return {
    n,
    up: rows.filter((r) => r.pct > 0).length,
    down: rows.filter((r) => r.pct < 0).length,
    avgPct: n ? rows.reduce((a, r) => a + r.pct, 0) / n : null,
    rows,
  };
}
