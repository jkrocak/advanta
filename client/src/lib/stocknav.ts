// Stock detail navigation (display only): the Stocks screener hands the detail page the list
// the user was looking at (filters + sort as a query string, and the symbols in shown order),
// so the detail page can offer "Back to list" and prev / next. Carried in router history state,
// so a direct link (no state) shows neither.

export interface StockNav { qs: string; symbols: string[] }

/** Build the payload the screener puts in history state when a row is opened. */
export function makeNav(query: Record<string, unknown>, symbols: string[]): StockNav {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    const one = Array.isArray(v) ? v[0] : v
    if (one != null && one !== '') p.set(k, String(one))
  }
  return { qs: p.toString(), symbols: symbols.filter((s) => typeof s === 'string' && s) }
}

/** Validate whatever is in history.state; anything malformed means "no list". */
export function readNav(state: unknown): StockNav | null {
  const n = (state as any)?.lqNav
  if (!n || typeof n.qs !== 'string' || !Array.isArray(n.symbols)) return null
  const symbols = n.symbols.filter((s: unknown) => typeof s === 'string' && s)
  return symbols.length ? { qs: n.qs, symbols } : null
}

export interface NavPos { index: number; total: number; prev: string | null; next: string | null }

/** Where this symbol sits in the list; null when it is not in it (then the page hides prev/next). */
export function navPosition(nav: StockNav | null, symbol: string): NavPos | null {
  if (!nav) return null
  const i = nav.symbols.findIndex((s) => s.toUpperCase() === symbol.toUpperCase())
  if (i < 0) return null
  return { index: i + 1, total: nav.symbols.length, prev: i > 0 ? nav.symbols[i - 1] : null, next: i < nav.symbols.length - 1 ? nav.symbols[i + 1] : null }
}

/** Back to the screener with the same filters / sort / page, or plain /stocks. */
export function backHref(nav: StockNav | null): string {
  return nav?.qs ? `/stocks?${nav.qs}` : '/stocks'
}

/** True when a key press should be left alone (typing in a field, or a modifier held). */
export function isTypingTarget(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null
  if (!t || typeof t.tagName !== 'string') return false
  return /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || !!t.isContentEditable
}

/** ← / → to prev / next; returns the symbol to open or null. */
export function arrowTarget(e: { key: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; target: EventTarget | null }, pos: NavPos | null): string | null {
  if (!pos || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isTypingTarget(e.target)) return null
  if (e.key === 'ArrowLeft') return pos.prev
  if (e.key === 'ArrowRight') return pos.next
  return null
}

/** Anchor id of a strategy's section on the Strategies page. */
export const strategyAnchor = (id: string) => `s-${id}`
/** The Strategies hub (Dec 14: Trades and Sleeves live inside it): one strategy, optionally on a tab (overview, trades, money, rules). */
export const strategyHref = (id: string, view?: 'overview' | 'trades' | 'money' | 'rules' | 'compare', extra: Record<string, string> = {}) =>
  `/strategy?${new URLSearchParams({ s: id, ...(view ? { view } : {}), ...extra }).toString()}`
