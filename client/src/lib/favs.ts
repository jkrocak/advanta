import { FAV_KEY } from './screener'

/** Browser-local favourites (same key the Stocks screener uses). Pure helpers so the toggle is testable. */
type Store = Pick<Storage, 'getItem' | 'setItem'> | null | undefined

export function readFavs(s: Store): Set<string> {
  try {
    const v = JSON.parse(s?.getItem(FAV_KEY) || '[]')
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

/** Toggle one symbol against what is stored now (a change made on another tab is kept). Returns the new state. */
export function toggleFavIn(s: Store, sym: string): boolean {
  const n = readFavs(s)
  const on = !n.has(sym)
  on ? n.add(sym) : n.delete(sym)
  try { s?.setItem(FAV_KEY, JSON.stringify([...n])) } catch { /* storage full or blocked: state just isn't kept */ }
  return on
}
