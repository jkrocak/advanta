/** Pure helpers for sortable / filterable / pageable / exportable tables. Unit-tested in table.spec.ts. */

export type Dir = 'asc' | 'desc'

export interface Col<R = any> {
  key: string
  label: string
  tip?: string // header tooltip: what the metric means
  get: (r: R) => any // sort / filter / csv value (number | string | boolean | null)
  fmt?: (v: any, r: R) => string // display (and csv if no csv getter)
  csv?: (r: R) => string | number | null
  align?: 'left' | 'right'
  sortable?: boolean
  default?: boolean // visible by default
  sticky?: boolean
}

const isMissing = (v: any) => v == null || (typeof v === 'number' && !isFinite(v)) || v === ''

/** Ascending compare with missing values always last (regardless of direction). */
export function compareValues(a: any, b: any, dir: Dir): number {
  const ma = isMissing(a), mb = isMissing(b)
  if (ma || mb) return ma && mb ? 0 : ma ? 1 : -1
  let c: number
  if (typeof a === 'number' && typeof b === 'number') c = a - b
  else if (typeof a === 'boolean' && typeof b === 'boolean') c = Number(a) - Number(b)
  else c = String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' })
  return dir === 'asc' ? c : -c
}

/** Stable sort by one column. */
export function sortRows<R>(rows: R[], col: Col<R> | undefined, dir: Dir): R[] {
  if (!col) return rows
  return rows.map((r, i) => [r, i] as const).sort((x, y) => compareValues(col.get(x[0]), col.get(y[0]), dir) || x[1] - y[1]).map((x) => x[0])
}

export function pageCount(total: number, size: number) {
  return Math.max(1, Math.ceil(total / Math.max(1, size)))
}
export function clampPage(page: number, total: number, size: number) {
  return Math.min(Math.max(1, Math.floor(page) || 1), pageCount(total, size))
}
export function paginate<R>(rows: R[], page: number, size: number): R[] {
  const p = clampPage(page, rows.length, size)
  return rows.slice((p - 1) * size, p * size)
}

const csvCell = (v: any) => {
  if (v == null) return ''
  const s = typeof v === 'number' ? (isFinite(v) ? String(v) : '') : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
/** CSV of the given (already filtered + sorted) rows and visible columns. */
export function toCsv<R>(cols: Col<R>[], rows: R[]): string {
  const head = cols.map((c) => csvCell(c.label)).join(',')
  const body = rows.map((r) => cols.map((c) => csvCell(c.csv ? c.csv(r) : c.fmt ? c.fmt(c.get(r), r) : c.get(r))).join(','))
  return [head, ...body].join('\r\n') + '\r\n'
}

// ---------------- URL state ----------------
export type Query = Record<string, string | undefined>
/** Read only known keys from a query object; unknown or empty values are dropped. */
export function pickQuery(q: Record<string, any>, keys: string[]): Query {
  const out: Query = {}
  for (const k of keys) {
    const v = Array.isArray(q[k]) ? q[k][0] : q[k]
    if (v != null && v !== '') out[k] = String(v)
  }
  return out
}
/** Merge changes into a query; undefined / empty removes the key. */
export function mergeQuery(q: Record<string, any>, changes: Query): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(q)) if (v != null) out[k] = Array.isArray(v) ? String(v[0]) : String(v)
  for (const [k, v] of Object.entries(changes)) {
    if (v == null || v === '') delete out[k]
    else out[k] = v
  }
  return out
}

export const clampInt = (v: any, lo: number, hi: number, dflt: number) => {
  const n = parseInt(String(v), 10)
  return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt
}

// ---------------- generic row filter (symbol text + one category + date range) ----------------
export interface RowFilter { q?: string; cat?: string; from?: string; to?: string }
export interface RowAccess<R> { text: (r: R) => string; cat?: (r: R) => string | null | undefined; date?: (r: R) => string | null | undefined }
/** ISO yyyy-mm-dd strings compare lexicographically; from/to are inclusive. */
export function filterRows<R>(rows: R[], f: RowFilter, a: RowAccess<R>): R[] {
  const q = (f.q || '').trim().toLowerCase()
  return rows.filter((r) => {
    if (q && !a.text(r).toLowerCase().includes(q)) return false
    if (f.cat && a.cat && a.cat(r) !== f.cat) return false
    if ((f.from || f.to) && a.date) {
      const d = a.date(r)
      if (!d) return false
      if (f.from && d < f.from) return false
      if (f.to && d > f.to) return false
    }
    return true
  })
}
