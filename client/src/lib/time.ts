/**
 * All instants come from the API as UTC ISO strings (Mongo Dates). They are shown in the viewer's own time zone:
 * no zone argument, so the browser decides. Market-session labels ('2026-12-03 10:30' ET keys) are never shown raw.
 */
export const asMs = (x: string | number | Date | null | undefined) => (x == null ? NaN : x instanceof Date ? x.getTime() : typeof x === 'number' ? x : Date.parse(x))
export const timeOf = (x: any) => (isFinite(asMs(x)) ? new Date(asMs(x)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—')
export const dayTimeOf = (x: any, now = Date.now()) => {
  const t = asMs(x)
  if (!isFinite(t)) return '—'
  const d = new Date(t)
  const same = d.toDateString() === new Date(now).toDateString()
  return same ? timeOf(t) : `${d.toLocaleDateString([], { weekday: 'short' })} ${timeOf(t)}`
}
export const ago = (x: any, now = Date.now()) => {
  const s = Math.max(0, Math.round((now - asMs(x)) / 1000))
  if (!isFinite(s)) return '—'
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}
export const mmss = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, Math.floor(sec) % 60)).padStart(2, '0')}`
