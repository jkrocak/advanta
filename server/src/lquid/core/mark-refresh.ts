/**
 * Mark-only refresh of open positions (portfolio + random controls) every 5 minutes on the ET wall-clock grid,
 * 09:30..16:00 ET inclusive, weekdays. Pure helpers: the tick grid, the env switch, and the per-position write
 * decision. Nothing here touches stops, entries, fills, cash or the ledger.
 */
import { etParts } from '../market-time';
import { etInstant, isWeekdayDate } from './open-fill';
import { Quote, quoteIsToday } from './provisional';

export const MARK_REFRESH = Object.freeze({ stepMs: 5 * 60e3, fromHm: 930, toHm: 1600, retryGapMs: 5000, lateMs: 4 * 60e3 });
/** Reject a quote more than this fraction away from the current mark (else lastClose). A bad Yahoo print must not raise the high-water mark. */
export const MARK_OUTLIER = 0.25;

const hmOf = (t: number) => { const p = etParts(new Date(t)); return { p, hm: p.hour * 100 + p.minute }; };
function nextWeekday(d: string): string {
  const t = new Date(d + 'T12:00:00Z');
  do t.setUTCDate(t.getUTCDate() + 1); while (t.getUTCDay() === 0 || t.getUTCDay() === 6);
  return t.toISOString().slice(0, 10);
}

/** True when instant t is a refresh slot: a weekday, on the 5-minute grid, 09:30..16:00 ET inclusive. */
export function isTickTime(t: number): boolean {
  if (t % MARK_REFRESH.stepMs !== 0) return false;
  const { p, hm } = hmOf(t);
  return isWeekdayDate(p.date) && hm >= MARK_REFRESH.fromHm && hm <= MARK_REFRESH.toHm;
}

/** The day's final slot (16:00 ET). */
export const isLastTick = (t: number) => isTickTime(t) && hmOf(t).hm === MARK_REFRESH.toHm;

/**
 * The next refresh slot strictly after now (epoch ms). ET offsets are whole hours, so the ET 5-minute grid is the
 * epoch 5-minute grid; outside 09:30..16:00 ET or on a weekend it is the next weekday's 09:30 ET (DST-safe).
 * Holidays are not known here: their ticks fire and write nothing (no quote from today).
 */
export function nextTickAt(now: number): number {
  const c = Math.floor(now / MARK_REFRESH.stepMs) * MARK_REFRESH.stepMs + MARK_REFRESH.stepMs;
  if (isTickTime(c)) return c;
  const { p, hm } = hmOf(c);
  const d = isWeekdayDate(p.date) && hm < MARK_REFRESH.fromHm ? p.date : nextWeekday(p.date);
  return etInstant(d, 9, 30);
}

/** Milliseconds from now to the next slot (for setTimeout). */
export const nextTickMs = (now: number) => nextTickAt(now) - now;

/** LQUID_MARKREFRESH=off disables the refresh (default on); also off in tests or with LQUID_SCHEDULER=off. */
export const markRefreshEnabled = (env: Record<string, string | undefined> = process.env) =>
  String(env.LQUID_MARKREFRESH ?? 'on').toLowerCase() !== 'off' && env.NODE_ENV !== 'test' && env.LQUID_SCHEDULER !== 'off';

/** Distinct upper-case symbols of the given open positions (one batched quote call). */
export const refreshSymbols = (open: { symbol: string }[]) => [...new Set(open.map((p) => String(p.symbol).toUpperCase()))].sort();

const HM = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/;
/** Instant of an ET label 'YYYY-MM-DD HH:MM' (null for a date-only label). */
function labelInstant(s: string): number | null {
  const m = HM.exec(s);
  return m ? etInstant(m[1], +m[2], +m[3]) : null;
}

export type MarkSet = { mark: number; markAt: string; markAtTs: Date };
export type MarkDecision = { ok: true; set: MarkSet } | { ok: false; reason: string };

/**
 * Whether a quote may become a position's mark, and the only three fields written. Never regresses a newer price:
 * a newer markAtTs, an hourly mark ('YYYY-MM-DD HH:MM' ET bar start) whose 1h bar ends after the quote, or a daily mark
 * from a later date all win. Quotes must be from today's session (holidays / stale feeds write nothing) and at or
 * after 09:30 ET; non-finite or non-positive prices are ignored. A quote more than MARK_OUTLIER (25%) away from the
 * current mark (else lastClose) is rejected so a bad print cannot lift the high-water mark.
 */
export function markDecision(p: any, q: Quote | undefined, now: number): MarkDecision {
  if (!q) return { ok: false, reason: 'no quote' };
  if (!Number.isFinite(q.price) || q.price <= 0) return { ok: false, reason: 'bad price' };
  if (!Number.isFinite(q.time) || !quoteIsToday(q, new Date(now))) return { ok: false, reason: 'stale quote' };
  const date = etParts(new Date(q.time)).date;
  if (q.time < etInstant(date, 9, 30)) return { ok: false, reason: 'pre-open quote' };
  const ts = p.markAtTs != null ? new Date(p.markAtTs).getTime() : NaN;
  if (Number.isFinite(ts) && ts >= q.time) return { ok: false, reason: 'newer markAtTs' };
  if (p.markAt) {
    const s = String(p.markAt);
    const barStart = labelInstant(s);
    // a 1h bar ends an hour after its start label (the 15:30 bar at the 16:00 close)
    const barEnd = barStart == null ? null : Math.min(barStart + 3600e3, etInstant(s.slice(0, 10), 16, 0));
    if (barEnd != null ? barEnd > q.time : s.slice(0, 10) > date) return { ok: false, reason: 'newer mark' };
  }
  if (p.entryDate) {
    const e = String(p.entryDate);
    const eAt = labelInstant(e);
    if (e.slice(0, 10) > date || (eAt != null && eAt > q.time)) return { ok: false, reason: 'entered after quote' };
  }
  const ref = [p.mark, p.lastClose].find((x) => Number.isFinite(x) && x > 0);
  if (ref != null && Math.abs(q.price / ref - 1) > MARK_OUTLIER) return { ok: false, reason: 'outlier quote' };
  return { ok: true, set: { mark: q.price, markAt: date, markAtTs: new Date(q.time) } };
}
