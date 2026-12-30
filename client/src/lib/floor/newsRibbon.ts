/**
 * LQ-15 (Dec 29, Jeremy): the news ribbon carries news stories only, never what the floor already shows (price moves,
 * percent changes, fills, index readouts; the indices stay fixed on the right of the ribbon).
 *  - First: news on the stocks we are in, then on the stocks we may buy (Potential Buys), marked "In trade" / "Watching";
 *    a bearish story on one of them is flagged "Negative" and drawn in the down colour. At most 2 per stock.
 *  - Then market-wide stories (government and policy, the economy, big company moves, the market), taking turns by kind
 *    and newest first. A market-wide story that names one of our stocks moves up with them.
 *  - Each story shows its source and how long ago it was published; the same story from several outlets shows once
 *    ("Reuters +2").
 *  - A news source that is down is reported (newsGaps), never filled in: the ribbon keeps what it has.
 * The price-move filter and the same-story test are the server's (server/src/lquid/core/market-news.ts), copied here
 * for the per-stock headlines, which come from the older feed. Display only.
 * LQ-16: the AI read's lines (one per theme, tagged "AI read") lead when they touch one of our stocks; the rest come
 * right after our stocks' own news, before the market-wide stories.
 */
import type { FeedHeadline, TickerItem } from './ticker'
import { clip } from './ticker'

export type NewsKind = 'policy' | 'economy' | 'company' | 'markets'
/** one market-wide story from GET /lquid/news/market */
export interface WideStory { id: string; headline: string; source: string; publishedAt: string; kind: NewsKind; also?: string[]; symbols?: string[] }
/** one market-news source and whether it is answering (null: not tried yet) */
export interface NewsSource { id: string; label: string; ok: boolean | null; error?: string | null }
/** a ribbon story: `flag` marks our stocks (in a trade / on watch), `neg` flags bad news on them */
export interface NewsItem extends TickerItem { flag?: 'held' | 'watch'; neg?: boolean; kind?: NewsKind; /** LQ-16: an AI read line, the theme it opens */ ai?: string }
export interface NewsRibbonInput {
  /** per-stock headlines (the older feed) and its market-wide MarketWatch rows */
  news: FeedHeadline[]; market: FeedHeadline[]
  /** market-wide stories from the market-news collector */
  wide: WideStory[]
  held: string[]; watched: string[]
  now: number
  /** LQ-16: the AI read's lines (breakdownRibbon): those on our stocks lead, the rest follow our stocks' news */
  ai?: NewsItem[]
  max?: number
}

const MOVE = '(dip|dips|dipped|slip|slips|slipped|rise|rises|rose|rising|fall|falls|fell|falling|jump|jumps|jumped|slide|slides|slid|drop|drops|dropped|climb|climbs|climbed|surge|surges|surged|sink|sinks|sank|tumble|tumbles|tumbled|plunge|plunges|plunged|soar|soars|soared|gain|gains|gained|lose|loses|lost|edge|edges|edged|rally|rallies|rallied|slump|slumps|slumped|sell-?off|rebound|rebounds|rebounded|up|down|higher|lower)'
const SUBJECT = /\b(stocks?|shares|dow|s&p|nasdaq|russell|index|indexes|indices|futures|etfs?)\b/i
const NUM_MOVE = [new RegExp(`\\b${MOVE}\\b[^.]*?\\d+(\\.\\d+)?\\s?(%|percent|points?|pts)`, 'i'), new RegExp(`\\d+(\\.\\d+)?\\s?(%|percent|points?|pts)\\b[^.]*?\\b${MOVE}\\b`, 'i')]
const PRICE_RES = [
  /^(stock market today|stocks? (today|to watch)|stocks making the biggest moves|(pre-?market|after-?hours|midday|mid-day) (stock )?movers|biggest (stock )?movers|top (stock )?(gainers|losers)|markets? (wrap|close|open)|stock futures|dow futures|s&p 500 futures|nasdaq futures)\b/i,
  new RegExp(`^(the\\s+)?(us\\s+|u\\.s\\.\\s+)?(stocks?|stock futures|equities|dow|s&p 500|s&p|nasdaq|wall street)\\b.{0,40}?\\b(${MOVE.slice(1, -1)}|losing ground|gaining ground|mixed|flat|steady)\\b`, 'i'),
  /\bwhy\b.*\b(stock|shares)\b.*\b(is|are)\b.*\b(up|down|rising|falling|soaring|sinking|jumping|tumbling|plunging|surging|higher|lower)\b/i,
  /\b(stock|shares)\s+(is|are)\s+(trading\s+)?(up|down|higher|lower)\b.*\btoday\b/i,
  /\b(stocks?|shares|dow|s&p|nasdaq|bitcoin)\b.*\b(\w+ (straight|consecutive)|winning|losing)\s+(daily\s+|weekly\s+|monthly\s+)?(day|days|session|sessions|week|weeks|loss|losses|decline|declines|drop|drops|gain|gains|streak)\b/i, // a run of up or down days
  /\b(hits?|hit|reaches|reached|at)\s+(a\s+)?(new\s+|fresh\s+)?(record|52-week|all-time)\s+(high|low)s?\b/i,
]
/** a story that only reports a price move ("Nvidia stock falls 10%"): the floor already shows prices */
export function isPriceMove(title: string): boolean {
  return (SUBJECT.test(title) && NUM_MOVE.some((re) => re.test(title))) || PRICE_RES.some((re) => re.test(title))
}

/** a personal-finance advice column ("Should I dip into my 401(k)…", MarketWatch's Moneyist): not market news */
const ADVICE = [/\bmoneyist\b/i, /^(should|can|could|do|how (do|can|should)|what (should|do)|where should)\s+(i|we)\b/i, /\bmy (401\(k\)|ira|husband|wife|mother|mom|father|dad|son|daughter|kids|retirement|pension|savings|inheritance|sister|brother|parents)\b/i]
export function isAdvice(title: string): boolean {
  return ADVICE.some((re) => re.test(title))
}

const STOP = new Set('the a an and or of to in on for with as at by from is are was were be its it this that after over into amid says said say will new us u.s'.split(' '))
export function words(title: string): Set<string> {
  return new Set(title.toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9$]+/g, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w)))
}
const GENERIC = /^(\$?\d[\d.,]*[kmb]?|billion|million|trillion|invest|invests|investment|investments|deal|deals|stock|stocks|shares|market|markets|company|companies|plan|plans|year|next|week|today|report|reports|news|first|more|than|could|would|amid)$/
/** the same story told by two outlets (see the server's sameStory) */
export function sameStory(a: Set<string>, b: Set<string>): boolean {
  let n = 0, named = false
  for (const w of a) if (b.has(w)) { n++; if (!GENERIC.test(w)) named = true }
  const small = Math.min(a.size, b.size)
  if (!small || !named) return false
  return (n >= 4 && n / small >= 0.6) || (n >= 3 && n / small >= 0.5) || (n === small && small >= 2)
}

/**
 * How long ago: "just now", "25m ago", "3h ago", "2d ago". Minutes in steps of 5 (the ribbon takes new text only at the
 * end of a lap, so a finer clock would only churn it).
 */
export function ago(at: string | number | undefined, now: number): string {
  const t = typeof at === 'number' ? at : at ? Date.parse(at) : NaN
  if (!Number.isFinite(t)) return ''
  const m = Math.max(0, (now - t) / 60000)
  if (m < 5) return 'just now'
  if (m < 60) return `${Math.floor(m / 5) * 5}m ago`
  if (m < 48 * 60) return `${Math.floor(m / 60)}h ago`
  return `${Math.floor(m / 1440)}d ago`
}
/** "Reuters +2 · 3h ago": the outlet, how many others told the same story, the age */
const srcOf = (source: string | undefined, others: number, at: string | undefined, now: number) =>
  [source ? `${source}${others ? ` +${others}` : ''}` : '', ago(at, now)].filter(Boolean).join(' · ')

/** the outlet's name (LQ-15): the publisher when the feed gives one, else the feed's name made readable */
const FEED_NAME: Record<string, string> = { google: 'Google News', nasdaq: 'Nasdaq', yahoo: 'Yahoo Finance', alpaca: 'Benzinga', sec: 'SEC', marketwatch: 'MarketWatch' }
const outlet = (h: FeedHeadline) => h.publisher || (h.source ? FEED_NAME[h.source.toLowerCase()] ?? h.source : undefined)
const KIND_TAG: Record<NewsKind, string> = { policy: 'Policy', economy: 'Economy', company: 'Company', markets: 'Markets' }
const FOCUS_CAP = 2
const MAX_AGE = 36 * 3600e3

export function newsRibbon(x: NewsRibbonInput): NewsItem[] {
  const held = new Set(x.held), watched = new Set(x.watched)
  const told: { w: Set<string>; it: NewsItem }[] = []
  const per = new Map<string, number>()
  const when = (s?: string) => (s ? Date.parse(s) : 0) || 0
  /** a story already in the ribbon (the same one from another outlet): count the outlet on the first telling */
  const dup = (headline: string, source?: string) => {
    const w = words(headline)
    const hit = told.find((t) => sameStory(t.w, w))
    if (hit && source && (hit.it as any)._source !== source) (hit.it as any)._also = ((hit.it as any)._also ?? 0) + 1
    return { hit: !!hit, w }
  }
  const fresh = (at?: string) => !at || x.now - when(at) < MAX_AGE * 2 // per-stock news is fetched for 72 h; keep up to that

  // 1. our stocks: per-stock headlines, plus market-wide stories that name one of them
  type F = { sym: string; headline: string; source?: string; at?: string; neg: boolean; also: number }
  const focusRows: F[] = []
  for (const h of x.news) {
    if (!h.headline || h.broad || !(held.has(h.symbol) || watched.has(h.symbol)) || isPriceMove(h.headline) || isAdvice(h.headline) || !fresh(h.publishedAt)) continue
    focusRows.push({ sym: h.symbol, headline: h.headline, source: outlet(h), at: h.publishedAt, neg: h.label === 'bearish', also: 0 })
  }
  const wideLeft: WideStory[] = []
  for (const s of x.wide) {
    const sym = (s.symbols ?? []).find((v) => held.has(v)) ?? (s.symbols ?? []).find((v) => watched.has(v))
    if (sym) focusRows.push({ sym, headline: s.headline, source: s.source, at: s.publishedAt, neg: false, also: s.also?.length ?? 0 })
    else wideLeft.push(s)
  }
  const rank = (r: F) => (held.has(r.sym) ? 0 : 2) + (r.neg ? 0 : 1) // in a trade first, bad news first within each
  focusRows.sort((a, b) => rank(a) - rank(b) || when(b.at) - when(a.at))
  const out: NewsItem[] = []
  for (const r of focusRows) {
    if ((per.get(r.sym) ?? 0) >= FOCUS_CAP) continue
    const d = dup(r.headline, r.source)
    if (d.hit) continue
    per.set(r.sym, (per.get(r.sym) ?? 0) + 1)
    const it: NewsItem = { id: `f|${r.sym}|${r.headline.toLowerCase().slice(0, 60)}`, sym: r.sym, text: clip(r.headline), tone: r.neg ? 'down' : 'flat', flag: held.has(r.sym) ? 'held' : 'watch', neg: r.neg || undefined, src: '' }
    ;(it as any)._also = r.also; (it as any)._at = r.at; (it as any)._source = r.source
    told.push({ w: d.w, it }); out.push(it)
  }

  // 2. market-wide: the collector's stories and the older feed's MarketWatch rows, one queue per kind, newest first
  const queues: Record<NewsKind, NewsItem[]> = { policy: [], economy: [], company: [], markets: [] }
  const wideRows = [
    ...wideLeft.map((s) => ({ headline: s.headline, source: s.source, at: s.publishedAt, kind: s.kind, also: s.also?.length ?? 0 })),
    ...x.market.filter((h) => h.headline).map((h) => ({ headline: h.headline, source: outlet(h), at: h.publishedAt, kind: 'markets' as NewsKind, also: 0 })),
  ].filter((r) => !isPriceMove(r.headline) && !isAdvice(r.headline) && (!r.at || x.now - when(r.at) < MAX_AGE)).sort((a, b) => when(b.at) - when(a.at))
  for (const r of wideRows) {
    const d = dup(r.headline, r.source)
    if (d.hit) continue
    const it: NewsItem = { id: `w|${r.headline.toLowerCase().slice(0, 60)}`, sym: KIND_TAG[r.kind] ?? 'News', text: clip(r.headline), tone: 'flat', kind: r.kind, src: '' }
    ;(it as any)._also = r.also; (it as any)._at = r.at; (it as any)._source = r.source
    told.push({ w: d.w, it }); queues[r.kind]?.push(it)
  }
  const order: NewsKind[] = ['policy', 'company', 'economy', 'markets']
  // LQ-16: AI read lines on our stocks lead the ribbon, the others come after our stocks' own news
  const ai = x.ai ?? []
  out.unshift(...ai.filter((a) => a.flag))
  out.splice(out.length, 0, ...ai.filter((a) => !a.flag))
  const cap = x.max ?? 40
  for (let i = 0; out.length < cap && order.some((k) => queues[k].length); i++) { const it = queues[order[i % order.length]].shift(); if (it) out.push(it) }

  // sources last: each telling counted once all the outlets are known
  return out.slice(0, cap).map((it) => {
    if (it.ai) return it // its source line is already written
    const a = it as any, { _also, _at, _source, ...rest } = a
    return { ...rest, src: srcOf(_source, _also ?? 0, _at, x.now) } as NewsItem
  })
}

/**
 * Which news is missing, for a quiet note on the ribbon (never filled in): the whole market-news feed when its request
 * failed or never answered, or the sources that are down.
 */
export function newsGaps(sources: NewsSource[] | null, failed: { market?: boolean; stocks?: boolean }): { text: string; title: string } | null {
  const down = (sources ?? []).filter((s) => s.ok === false)
  const parts: string[] = []
  if (failed.stocks) parts.push('stock news')
  if (failed.market) parts.push('market news')
  if (parts.length) return { text: parts.length === 2 ? 'News feeds unavailable' : `${parts[0][0].toUpperCase()}${parts[0].slice(1)} unavailable`, title: `Not answering right now: ${parts.join(', ')}. The ribbon shows what it already has.` }
  if (!down.length) return null
  return {
    text: down.length === 1 ? `${down[0].label} news unavailable` : `${down.length} news sources unavailable`,
    title: `Not answering right now: ${down.map((s) => s.label).join(', ')}. The ribbon shows what the other sources have; nothing is filled in.`,
  }
}
