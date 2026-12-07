/** US-equity session helpers in America/New_York.
 *
 * Since Sun Dec 6, 2026 9:00 PM ET the listed US exchanges trade 23/5:
 * night 9:00 PM–4:00 AM ET (limit orders only), pre-market 4:00–9:30,
 * core (regular) 9:30–4:00 (1:00 PM on early-close days), after-hours until 8:00 PM,
 * then a daily pause 8:00–9:00 PM. The week runs Sunday 9:00 PM through Friday 8:00 PM.
 * Opening and closing crosses are unchanged. US market holidays are still observed.
 *
 * Paper fills, the morning open-fill, the hourly/4h ladder and the official position
 * mark stay on the core session. Extended-session prices are display/information only.
 */
const TZ = 'America/New_York';

/** NYSE full closures (published exchange calendar). Keep in sync with client/src/lib/live/bell.ts. */
export const NYSE_HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);
/** NYSE early closes (13:00 ET). Keep in sync with client/src/lib/live/bell.ts. */
export const NYSE_EARLY = new Set(['2026-11-27', '2026-12-24', '2027-11-26']);

export function etParts(now = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  return { date: `${p.year}-${p.month}-${p.day}`, hour, minute: Number(p.minute), weekday: p.weekday as string };
}

export function etDateOf(ts: Date): string {
  return etParts(ts).date;
}

export function addDay(d: string, k = 1): string {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
}

export function isWeekendDate(d: string): boolean {
  const wd = new Date(d + 'T12:00:00Z').getUTCDay();
  return wd === 0 || wd === 6;
}

/** A regular-session (core) trading day: weekday and not a full-closure holiday. */
export function isSessionDay(d: string): boolean {
  return !isWeekendDate(d) && !NYSE_HOLIDAYS.has(d);
}

export function prevSessionDay(d: string): string {
  let x = addDay(d, -1);
  while (!isSessionDay(x)) x = addDay(x, -1);
  return x;
}

export function nextSessionDay(d: string): string {
  let x = addDay(d, 1);
  while (!isSessionDay(x)) x = addDay(x, 1);
  return x;
}

/** Core-session close hour/minute ET (13:00 on early-close days, else 16:00). */
export function coreCloseHm(d: string): { hour: number; minute: number } {
  return NYSE_EARLY.has(d) ? { hour: 13, minute: 0 } : { hour: 16, minute: 0 };
}

export type SessionName = 'night' | 'pre' | 'core' | 'post' | 'pause' | 'closed';

export interface SessionInfo {
  name: SessionName;
  label: string;
  hours: string;
  /** True in night, pre-market, core or after-hours (any 23/5 trading stretch). */
  trading: boolean;
  isCore: boolean;
  isExtended: boolean;
  /** Overnight (9 PM–4 AM) is limit-orders only. */
  limitOnly: boolean;
}

const NIGHT: SessionInfo = { name: 'night', label: 'Overnight', hours: '9:00 PM to 4:00 AM ET', trading: true, isCore: false, isExtended: true, limitOnly: true };
const PRE: SessionInfo = { name: 'pre', label: 'Pre-market', hours: '4:00 to 9:30 AM ET', trading: true, isCore: false, isExtended: true, limitOnly: false };
const POST: SessionInfo = { name: 'post', label: 'After-hours', hours: 'close to 8:00 PM ET', trading: true, isCore: false, isExtended: true, limitOnly: false };
const PAUSE: SessionInfo = { name: 'pause', label: 'Daily pause', hours: '8:00 to 9:00 PM ET', trading: false, isCore: false, isExtended: false, limitOnly: false };
const CLOSED: SessionInfo = { name: 'closed', label: 'Market closed', hours: '', trading: false, isCore: false, isExtended: false, limitOnly: false };

function coreInfo(d: string): SessionInfo {
  const early = NYSE_EARLY.has(d);
  return { name: 'core', label: 'Regular hours', hours: early ? '9:30 AM to 1:00 PM ET (early close)' : '9:30 AM to 4:00 PM ET', trading: true, isCore: true, isExtended: false, limitOnly: false };
}

/**
 * The current 23/5 US-equity session (or the 8–9 PM pause / weekend / holiday close).
 * Display and scheduling only — paper fills stay on the core session.
 */
export function sessionOf(now = new Date()): SessionInfo {
  const p = etParts(now);
  const hm = p.hour * 60 + p.minute;
  const d = p.date;
  if (isSessionDay(d)) {
    const open = 9 * 60 + 30;
    const closeHm = coreCloseHm(d);
    const close = closeHm.hour * 60 + closeHm.minute;
    if (hm >= open && hm < close) return coreInfo(d);
    if (hm >= 4 * 60 && hm < open) return PRE;
    if (hm >= close && hm < 20 * 60) return POST;
    if (hm >= 20 * 60 && hm < 21 * 60) return PAUSE;
    if (hm < 4 * 60) return NIGHT;
  }
  if (hm >= 21 * 60 && isSessionDay(addDay(d, 1))) return NIGHT;
  if (NYSE_HOLIDAYS.has(d)) return { ...CLOSED, label: 'Market holiday' };
  if (p.weekday === 'Sat' || p.weekday === 'Sun' || (p.weekday === 'Fri' && hm >= 21 * 60)) return { ...CLOSED, label: 'Weekend' };
  return CLOSED;
}

/**
 * Last date whose daily (core-session) bar is final. Today counts only after 16:30 ET
 * on a session day (bars before that are still forming). Holidays and weekends walk back
 * to the previous session day.
 */
export function lastCompletedSessionDate(now = new Date()): string {
  const p = etParts(now);
  if (isSessionDay(p.date) && (p.hour > 16 || (p.hour === 16 && p.minute >= 30))) return p.date;
  return prevSessionDay(p.date);
}

function prevDay(d: string): string {
  return addDay(d, -1);
}

/** True on a core session day after 17:00 ET (daily job window). False on weekends and holidays. */
export function isAfterCloseWindow(now = new Date()): boolean {
  const p = etParts(now);
  return isSessionDay(p.date) && p.hour >= 17;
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
  const today = lastCompletedSessionDate(now);
  if (!isSessionDay(p.date) || today !== p.date) return today;
  if (p.hour * 60 + p.minute >= NIGHTLY_DUE_MIN + graceMin) return today;
  return prevSessionDay(p.date);
}
