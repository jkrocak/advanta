/**
 * "Caps bound" line (display only, CC-31): how often the shared portfolio caps blocked a signal (skipped) or cut a
 * fill below its risk budget (trimmed) over the last few sessions, from `pf.capBinds`. The short text keeps the caps
 * that bind in a selloff (open risk, sleeve full) plus any other cap that blocked; the hover names every trade.
 */
export interface CapBindRow { cap: string; blocked: number; trimmed: number; names?: string[] }
export interface TrailRow { symbol: string; cap: string; day: string; pct: number; lastDay?: string }
export interface SkipTrail { n: number; up: number; down: number; avgPct: number | null; rows: TrailRow[] }
export interface CapBinds { sessions: number; from: string | null; to: string | null; rows: CapBindRow[]; trail?: SkipTrail | null }
export interface CapLine { has: boolean; label: string; text: string; title: string; since: string }

const pc = (x: number) => `${x > 0 ? '+' : x < 0 ? '\u2212' : ''}${Math.abs(x * 100).toFixed(1)}%`

/** "Skipped since" (display only): how the cap-skipped signals moved from the skip day open to the latest close. */
export function sinceLine(t: SkipTrail | null | undefined): { text: string; lines: string[] } {
  if (!t?.n || t.avgPct == null) return { text: '', lines: [] }
  const text = `skipped since avg ${pc(t.avgPct)} (${t.up} up, ${t.down} down)`
  const last = t.rows.map((r) => r.lastDay).filter(Boolean).sort().pop()
  const lines = [`Skipped since (skip day open to ${last ? `${last} close` : 'latest close'}; learning only, no rule change):`, ...t.rows.map((r) => `${r.symbol} ${pc(r.pct)} · ${r.cap} on ${r.day}`)]
  return { text, lines }
}

const KEY = ['open risk cap', 'sleeve full']

export function capLine(cb: CapBinds | null | undefined): CapLine {
  const rows = Array.isArray(cb?.rows) ? cb!.rows : []
  const n = cb?.sessions ?? 0
  const label = `Caps bound · last ${n} session${n === 1 ? '' : 's'}`
  const part = (r: CapBindRow) => [r.blocked ? `${r.blocked} skipped` : '', r.trimmed ? `${r.trimmed} trimmed` : ''].filter(Boolean).join(', ')
  const shown = rows.filter((r) => (KEY.includes(r.cap) && (r.blocked || r.trimmed)) || r.blocked > 0)
  const text = shown.map((r) => `${r.cap} ${part(r)}`).join(' · ')
  const span = cb?.from && cb?.to ? (cb.from === cb.to ? ` (${cb.from})` : ` (${cb.from} to ${cb.to})`) : ''
  const lines = rows.filter((r) => r.blocked || r.trimmed).map((r) => `${r.cap}: ${part(r)}${r.names?.length ? ` · ${r.names.join(', ')}` : ''}`)
  const since = sinceLine(cb?.trail)
  const title = [`${label}${span} (paper; skipped = blocked, trimmed = size cut by the cap)`, ...(lines.length ? lines : ['none']), ...(since.lines.length ? ['', ...since.lines] : [])].join('\n')
  return { has: shown.length > 0, label, text: text || 'none', title, since: since.text }
}
