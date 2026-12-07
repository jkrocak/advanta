/** ET wall-clock helpers for the Live view (display only). */
export function etParts(t: number) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
  const p: any = {}
  for (const x of f.formatToParts(new Date(t))) p[x.type] = x.value
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour, minute: +p.minute, weekday: p.weekday as string }
}

/** Instant for an ET wall-clock time ('YYYY-MM-DD', hour, minute). */
export function etToMs(ymd: string, hour = 0, minute = 0): number {
  const [y, m, d] = ymd.split('-').map(Number)
  let t = Date.UTC(y, m - 1, d, hour + 5, minute)
  for (let k = 0; k < 2; k++) {
    const p = etParts(t)
    const got = Date.UTC(+p.date.slice(0, 4), +p.date.slice(5, 7) - 1, +p.date.slice(8, 10), p.hour, p.minute)
    t += Date.UTC(y, m - 1, d, hour, minute) - got
  }
  return t
}
