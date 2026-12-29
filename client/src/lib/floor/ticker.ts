/**
 * The ceiling ticker's items (market-state visuals, Phase A item 1): broad market info the app already has, split by
 * direction. Outside face = up (green), inside face = down (red). Read only: indices from the header's daily changes,
 * sectors from the sector summary, advancers/decliners counted from the per-symbol day changes. All changes are
 * fractions (0.01 = 1%). Unknown or missing values are skipped. Flat values (0.00% once rounded) go on the outside face
 * in a neutral colour. While the market is closed (the values are the last close), each face starts with a neutral
 * LAST CLOSE tag, so the drum never looks live. Presentation only.
 */
export type TickerTone = 'up' | 'down' | 'flat'
/** `sym` (bold, bright), `text` (the headline or message) and `src` (muted: source and time) draw as one item in the v9 strip. `id` dedupes. */
export interface TickerItem { text: string; tone: TickerTone; id?: string; sym?: string; src?: string }
export interface TickerItems { up: TickerItem[]; down: TickerItem[] }
export interface TickerInput {
  indices: { label: string; change: number | null | undefined }[]
  sectors: { short: string; day: number | null | undefined }[]
  bySymbol?: Record<string, { day: number | null | undefined } | null | undefined> | null
  /** the market is closed (the client's existing open/closed state): the values are the last close */
  closed?: boolean
}
/** The closed-market tag (neutral, first on each face). */
export const TICKER_CLOSED: TickerItem = { text: 'LAST CLOSE', tone: 'flat' }

/** The header's indices, as the ticker names them. */
export const TICKER_INDICES = [{ symbol: 'SPY', label: 'S&P 500' }, { symbol: 'QQQ', label: 'Nasdaq-100' }, { symbol: '^DJI', label: 'Dow' }]

const ok = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)
/** Two decimals, as the header shows them; anything that rounds to 0.00% is flat. */
const toneOf = (v: number): TickerTone => (Math.round(v * 10000) === 0 ? 'flat' : v > 0 ? 'up' : 'down')
const fmt = (v: number) => { const p = Math.round(v * 10000) / 100; return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(2)}%` }

/**
 * Order on each face: indices (header order), then the breadth count, then sectors by size of move (largest first).
 * Flat items close the outside face.
 */
export function tickerItems(x: TickerInput): TickerItems {
  const up: TickerItem[] = [], down: TickerItem[] = [], flat: TickerItem[] = []
  const put = (label: string, v: number) => { const t = toneOf(v), it = { text: `${label.toUpperCase()} ${fmt(v)}`, tone: t }; (t === 'up' ? up : t === 'down' ? down : flat).push(it) }
  for (const i of x.indices) if (ok(i.change)) put(i.label, i.change)
  let adv = 0, dec = 0
  for (const s of Object.values(x.bySymbol ?? {})) { const d = s?.day; if (!ok(d)) continue; if (d > 0) adv++; else if (d < 0) dec++ }
  if (adv) up.push({ text: `ADVANCERS ${adv}`, tone: 'up' })
  if (dec) down.push({ text: `DECLINERS ${dec}`, tone: 'down' })
  const secs = x.sectors.filter((s) => ok(s.day) && s.short).sort((a, b) => Math.abs(b.day!) - Math.abs(a.day!))
  for (const s of secs) put(s.short, s.day!)
  const tag = x.closed && (up.length || flat.length || down.length) ? [TICKER_CLOSED] : []
  return { up: [...tag, ...up, ...flat], down: down.length ? [...tag, ...down] : down }
}

/** A stable key: the scene redraws its ticker canvases only when this changes. */
export const tickerKey = (t: TickerItems) => [...t.up, { text: '|', tone: 'flat' } as TickerItem, ...t.down].map((i) => `${i.tone[0]}${i.sym ?? ''}${i.text}${i.src ?? ''}`).join('·')

/* ---------------------------------------------------------------------------------------------------------------
 * v9 ticker feed (Dec 9, Jeremy t2914u): real headlines first (the app's own news feeds: Yahoo / Google already
 * ingested, shown for the In Trades and Potential Buys symbols and the market), then key events (fills, new
 * positions, stops hit) and notable moves on held / watched names; index levels are a small minority. No repeats in a
 * loop (same headline text or id once), each news item carries its source and time. Display only.
 * --------------------------------------------------------------------------------------------------------------- */
export interface FeedHeadline { symbol: string; headline: string; source?: string; publisher?: string; publishedAt?: string; label?: string; score?: number; broad?: boolean }
export interface FeedEvent { id: string; sym: string; text: string; tone: TickerTone; at: number }
export interface FeedInput extends TickerInput {
  news: FeedHeadline[]; market: FeedHeadline[]; events: FeedEvent[]
  /** held (In Trades) and watched (Potential Buys) symbols */
  held: string[]; watched: string[]
  now: number
  max?: number
}
const MAXLEN = 78
export const clip = (t: string, n = MAXLEN) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length <= n ? x : x.slice(0, n - 1).replace(/[\s,;:.\-–—]+\S*$/, '').trimEnd() + '…' }
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 56)
/** "9:41 AM" today, "Dec 8, 3:15 PM" earlier; stable text (never "5m ago", so the strip is not redrawn each minute). */
export function stamp(at: number | string | undefined, now: number): string {
  const t = typeof at === 'number' ? at : at ? Date.parse(at) : NaN
  if (!Number.isFinite(t)) return ''
  const d = new Date(t), n = new Date(now)
  const clock = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return d.toDateString() === n.toDateString() ? clock : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${clock}`
}
const toneOfHeadline = (h: FeedHeadline): TickerTone => (h.label === 'bullish' ? 'up' : h.label === 'bearish' ? 'down' : 'flat')
export function tickerFeed(x: FeedInput): TickerItems {
  const seen = new Set<string>(), per = new Map<string, number>()
  const ok1 = (id: string, text: string, sym?: string, cap = 99) => {
    const k = norm(text) || id
    if (seen.has(id) || seen.has(k)) return false
    if (sym && (per.get(sym) ?? 0) >= cap) return false
    seen.add(id); seen.add(k); if (sym) per.set(sym, (per.get(sym) ?? 0) + 1)
    return true
  }
  const held = new Set(x.held), watched = new Set(x.watched)
  const when = (h: FeedHeadline) => (h.publishedAt ? Date.parse(h.publishedAt) : 0) || 0
  const byNew = (a: FeedHeadline, b: FeedHeadline) => when(b) - when(a)
  const src = (h: FeedHeadline) => [h.source, stamp(h.publishedAt, x.now)].filter(Boolean).join(' · ')
  // queues
  const focus: TickerItem[] = [], mkt: TickerItem[] = [], ev: TickerItem[] = [], mv: TickerItem[] = [], idx: TickerItem[] = []
  const focusNews = x.news.filter((h) => h.headline && (held.has(h.symbol) || watched.has(h.symbol))).sort((a, b) => (held.has(b.symbol) ? 1 : 0) - (held.has(a.symbol) ? 1 : 0) || byNew(a, b))
  for (const h of focusNews) { const text = clip(h.headline); if (ok1(`n|${h.symbol}|${norm(h.headline)}`, text, h.symbol, 2)) focus.push({ id: `n|${h.symbol}|${norm(h.headline)}`, sym: h.symbol, text, src: src(h), tone: toneOfHeadline(h) }) }
  for (const h of [...x.market].filter((m) => m.headline).sort(byNew)) { const text = clip(h.headline); if (ok1(`m|${norm(h.headline)}`, text)) mkt.push({ id: `m|${norm(h.headline)}`, sym: 'MARKET', text, src: src(h), tone: toneOfHeadline(h) }) }
  for (const e of [...x.events].sort((a, b) => b.at - a.at)) { const text = clip(e.text); if (ok1(`e|${e.id}`, text)) ev.push({ id: `e|${e.id}`, sym: e.sym, text, src: stamp(e.at, x.now), tone: e.tone }) }
  const interesting = [...held, ...watched]
  for (const sym of interesting) {
    const d = x.bySymbol?.[sym]?.day
    if (ok(d) && Math.abs(d) >= 0.025) { const t = `${fmt(d)} today`; if (ok1(`mv|${sym}`, `${sym} ${t}`)) mv.push({ id: `mv|${sym}`, sym, text: t, tone: toneOf(d), src: held.has(sym) ? 'in trades' : 'on watch' }) }
  }
  mv.sort((a, b) => Math.abs(parseFloat(b.text.replace('−', '-'))) - Math.abs(parseFloat(a.text.replace('−', '-'))))
  const gen = tickerItems(x)
  for (const i of x.indices.filter((v) => ok(v.change)).slice(0, 2)) idx.push({ id: `i|${i.label}`, sym: i.label.toUpperCase(), text: fmt(i.change as number), tone: toneOf(i.change as number), src: x.closed ? 'last close' : '' })
  const breadth = [...gen.up, ...gen.down].filter((i) => /^(ADVANCERS|DECLINERS)/.test(i.text))
  // round-robin with weights: news leads, events and moves between, index levels about 1 in 10
  const pattern = ['f', 'f', 'e', 'm', 'f', 'v', 'm', 'f', 'e', 'i'] as const
  const q = { f: focus, m: mkt, e: ev, v: mv, i: idx } as Record<string, TickerItem[]>
  const out: TickerItem[] = []
  const cap = x.max ?? 90 // Dec 11: the ring pages through the whole list a lap at a time (was 26, which looped the same few)
  for (let guard = 0; out.length < cap && guard < 400; guard++) {
    const k = pattern[guard % pattern.length]
    const it = q[k].shift()
    if (it) out.push(it)
    else if (!Object.values(q).some((l) => l.length)) break
  }
  // quiet day / no news: fall back to the generic items (once each) so the ring is never empty
  if (out.length < 6) { for (const i of [...breadth, ...gen.up, ...gen.down]) if (ok1(`g|${i.text}`, i.text)) out.push({ ...i, id: `g|${i.text}` }); if (!out.length && x.closed) out.push(TICKER_CLOSED) }
  // faces (Dec 11): the outside face carries the green and neutral items, the inside face the red ones; a thin inside face
  // is topped up with the real down items already here (indices, decliners, sectors) so it never runs empty
  const a = out.filter((it) => it.tone !== 'down'), b = out.filter((it) => it.tone === 'down')
  if (b.length < 4) for (const i of gen.down) { if (b.length >= 6) break; if (i.text !== TICKER_CLOSED.text && ok1(`g|${i.text}`, i.text)) b.push({ ...i, id: `g|${i.text}` }) }
  return { up: a, down: b }
}
