/**
 * Skipped buys (LQ-6, docs/SKIPPED-BUYS.md). PURE and READ-ONLY: for every buy the shared portfolio skipped for lack of
 * room, work out from the stored daily bars what it would have done (the price 1, 5 and 10 sessions after the skip and
 * whether its stop would have been hit), and set that beside the buys that really filled on the same days.
 * It places nothing, writes nothing and feeds no decision, limit or size. Same bars + same inputs = same answer.
 *
 * Measuring rule (the same for skipped and filled buys, so they compare):
 *   - session 0 = the session the buy would have entered (skipped: the skip session; filled: the fill session)
 *   - entry     = the real fill price, else the open of session 0 plus the per-side cost (intraday: the signal price plus cost)
 *   - price h   = the close h sessions after session 0; return h = price h / entry - 1
 *   - stop      = hit if any low from session 0 through session 10 touches the stop (session 0 counts in full)
 */
import { Bar } from './types';

export const SKIPPED_BUYS_RULES = {
  version: 'skipped_buys_v1@1.0.0',
  /** the first skip session measured (the news rule and today's caps were in place from Dec 2) */
  from: '2026-12-02',
  horizons: [1, 5, 10] as const,
  /** the horizon the comparison reads */
  primaryHorizon: 5,
  /** buys with a result at the primary horizon needed, on each side, before a reason is called readable */
  minSample: 20,
};
export type Horizon = (typeof SKIPPED_BUYS_RULES.horizons)[number];
const H = SKIPPED_BUYS_RULES.horizons;
const STOP_WINDOW = Math.max(...H);

/** why the portfolio skipped a buy, in the six groups the view shows plus "other" */
export type SkipReason = 'sleeve' | 'risk' | 'cash' | 'stock' | 'intraday' | 'paused' | 'other';
export const REASON_ORDER: SkipReason[] = ['sleeve', 'risk', 'cash', 'stock', 'intraday', 'paused', 'other'];
export const REASON_LABEL: Record<SkipReason, string> = {
  sleeve: 'Strategy full',
  risk: 'Open-risk limit',
  cash: 'Cash floor',
  stock: 'Stock limit',
  intraday: 'Intraday limit',
  paused: 'Portfolio paused',
  other: 'Other reasons',
};
export const REASON_RULE: Record<SkipReason, string> = {
  sleeve: 'The strategy already used its share of the portfolio.',
  risk: 'Open trades already had the most money allowed at risk to their stops.',
  cash: 'Buying would have taken cash under the floor the portfolio keeps.',
  stock: 'The portfolio already held as much of that stock as allowed.',
  intraday: 'The 1-hour and 4-hour strategies together were at their limit.',
  paused: 'The portfolio was paused by its drawdown rule.',
  other: 'Less than one share fit, or another rule (selection tilt, skeptic size, ladder room) left no buy.',
};

/** The group of a stored skip reason (wording from core/portfolio.ts skipText, open-fill.ts and ladder-engine.ts). */
export function reasonOf(statusReason: unknown): SkipReason {
  const r = String(statusReason ?? '').toLowerCase();
  if (r.includes('sleeve full')) return 'sleeve';
  if (r.includes('open risk cap')) return 'risk';
  if (r.includes('cash floor')) return 'cash';
  if (r.includes('stock cap')) return 'stock';
  if (r.includes('intraday cap')) return 'intraday';
  if (r.includes('paused')) return 'paused';
  return 'other';
}

/** The session a skipped order was skipped on: its fill date, else the ET date it was settled, never before the signal. */
export function skipSession(o: { fillDate?: string | null; signalDate?: string | null }, settledEt: string | null): string {
  if (o.fillDate) return String(o.fillDate).slice(0, 10);
  const sig = String(o.signalDate ?? '').slice(0, 10);
  return settledEt && settledEt > sig ? settledEt : sig;
}

export interface BuyIn {
  id: string;
  strategyId: string;
  symbol: string;
  /** session 0: the session the buy entered or would have entered */
  day: string;
  /** the real fill price; null = take the open of session 0 */
  entry: number | null;
  /** intraday buys enter inside session 0: use this price (plus cost) instead of the open */
  intradayPrice?: number | null;
  /** the stop as a price, or as a fraction under the entry; null = the strategy has no stop */
  stop: { price: number; railPct?: number } | { pct: number } | null;
  reason?: string;
}
export type StopState = 'hit' | 'clear' | 'open' | 'none' | 'pending';
export interface Outcome {
  id: string;
  strategyId: string;
  symbol: string;
  day: string;
  reason: string;
  entry: number | null;
  stop: number | null;
  price: Record<number, number | null>;
  ret: Record<number, number | null>;
  /** hit: a low touched the stop within 10 sessions | clear: 10 sessions without a touch | open: no touch yet, fewer than 10 sessions | none: no stop | pending: session 0 has no bar yet */
  stopState: StopState;
  stopDay: string | null;
}

/** What one buy did after session 0, from the daily bars (oldest first). `cost` is the per-side cost added to an open. */
export function measure(b: BuyIn, bars: Bar[], cost = 0): Outcome {
  const out: Outcome = { id: b.id, strategyId: b.strategyId, symbol: b.symbol, day: b.day, reason: b.reason ?? '', entry: null, stop: null, price: {}, ret: {}, stopState: 'pending', stopDay: null };
  for (const h of H) { out.price[h] = null; out.ret[h] = null; }
  const i0 = bars.findIndex((x) => x.d >= b.day); // a skip logged on a non-session day enters at the next session
  if (i0 < 0) return out; // session 0 has no bar yet
  const b0 = bars[i0];
  const entry = b.entry && b.entry > 0 ? b.entry : b.intradayPrice && b.intradayPrice > 0 ? b.intradayPrice * (1 + cost) : b0.o > 0 ? b0.o * (1 + cost) : null;
  if (!entry) return out;
  out.entry = entry;
  out.stopState = b.stop ? 'open' : 'none';
  for (const h of H) {
    const e = bars[i0 + h];
    out.price[h] = e ? e.c : null;
    out.ret[h] = e && e.c > 0 ? e.c / entry - 1 : null;
  }
  if (b.stop) {
    // a plan stop; the cipher rail (railPct) caps it from the entry, as open-fill.ts does at a real fill
    const stop = 'price' in b.stop ? (b.stop.railPct != null ? Math.max(b.stop.price, entry * (1 - b.stop.railPct)) : b.stop.price) : entry * (1 - b.stop.pct);
    if (stop > 0 && stop < entry) {
      out.stop = stop;
      for (let k = 0; k <= STOP_WINDOW; k++) {
        const x = bars[i0 + k];
        if (!x) break;
        if (x.l <= stop) { out.stopState = 'hit'; out.stopDay = x.d; break; }
      }
      if (out.stopState !== 'hit') out.stopState = bars[i0 + STOP_WINDOW] ? 'clear' : 'open';
    } else out.stopState = 'none';
  }
  return out;
}

/* ---------------- roll-up ---------------- */
export interface HStat { n: number; mean: number | null; up: number | null }
export interface GroupStat {
  n: number;
  perH: Record<number, HStat>;
  /** buys measured with a stop, how many touched it so far (within 10 sessions), how many went 10 sessions clear */
  stops: { measured: number; hit: number; clear: number; open: number; none: number; rate: number | null };
}
export function statOf(rows: Outcome[]): GroupStat {
  const perH: Record<number, HStat> = {};
  for (const h of H) {
    const xs = rows.map((r) => r.ret[h]).filter((x): x is number => x != null);
    perH[h] = { n: xs.length, mean: xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null, up: xs.length ? xs.filter((x) => x > 0).length / xs.length : null };
  }
  const count = (s: StopState) => rows.filter((r) => r.stopState === s).length;
  const hit = count('hit'), clear = count('clear'), open = count('open');
  const measured = hit + clear + open;
  return { n: rows.length, perH, stops: { measured, hit, clear, open, none: count('none'), rate: measured ? hit / measured : null } };
}

export interface Judgement { enough: boolean; skippedN: number; filledN: number; need: number; text: string }
/** Plain words on whether a group can be read yet at the primary horizon. Never a recommendation. */
export function judge(skipped: GroupStat, filled: GroupStat): Judgement {
  const h = SKIPPED_BUYS_RULES.primaryHorizon, need = SKIPPED_BUYS_RULES.minSample;
  const s = skipped.perH[h].n, f = filled.perH[h].n;
  if (s < need) return { enough: false, skippedN: s, filledN: f, need, text: `Too few to judge: ${s} of the ${need} skipped buys needed have a ${h}-session result.` };
  if (f < need) return { enough: false, skippedN: s, filledN: f, need, text: `Too few to judge: only ${f} of the ${need} filled buys needed on the same days have a ${h}-session result.` };
  const fmt = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(2)}%`;
  const sm = skipped.perH[h].mean ?? 0, fm = filled.perH[h].mean ?? 0;
  return { enough: true, skippedN: s, filledN: f, need, text: `Enough to read: after ${h} sessions the skipped buys averaged ${fmt(sm)} and the buys that filled on the same days ${fmt(fm)}.` };
}

export interface Compare { skipped: GroupStat; filled: GroupStat; days: number; diff: Record<number, number | null>; judgement: Judgement }
/** A group of skipped buys against every filled buy from the days that group skipped on. */
export function compare(skipped: Outcome[], filled: Outcome[]): Compare {
  const days = new Set(skipped.map((r) => r.day));
  const s = statOf(skipped);
  const f = statOf(filled.filter((r) => days.has(r.day)));
  const diff: Record<number, number | null> = {};
  for (const h of H) diff[h] = s.perH[h].mean != null && f.perH[h].mean != null ? s.perH[h].mean! - f.perH[h].mean! : null;
  return { skipped: s, filled: f, days: days.size, diff, judgement: judge(s, f) };
}
