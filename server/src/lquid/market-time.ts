/** US-equity session helpers in America/New_York. */
const TZ = 'America/New_York';

export function etParts(now = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  return { date: `${p.year}-${p.month}-${p.day}`, hour, minute: Number(p.minute), weekday: p.weekday as string };
}

export function etDateOf(ts: Date): string {
  return etParts(ts).date;
}

/**
 * Last date whose daily bar is final. Today counts only after 16:30 ET
 * on a weekday (bars before that are still forming).
 */
export function lastCompletedSessionDate(now = new Date()): string {
  const p = etParts(now);
  const weekend = p.weekday === 'Sat' || p.weekday === 'Sun';
  if (!weekend && (p.hour > 16 || (p.hour === 16 && p.minute >= 30))) return p.date;
  // otherwise the previous weekday is the last final session (holidays show up as stale data)
  let d = prevDay(p.date);
  while (isWeekend(d)) d = prevDay(d);
  return d;
}

function isWeekend(d: string): boolean {
  const wd = new Date(d + 'T12:00:00Z').getUTCDay();
  return wd === 0 || wd === 6;
}

function prevDay(d: string): string {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

/** True on weekdays after 17:00 ET (daily job window). */
export function isAfterCloseWindow(now = new Date()): boolean {
  const p = etParts(now);
  return p.weekday !== 'Sat' && p.weekday !== 'Sun' && p.hour >= 17;
}

/** Nightly job due time (ET, minutes after midnight) and how long the health check waits past it. */
export const NIGHTLY_DUE_MIN = 17 * 60;
export const NIGHTLY_GRACE_MIN = 60;

/**
 * Session the health check expects to be fully processed. Same as
 * lastCompletedSessionDate, except that after the close the expectation only
 * rolls to today once the nightly is due plus a grace period (display/health only).
 */
export function healthExpectedSession(now = new Date(), graceMin = NIGHTLY_GRACE_MIN): string {
  const p = etParts(now);
  const weekend = p.weekday === 'Sat' || p.weekday === 'Sun';
  const today = lastCompletedSessionDate(now);
  if (weekend || today !== p.date) return today;
  if (p.hour * 60 + p.minute >= NIGHTLY_DUE_MIN + graceMin) return today;
  let d = prevDay(p.date);
  while (isWeekend(d)) d = prevDay(d);
  return d;
}
