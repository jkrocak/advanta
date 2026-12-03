import { CheckItem } from './strategies';

/**
 * Screener "closest strategy" (t2335u). A strategy's conditions are the rows of its documented entry checklist,
 * minus rows that are scored only (never block: the Cipher 1.1 volume shelf) and rows the rule itself skips for
 * this stock (Cipher's monthly WaveTrend under 40 months of history). The rules themselves are unchanged.
 * Closeness = conditions met / conditions. It counts conditions, not distance: the missing one is usually the
 * trigger event (a close above the pivot, an RSI(2) under 5, a green dot today), shown with its value.
 */
export interface Read {
  met: number;
  of: number;
  missing: { rule: string; value: string }[];
  signal: boolean;
  lowConfidence?: boolean;
}

export function countConditions(items: CheckItem[]): Pick<Read, 'met' | 'of' | 'missing'> {
  const c = items.filter((x) => !x.scored && !x.na);
  return { met: c.filter((x) => x.pass).length, of: c.length, missing: c.filter((x) => !x.pass).map((x) => ({ rule: x.rule, value: x.value })) };
}

export const frac = (r: Pick<Read, 'met' | 'of'>) => (r.of ? r.met / r.of : 0);

/**
 * The closest strategy for one stock: highest fraction met; ties go to the earlier strategy in `order`
 * (the portfolio's sleeve order, oldest first). Low-confidence reads (history gate) are never picked.
 */
export function closestOf(per: Record<string, Read>, order: string[]): { id: string; met: number; of: number; frac: number } | null {
  let best: { id: string; met: number; of: number; frac: number } | null = null;
  for (const id of order) {
    const r = per[id];
    if (!r || r.lowConfidence || !r.of) continue;
    const f = frac(r);
    if (!best || f > best.frac) best = { id, met: r.met, of: r.of, frac: f };
  }
  return best;
}

/** Fixed screener order: in a trade first, then closest fraction, then strategy order, then symbol A–Z. */
export function byClosest(order: string[]) {
  const pos = (id?: string | null) => { const k = id ? order.indexOf(id) : -1; return k < 0 ? 999 : k; };
  return (a: { symbol: string; inTrade?: any; closest?: { id: string; frac: number } | null }, b: typeof a) =>
    (b.inTrade ? 1 : 0) - (a.inTrade ? 1 : 0) || (b.closest?.frac ?? -1) - (a.closest?.frac ?? -1) || pos(a.closest?.id) - pos(b.closest?.id) || a.symbol.localeCompare(b.symbol);
}
