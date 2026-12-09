/**
 * Earnings flag on Live floor cards (display only, Dec 9, 2026): a small gold "E" countdown on a Potential Buys or
 * In Trades card when that stock reports within EARN_DAYS calendar days, from the stored Nasdaq earnings calendar
 * (`pf.earningsAhead`, server `EarningsService.upcoming`). Report days are as Nasdaq lists them; nothing is estimated.
 * Today's pre-market report stops showing once the regular session opens (9:30 ET), today's after-hours one at 8 PM ET. Never feeds a decision. Pure.
 */
export interface EarnRow { symbol: string; date: string; time?: string | null }
export interface EarnTag { label: string; short: string; soon: boolean; title: string }

export const EARN_DAYS = 7

const etParts = (now: number) => {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const p: Record<string, string> = {}
  for (const x of f.formatToParts(new Date(now))) p[x.type] = x.value
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute }
}
const days = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5)
const WHEN: Record<string, string> = { 'pre-market': 'before the open', 'after-hours': 'after the close' }
const dayName = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** symbol -> next report row within EARN_DAYS (the earliest one that still counts). */
export function earnMap(rows: EarnRow[] | null | undefined, now: number, within = EARN_DAYS): Map<string, EarnTag> {
  const out = new Map<string, EarnTag>()
  if (!Array.isArray(rows)) return out
  const { date: today, min } = etParts(now)
  const sorted = rows.filter((r) => r && r.symbol && /^\d{4}-\d{2}-\d{2}$/.test(r.date)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  for (const r of sorted) {
    if (out.has(r.symbol)) continue
    const k = days(today, r.date)
    if (k < 0 || k > within) continue
    if (k === 0 && r.time === 'pre-market' && min >= 570) continue // reported; the regular session is open
    if (k === 0 && r.time === 'after-hours' && min >= 1200) continue // reported; the after-hours session is over (8 PM ET)
    const when = WHEN[r.time ?? ''] ?? 'time not given'
    const label = k === 0 ? 'E today' : k === 1 ? 'E tmrw' : `E ${k}d`
    out.set(r.symbol, { label, short: k === 0 ? 'E0' : `E${k}`, soon: k <= 1, title: `Earnings ${k === 0 ? 'today' : dayName(r.date)}, ${when} (Nasdaq calendar). Display only, no rule change.` })
  }
  return out
}
