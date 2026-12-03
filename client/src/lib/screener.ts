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
  stg?: string // draft phase-model stage
}
export const FILTER_KEYS = ['q', 'sig', 'news', 'trend', 'rsi', 'sec', 'size', 'adv', 'ph', 'stg', 'held', 'fav'] as const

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
  if (f.stg && r.stage !== f.stg) return false
  if (f.held && !ctx.held.has(r.symbol)) return false
  if (f.fav && !ctx.favs.has(r.symbol)) return false
  return true
}

export const activeCount = (f: Filters) => FILTER_KEYS.filter((k) => f[k] !== undefined && f[k] !== '').length

export interface Preset { id: string; label: string; tip: string; q: Query }
/** Built-in views: plain filter combinations, not strategy rules. */
export const PRESETS: Preset[] = [
  { id: 'signals', label: 'Signals now', tip: 'Any registered strategy has a paper signal on the latest close', q: { sig: 'any' } },
  { id: 'oversold', label: 'Oversold in uptrend', tip: 'Close above the 200-day average and RSI(2) at or below 10', q: { trend: 'up', rsi: '10' } },
  { id: 'veto', label: 'News vetoes', tip: 'Bad-category news in the last 3 sessions that was not absorbed', q: { news: 'veto' } },
  { id: 'absorbed', label: 'Absorbed bad news', tip: 'Heavy bad news but the price barely moved (absorption)', q: { news: 'absorbed' } },
  { id: 'held', label: 'Held', tip: 'Open positions in any paper account', q: { held: '1' } },
  { id: 'favs', label: 'Favourites', tip: 'Stocks you starred (stored in this browser)', q: { fav: '1' } },
]

export const SAVED_KEY = 'lquid.views.v1'
export const FAV_KEY = 'lquid.favs.v1'
export const COLS_KEY = 'lquid.stocks.cols.v1'

/** One strategy's state on a scan row; tolerant of a strategy that is registered but absent from an older scan row. */
export interface StrategyCell { state: 'signal' | 'rules' | 'na'; passed: number | null; total: number | null; score: number | null; text: string }
export function strategyCell(row: any, id: string): StrategyCell {
  const s = row?.strategies?.[id]
  if (!s || typeof s.total !== 'number' || s.total <= 0) return { state: 'na', passed: null, total: null, score: null, text: 'n/a' }
  if (s.signal) return { state: 'signal', passed: s.passed, total: s.total, score: 100, text: 'signal' }
  return { state: 'rules', passed: s.passed, total: s.total, score: (100 * s.passed) / s.total, text: `${s.passed}/${s.total}` }
}

/** Human labels for the active-filter chips. `strategies` is the registered list ({id, short}). */
export function filterChips(f: Filters, strategies: { id: string; short: string }[]): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = []
  const add = (key: string, label: string) => out.push({ key, label })
  const val = (k: keyof Filters) => (f[k] !== undefined && f[k] !== '' ? String(f[k]) : '')
  if (val('q')) add('q', `Search: ${val('q')}`)
  if (val('sig')) add('sig', val('sig') === 'any' ? 'Any strategy signalling' : `Signal: ${strategies.find((s) => s.id === val('sig'))?.short ?? val('sig')}`)
  if (val('news')) add('news', `News: ${{ veto: 'veto', absorbed: 'absorbed', bad: 'any bad news', clean: 'no bad news' }[val('news')] ?? val('news')}`)
  if (val('trend')) add('trend', `Trend: ${val('trend') === 'up' ? 'above' : 'below'} 200-day`)
  if (val('rsi')) add('rsi', `RSI(2) ≤ ${val('rsi')}`)
  if (val('sec')) add('sec', `Sector: ${val('sec')}`)
  if (val('size')) add('size', `Size: ${val('size')}`)
  if (val('adv')) add('adv', `$ volume ≥ $${val('adv')}M/day`)
  if (val('ph')) add('ph', `Phase: ${val('ph')}`)
  if (val('stg')) add('stg', `Stage: ${STAGE_LABEL[val('stg')] ?? val('stg')}`)
  if (val('held')) add('held', 'Held')
  if (val('fav')) add('fav', 'Favourites')
  return out
}

/** Draft phase-model stages (docs/LQUID-PHASE-MODEL-SPEC.md). Display only. */
export const STAGE_LABEL: Record<string, string> = {
  UPTREND: 'Uptrend', TOPPING: 'Topping', DOWNTREND: 'Downtrend', BASING_ON_SHELF: 'Basing on shelf', EARLY_RECOVERY: 'Early recovery', UNCLEAR: 'Unclear',
}
export const STAGE_CLASS: Record<string, string> = {
  UPTREND: 'text-lq-soft bg-lq-green/15 ring-lq-green/40',
  TOPPING: 'text-amber-200 bg-amber-500/10 ring-amber-400/30',
  DOWNTREND: 'text-rose-300 bg-rose-500/10 ring-rose-400/30',
  BASING_ON_SHELF: 'text-sky-300 bg-sky-500/10 ring-sky-400/30',
  EARLY_RECOVERY: 'text-emerald-200 bg-emerald-500/10 ring-emerald-400/30',
  UNCLEAR: 'text-lq-muted bg-white/5 ring-white/10',
}
