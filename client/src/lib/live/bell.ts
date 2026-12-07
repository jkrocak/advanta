/**
 * Opening-bell clock for the Live header (display only, never feeds trading). Regular NYSE hours in ET:
 * 9:30 to 16:00, 13:00 on early-close days, no session on weekends and on the full-closure holidays below.
 * The server's own clock and bars decide everything real; this only counts down to the next bell.
 */
import { etParts, etToMs } from './clock'

/** NYSE full closures (published exchange calendar). Display only; extend each year. */
export const NYSE_HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
])
/** NYSE early closes (13:00 ET). */
export const NYSE_EARLY = new Set(['2026-11-27', '2026-12-24', '2027-11-26'])

const WEEKEND = (w: string) => w === 'Sat' || w === 'Sun'
export const addDay = (d: string, k: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10) }
const wdOf = (d: string) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T12:00:00Z').getUTCDay()]
export const isSessionDay = (d: string) => !WEEKEND(wdOf(d)) && !NYSE_HOLIDAYS.has(d)
const closeOf = (d: string) => etToMs(d, NYSE_EARLY.has(d) ? 13 : 16, 0)

export interface Bell {
  state: 'open' | 'closed'
  /** the next bell (close while open, open while closed) */
  at: number
  /** 0..1 through the current stretch (session, or the closed gap since the last close) */
  frac: number
  /** short countdown: "10h 10m", "42m", "4:32" (under 10 min) */
  left: string
  /** under 10 minutes to the next bell */
  soon: boolean
  /** the bell just rang (first 60 s after it) */
  rang: 'open' | 'close' | null
  /** extended-hours session while the regular market is closed (23/5 trading from Dec 6, 2026), else null */
  ext: Ext
  /** hover text */
  title: string
}

/** Extended sessions in ET (display only): overnight 21:00 to 4:00 into a session day, pre-market 4:00 to 9:30, after-hours close to 20:00. */
export type Ext = 'overnight' | 'pre' | 'after' | 'pause' | null
export const EXT_LABEL: Record<Exclude<Ext, null>, string> = { overnight: 'Overnight', pre: 'Pre-market', after: 'After-hours', pause: 'Daily pause' }
const EXT_HOURS: Record<Exclude<Ext, null>, string> = { overnight: '9:00 PM to 4:00 AM ET', pre: '4:00 to 9:30 AM ET', after: 'close to 8:00 PM ET', pause: '8:00 to 9:00 PM ET' }

export function extOf(now: number): Ext {
  const d = etParts(now).date
  if (isSessionDay(d)) {
    if (now >= etToMs(d, 4, 0) && now < etToMs(d, 9, 30)) return 'pre'
    if (now >= closeOf(d) && now < etToMs(d, 20, 0)) return 'after'
    if (now >= etToMs(d, 20, 0) && now < etToMs(d, 21, 0)) return 'pause'
    if (now < etToMs(d, 4, 0)) return 'overnight'
  }
  if (now >= etToMs(d, 21, 0) && isSessionDay(addDay(d, 1))) return 'overnight'
  return null
}

function fmtLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  if (s < 600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const m = Math.ceil(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ${String(m % 60).padStart(2, '0')}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

const dayName = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })

export function bellOf(now: number): Bell {
  const today = etParts(now).date
  // last close at or before now, next open after now, and whether we're inside a session
  let d = today
  if (isSessionDay(d) && now >= etToMs(d, 9, 30) && now < closeOf(d)) {
    const open = etToMs(d, 9, 30), close = closeOf(d)
    const rang = now - open < 60e3 ? 'open' : null
    return { state: 'open', ext: null, at: close, frac: (now - open) / (close - open), left: fmtLeft(close - now), soon: close - now < 600e3, rang, title: `Market open · closing bell ${NYSE_EARLY.has(d) ? '1:00 PM' : '4:00 PM'} ET${NYSE_EARLY.has(d) ? ' (early close)' : ''}` }
  }
  let next = d
  if (!(isSessionDay(next) && now < etToMs(next, 9, 30))) { next = addDay(next, 1); while (!isSessionDay(next)) next = addDay(next, 1) }
  let prev = d
  if (!(isSessionDay(prev) && now >= closeOf(prev))) { prev = addDay(prev, -1); while (!isSessionDay(prev)) prev = addDay(prev, -1) }
  const at = etToMs(next, 9, 30), last = closeOf(prev)
  const rang = now - last < 60e3 ? 'close' : null
  const when = next === today ? 'today' : next === addDay(today, 1) ? 'tomorrow' : dayName(next)
  const ext = extOf(now)
  const why = ext === 'pause' ? 'Daily pause (8–9 PM ET)' : NYSE_HOLIDAYS.has(today) ? 'Market holiday' : WEEKEND(wdOf(today)) ? 'Weekend' : 'Market closed'
  const extTxt = ext && ext !== 'pause' ? ` · ${EXT_LABEL[ext]} session (${EXT_HOURS[ext]})` : ''
  return { state: 'closed', ext, at, frac: Math.min(1, Math.max(0, (now - last) / (at - last))), left: fmtLeft(at - now), soon: at - now < 600e3, rang, title: `${why} · opening bell ${when} 9:30 AM ET${extTxt}` }
}
