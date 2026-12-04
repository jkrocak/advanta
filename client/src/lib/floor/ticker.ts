/**
 * The ceiling ticker's items (market-state visuals, Phase A item 1): broad market info the app already has, split by
 * direction. Outside face = up (green), inside face = down (red). Read only: indices from the header's daily changes,
 * sectors from the sector summary, advancers/decliners counted from the per-symbol day changes. All changes are
 * fractions (0.01 = 1%). Unknown or missing values are skipped. Flat values (0.00% once rounded) go on the outside face
 * in a neutral colour. While the market is closed (the values are the last close), each face starts with a neutral
 * LAST CLOSE tag, so the drum never looks live. Presentation only.
 */
export type TickerTone = 'up' | 'down' | 'flat'
export interface TickerItem { text: string; tone: TickerTone }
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
export const tickerKey = (t: TickerItems) => [...t.up, { text: '|', tone: 'flat' }, ...t.down].map((i) => `${i.tone[0]}${i.text}`).join('·')
