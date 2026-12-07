/**
 * "Caps bound" line (display only, CC-31): how often the shared portfolio caps blocked a signal (skipped) or cut a
 * fill below its risk budget (trimmed) over the last few sessions, from `pf.capBinds`. The short text keeps the caps
 * that bind in a selloff (open risk, sleeve full) plus any other cap that blocked; the hover names every trade.
 */
export interface CapBindRow { cap: string; blocked: number; trimmed: number; names?: string[] }
export interface CapBinds { sessions: number; from: string | null; to: string | null; rows: CapBindRow[] }
export interface CapLine { has: boolean; label: string; text: string; title: string }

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
  const title = [`${label}${span} (paper; skipped = blocked, trimmed = size cut by the cap)`, ...(lines.length ? lines : ['none'])].join('\n')
  return { has: shown.length > 0, label, text: text || 'none', title }
}
