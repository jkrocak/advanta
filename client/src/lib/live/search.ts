/**
 * LQ-12: find a watched stock by ticker or company name on the main screen (display only).
 * Typing anywhere on the floor opens the search; tablets and phones use the search button.
 */

export interface SearchStock {
  symbol: string
  name: string
  /** last price (latest close when nothing fresher is known) */
  price?: number | null
  /** today's move as a fraction (0.012 = +1.2%) */
  day?: number | null
  /** 'trade' = in a paper trade, 'buy' = a potential buy, none = watched only */
  tag?: 'trade' | 'buy' | null
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Matches by ticker and company name. Order: exact ticker, ticker starts with, name starts with, a word in the name
 * starts with, ticker contains, name contains; ties go to the shorter ticker, then A–Z.
 */
export function searchStocks<T extends SearchStock>(list: T[], query: string, limit = 8): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const qs = squash(q)
  const scored: { s: T; rank: number }[] = []
  for (const s of list) {
    const sym = s.symbol.toLowerCase(), symS = squash(s.symbol), name = (s.name || '').toLowerCase()
    let rank = -1
    if (sym === q || (qs && symS === qs)) rank = 0
    else if (sym.startsWith(q) || (qs && symS.startsWith(qs))) rank = 1
    else if (name.startsWith(q)) rank = 2
    else if (name.split(/[\s.,&()/-]+/).some((w) => w && w.startsWith(q))) rank = 3
    else if (sym.includes(q)) rank = 4
    else if (name.includes(q)) rank = 5
    if (rank >= 0) scored.push({ s, rank })
  }
  scored.sort((a, b) => a.rank - b.rank || a.s.symbol.length - b.s.symbol.length || a.s.symbol.localeCompare(b.s.symbol))
  return scored.slice(0, limit).map((x) => x.s)
}

export interface KeyLike {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  isComposing?: boolean
  repeat?: boolean
  target?: EventTarget | null
}

const TEXT_INPUTS = new Set(['', 'text', 'search', 'email', 'password', 'number', 'tel', 'url', 'date', 'datetime-local', 'month', 'time', 'week'])

/** True when the focus is in a field you type into (a form, the trade drawer's fields, a login box). */
export function isTypingTarget(t: EventTarget | null | undefined): boolean {
  const el = t as (HTMLElement & { type?: string }) | null | undefined
  if (!el || typeof el !== 'object' || !('tagName' in el)) return false
  const tag = String(el.tagName).toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') return TEXT_INPUTS.has(String(el.type ?? '').toLowerCase())
  return !!el.isContentEditable
}

/** A plain letter or digit, typed outside any field, with no shortcut keys held: it starts a search. */
export function startsSearch(e: KeyLike): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return false
  if (!/^[a-z0-9]$/i.test(e.key)) return false
  return !isTypingTarget(e.target)
}
