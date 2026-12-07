/**
 * How often the shared portfolio caps bind (display only, CC-31). Over the last few sessions, counts the paper
 * signals a cap blocked outright (skipped orders, by the cap named in `statusReason`) and the fills a cap cut
 * below the risk budget (`sizing.binding` on the position). Reads stored records only; never feeds a decision.
 */
export interface CapBindRow { cap: string; blocked: number; trimmed: number; names: string[] }
export interface CapBinds { sessions: number; from: string | null; to: string | null; rows: CapBindRow[] }

/** Caps worth tracking, most interesting first (the per-trade risk budget is the normal sizer, not a cap). */
export const CAP_ORDER = ['open risk cap', 'sleeve full', 'intraday cap', 'stock cap', 'cash floor', 'position cap', 'portfolio paused'];

/** The cap named by a stored skip reason, e.g. "sleeve full (20% of equity per strategy)" -> "sleeve full". */
export function capOfReason(reason: unknown): string | null {
  const r = String(reason ?? '').toLowerCase();
  return CAP_ORDER.find((c) => r.startsWith(c)) ?? null;
}

/**
 * @param skipped skipped orders, each with `day` (the session it was skipped on), symbol and statusReason
 * @param positions portfolio positions (open and closed) with entryDate, symbol and sizing.binding
 * @param days session days in order (oldest first); the last `n` are counted
 */
export function capBinds(
  skipped: { day: string; symbol?: string; statusReason?: string }[],
  positions: { entryDate?: string; symbol?: string; sizing?: { binding?: string } }[],
  days: string[],
  n = 5,
): CapBinds {
  const win = [...new Set(days.filter(Boolean))].sort().slice(-n);
  const from = win[0] ?? null, to = win[win.length - 1] ?? null;
  const inWin = (d: string) => !!from && d >= from && d <= (to as string);
  const rows = new Map<string, CapBindRow>();
  const row = (cap: string) => rows.get(cap) ?? rows.set(cap, { cap, blocked: 0, trimmed: 0, names: [] }).get(cap)!;
  for (const o of skipped) {
    const cap = capOfReason(o.statusReason);
    if (!cap || !inWin(String(o.day).slice(0, 10))) continue;
    const r = row(cap); r.blocked++; if (o.symbol) r.names.push(`${o.symbol} skipped`);
  }
  for (const p of positions) {
    const cap = p.sizing?.binding;
    if (!cap || !CAP_ORDER.includes(cap) || !inWin(String(p.entryDate ?? '').slice(0, 10))) continue;
    const r = row(cap); r.trimmed++; if (p.symbol) r.names.push(`${p.symbol} trimmed`);
  }
  const out = [...rows.values()].sort((a, b) => CAP_ORDER.indexOf(a.cap) - CAP_ORDER.indexOf(b.cap));
  return { sessions: win.length, from, to, rows: out };
}
