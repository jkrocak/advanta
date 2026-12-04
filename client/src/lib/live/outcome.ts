/**
 * Waiting-list outcome text for a settled provisional row (pure; used by ProvisionalList.vue).
 *
 * Daily rows move to the review section at the first watch step at or after 09:25 ET (8:25 CT), i.e. a few minutes
 * BEFORE the open. Their order is still pending then, and it stays pending until the morning open-fill job records the
 * fill shortly after 09:30 ET (or, as a fallback, the nightly). So the text says what is true at every point: pending
 * until the fill, then filled / skipped / cancelled / vetoed with the reason. The section is titled with the signal
 * session, so a Monday morning shows Friday's rows as "Last session (Fri ...)", not "Yesterday".
 */
import { usd } from '../../format'
import { etParts, PENDING_LABEL } from './model'

const kindWord: Record<string, string> = { skipped: 'Skipped', cancelled: 'Cancelled', vetoed: 'Vetoed' }

/** Board (confirmed) rows and review rows share one wording. */
export function orderOutcome(r: any): string {
  if (r.filled) return `Filled ${usd(r.fillPrice)}`
  if (r.orderStatus === 'pending') return PENDING_LABEL
  if (kindWord[r.orderStatus]) return `${kindWord[r.orderStatus]}${r.skipReason ? ` · ${r.skipReason}` : ''}`
  return r.outcome || 'Confirmed'
}

const prevWeekday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); do t.setUTCDate(t.getUTCDate() - 1); while (t.getUTCDay() === 0 || t.getUTCDay() === 6); return t.toISOString().slice(0, 10) }
const dayLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** Title of the daily review section: "Yesterday (Thu, Dec 3)" only when it really was the previous session day. */
export function dailyReviewTitle(barKey: string | null | undefined, nowMs: number): string {
  if (!barKey || !/^\d{4}-\d{2}-\d{2}/.test(barKey)) return 'Yesterday'
  const d = barKey.slice(0, 10)
  return `${prevWeekday(etParts(nowMs).date) === d ? 'Yesterday' : 'Last session'} (${dayLabel(d)})`
}
