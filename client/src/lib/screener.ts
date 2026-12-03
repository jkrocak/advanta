import type { Query } from './table'

/** Stocks-screener filters. All fields optional; AND semantics. Serialised to the URL. */
export interface Filters {
  q?: string // ticker or company name
  sig?: string // 'any' | strategy id
  news?: string // 'veto' | 'absorbed' | 'bad' | 'clean'
  trend?: string // 'up' | 'down'  (close vs 200-day)
  rsi?: string // RSI(2) at or below
  sec?: string // sector
  size?: string // mega | large | mid | small | micro
  adv?: string // min 50-day $ volume, millions
  ph?: string // phase
  held?: string // '1'
  fav?: string // '1'
}
export const FILTER_KEYS = ['q', 'sig', 'news', 'trend', 'rsi', 'sec', 'size', 'adv', 'ph', 'held', 'fav'] as const

export interface Ctx {
  held: Set<string>
  favs: Set<string>
}

/** Row fields used: symbol, name, signals[], aboveSma200, rsi2, sector, sizeBucket, adv50, phase, news{veto,absorption,bad}. */
export function matches(r: any, f: Filters, ctx: Ctx): boolean {
  if (f.q) {
    const q = f.q.trim().toLowerCase()
    if (!(String(r.symbol).toLowerCase().includes(q) || String(r.name ?? '').toLowerCase().includes(q))) return false
  }
  if (f.sig) {
    const sigs: string[] = r.signals || []
    if (f.sig === 'any' ? !sigs.length : !sigs.includes(f.sig)) return false
  }
  if (f.news) {
    const n = r.news
    if (f.news === 'veto' && !n?.veto) return false
    if (f.news === 'absorbed' && !n?.absorption) return false
    if (f.news === 'bad' && !(n?.bad > 0)) return false
    if (f.news === 'clean' && !(n && n.bad === 0)) return false
  }
  if (f.trend === 'up' && !r.aboveSma200) return false
  if (f.trend === 'down' && r.aboveSma200) return false
  if (f.rsi !== undefined && f.rsi !== '') {
    const max = parseFloat(f.rsi)
    if (isFinite(max) && !(r.rsi2 != null && r.rsi2 <= max)) return false
  }
  if (f.sec && r.sector !== f.sec) return false
  if (f.size && r.sizeBucket !== f.size) return false
  if (f.adv) {
    const min = parseFloat(f.adv)
    if (isFinite(min) && !(r.adv50 != null && r.adv50 >= min * 1e6)) return false
  }
  if (f.ph && r.phase !== f.ph) return false
  if (f.held && !ctx.held.has(r.symbol)) return false
  if (f.fav && !ctx.favs.has(r.symbol)) return false
  return true
}

export const activeCount = (f: Filters) => FILTER_KEYS.filter((k) => f[k] !== undefined && f[k] !== '').length

export interface Preset { id: string; label: string; tip: string; q: Query }
/** Built-in views: plain filter combinations, not strategy rules. */
export const PRESETS: Preset[] = [
  { id: 'signals', label: 'Signals now', tip: 'Any of the four locked strategies has a buy signal on the latest close', q: { sig: 'any' } },
  { id: 'oversold', label: 'Oversold in uptrend', tip: 'Close above the 200-day average and RSI(2) at or below 10', q: { trend: 'up', rsi: '10' } },
  { id: 'veto', label: 'News vetoes', tip: 'Bad-category news in the last 3 sessions that was not absorbed', q: { news: 'veto' } },
  { id: 'absorbed', label: 'Absorbed bad news', tip: 'Heavy bad news but the price barely moved (absorption)', q: { news: 'absorbed' } },
  { id: 'held', label: 'Held', tip: 'Open positions in any paper account', q: { held: '1' } },
  { id: 'favs', label: 'Favourites', tip: 'Stocks you starred (stored in this browser)', q: { fav: '1' } },
]

export const SAVED_KEY = 'lquid.views.v1'
export const FAV_KEY = 'lquid.favs.v1'
export const COLS_KEY = 'lquid.stocks.cols.v1'
