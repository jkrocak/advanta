/**
 * Strategies dashboard (display only): one plain-language guide per strategy family, and the catalog that puts every
 * strategy lquid runs into one list (portfolio desks, intraday sleeves, the session model, the bench, the HI52 shadow).
 * The guide text restates the locked rules in plain words; the exact rules always come from the server (rulesText).
 */
import { strategyCode, strategyFamily } from './floor/strategyCode'

export interface Guide {
  /** one sentence: what it does */
  plain: string
  /** what it waits for, in order */
  looksFor: string[]
  /** how a trade ends */
  exits: string
  /** the idea behind it */
  why: string
  /** what usually goes wrong */
  risk: string
  /** illustration key (lib/strategyArt.ts) */
  art: ArtKey
}
export type ArtKey = 'profile' | 'rsi2' | 'breakout' | 'pead' | 'cipher' | 'range' | 'double7' | 'high52' | 'wolfe' | 'ibs' | 'turtle' | 'rsline' | 'valueLong' | 'valueShort' | 'shelfShort' | 'shelfLong' | 'session' | 'channel'

export const GUIDES: Record<string, Guide> = {
  pullback_rsi2: {
    plain: 'Buys a short, sharp two-day dip in a stock that is still in a long-term uptrend, and sells on the bounce.',
    looksFor: ['The stock is above its 200-day average (long-term uptrend).', 'Its 2-day RSI drops below 5: two days of heavy selling.', 'Buy at the next open.'],
    exits: 'Sells after a close back above the 5-day average, or after 7 sessions. Protective stop 8% below the buy.',
    why: 'In a healthy uptrend, sharp short dips tend to snap back within days (Larry Connors).',
    risk: 'A dip that is the start of a real decline: the stop or the 7-day limit closes it.',
    art: 'rsi2',
  },
  base_breakout: {
    plain: 'Buys a stock breaking out of a quiet, tight five-week base on strong volume while the market is rising.',
    looksFor: ['The market (SPY) and the stock are in uptrends.', 'A tight base: about 5 weeks with less than a 15% range.', 'A close above the base high on at least 1.4× normal volume.', 'Buy at the next open if it is not already 5% past the breakout.'],
    exits: 'Target 20% above the buy, stop 8% below.',
    why: 'A tight base followed by a high-volume breakout often starts a new leg up (William O\'Neil style).',
    risk: 'Breakouts that fail and fall back into the base.',
    art: 'breakout',
  },
  pead: {
    plain: 'Buys a stock after an earnings beat that the market rewarded, and rides the drift that tends to follow.',
    looksFor: ['Earnings beat the estimate.', 'The stock beat the market over the 2-day reaction.', 'Volume at least 1.5× normal.', 'Above the 200-day average.', 'Buy at the next open after the reaction.'],
    exits: 'Holds up to 60 sessions (about a quarter), stop 8% below.',
    why: 'Post-earnings announcement drift: prices keep moving in the direction of the surprise for weeks.',
    risk: 'The drift does not come, or the market turns.',
    art: 'pead',
  },
  cipher_confluence: {
    plain: 'Buys when the daily WaveTrend oscillator prints a second green dot after a deeper price dip (a bullish divergence), with the weekly and monthly waves agreeing.',
    looksFor: ['Monthly and weekly WaveTrend not bearish; weekly money flow positive or rising.', 'A first green dot under a red wave in the lower half.', 'Price dips lower but the wave makes a higher low (divergence).', 'Money flow turns up and a second green dot prints: buy at the next open.'],
    exits: 'v1.0.0: overbought red dot or a bearish divergence; v1.1.0: a wave exit after +60. Stops: 8% (v1.0.0) or under the setup support (v1.1.0). 60-session limit.',
    why: 'Momentum turning up while price makes a lower low often marks the end of a pullback.',
    risk: 'Divergences that fail; oscillators can stay low for a long time.',
    art: 'cipher',
  },
  range_reversion: {
    plain: 'After a big drop, buys the bottom of a sideways range near a heavy volume floor and sells near the top of the range.',
    looksFor: ['A drop of 15% or more, then a sideways range (3 to 8 ATR wide).', 'Price has bounced between the bottom and top thirds at least twice.', 'A volume floor in the bottom third that has held.', 'A close in the bottom third, above the floor, with at least 1.5:1 to the top of value.'],
    exits: 'Sells half at the value-area high and moves the stop to break-even, then trails the rest. Stop under the floor. Time stops at 15 and 40 sessions.',
    why: 'Ranges after a drop often keep bouncing; buyers defend the high-volume floor.',
    risk: 'The floor breaks and the decline continues.',
    art: 'range',
  },
  double7_pullback: {
    plain: 'Buys a stock in an uptrend when it closes at a 7-day low, and sells when it closes at a 7-day high.',
    looksFor: ['Above the 200-day average.', 'Today\'s close is the lowest close of the last 7 sessions.', 'Buy at the next open.'],
    exits: 'Sells after a 7-day closing high, or after 7 sessions. Stop 8% below.',
    why: 'Short pullbacks in uptrends usually revert within a week (Connors and Alvarez, "Double 7\'s").',
    risk: 'Pullbacks that keep going; the 7-day limit caps the time.',
    art: 'double7',
  },
  high52_momentum: {
    plain: 'Buys a stock making a new 52-week closing high while the market is in an uptrend, and holds it for about six months.',
    looksFor: ['SPY above its 200-day average.', 'A close above the highest close of the prior year (251 sessions).', 'Buy at the next open; the strongest 6-month movers rank first.'],
    exits: 'Holds up to 126 sessions (about 6 months). Stop 8% below.',
    why: 'Stocks near their 52-week high tend to keep outperforming (George and Hwang, 2004).',
    risk: 'Buying at a high that turns into a top.',
    art: 'high52',
  },
  wolfe_wave: {
    plain: 'Buys the fifth point of a narrowing five-point wedge (a Wolfe Wave) and aims for the line drawn through points 1 and 4.',
    looksFor: ['Five alternating swing points: low, high, low, high, low.', 'The wedge narrows and point 5 overshoots the 1–3 line.', 'At least 1.5:1 to the 1–4 line.'],
    exits: 'Target on the 1–4 line, stop just under point 5, 20-session limit.',
    why: 'Bill Wolfe\'s pattern: the overshoot at point 5 tends to snap back toward the 1–4 line.',
    risk: 'Strict pattern: it is rare and the wedge can keep falling.',
    art: 'wolfe',
  },
  ibs_reversion: {
    plain: 'Buys a stock in an uptrend after a day that closed near its low, and sells after a day that closes near its high.',
    looksFor: ['Above the 200-day average.', 'IBS under 0.2: the close sits in the bottom fifth of the day\'s range.', 'Buy at the next open.'],
    exits: 'Sells after a close in the top fifth of the day\'s range (IBS above 0.8), or after 7 sessions. Stop 8%.',
    why: 'Weak closes in uptrends tend to be followed by stronger days (Internal Bar Strength studies).',
    risk: 'Weak closes that start a slide.',
    art: 'ibs',
  },
  turtle_breakout: {
    plain: 'Buys a breakout above the highest high of the last 55 days and rides the trend until a 20-day low.',
    looksFor: ['A close above the highest high of the prior 55 sessions.', 'Buy at the next open (the bench\'s "live" version buys during the day).'],
    exits: 'Sells after a close below the lowest low of the prior 20 sessions. Stop 2 × ATR (at most 8%). 60-session limit.',
    why: 'The Turtle traders\' System 2: big trends start with a new high.',
    risk: 'Many small false breakouts before a real trend.',
    art: 'turtle',
  },
  rs_line_high: {
    plain: 'Buys a leader: a stock whose strength against the S&P 500 (its RS line) reaches a new one-year high.',
    looksFor: ['The RS line (stock ÷ SPY) closes above its prior 251-session high.', 'Above the 200-day average.', 'Buy at the next open.'],
    exits: 'Sells after a close below the 50-day average. Stop 8%. 126-session limit.',
    why: 'Leaders often show strength against the market before the price itself breaks out (William O\'Neil).',
    risk: 'The market turns and leaders fall with it.',
    art: 'rsline',
  },
  value_return: {
    plain: 'Buys when a dip below the busy middle of the volume profile fails on thin volume and closes back inside, aiming for the busiest price.',
    looksFor: ['A volume profile of the 64 sessions before the dip.', 'A close below the value area on a thin row (little volume traded there).', 'The next close back inside value.', 'At least 1:1 to the busiest price (POC).'],
    exits: 'Target the POC (sell all), stop just under the dip\'s low, 10-session limit.',
    why: 'Auction theory: a push outside value that fails to attract volume tends to rotate back into value (Dalton, "Mind Over Markets"). Jeremy\'s AON chart.',
    risk: 'The dip was the first leg of a deeper drop.',
    art: 'valueLong',
  },
  value_return_short: {
    plain: 'The mirror: shorts when a push above the busy middle fails on thin volume and closes back inside, aiming down at the busiest price.',
    looksFor: ['A close above the value-area high on a thin row.', 'The next close back inside value.', 'At least 1:1 down to the POC.'],
    exits: 'Target the POC (cover all), stop just above the push high, 10-session limit.',
    why: 'Same auction idea upside down: a failed push up rotates back into value.',
    risk: 'A squeeze higher; shorts lose fast on gaps up.',
    art: 'valueShort',
  },
  two_shelf_short: {
    plain: 'When a stock has two stacked volume shelves and punches down through the upper one, shorts it toward the lower shelf through the thin gap.',
    looksFor: ['Two formed shelves (a week or more of closes each), the lower one first, and price went up above the upper one.', 'Price comes back and closes below the upper shelf, into the thin gap.', 'At least 1:1 down to the lower shelf.'],
    exits: 'Target the lower shelf (cover all), stop above the recent highs, 10-session limit.',
    why: 'Price tends to move fast through price levels where little volume traded. Jeremy\'s two-shelf read.',
    risk: 'The break fails and price climbs back onto the shelf.',
    art: 'shelfShort',
  },
  two_shelf_long: {
    plain: 'The mirror: after price came back down to the lower shelf, buys the move back up out of it, aiming for the upper shelf.',
    looksFor: ['The same stacked pair of shelves.', 'Price sat on the lower shelf and closes above it, into the gap.', 'At least 1:1 up to the upper shelf.'],
    exits: 'Target the upper shelf (sell all), stop under the recent lows, 10-session limit.',
    why: 'The thin gap between shelves is crossed quickly in either direction.',
    risk: 'The bounce fails and the lower shelf breaks.',
    art: 'shelfLong',
  },
  session_model: {
    plain: 'Index futures (ES and NQ): when London sweeps below the Asia range and New York reclaims it, buys toward the Asia high, flat by the close.',
    looksFor: ['The Asia session range (evening before).', 'London trades below the Asia low but not above the Asia high.', 'A New York 15-minute bar closes back above the Asia low by 11:00 CT.'],
    exits: 'Target the Asia high, stop at the London low, flat at the 15:00 CT close.',
    why: 'A liquidity sweep in London followed by a reclaim in New York often reverses the move.',
    risk: 'The sweep continues; nothing is held overnight.',
    art: 'session',
  },
  alab_channel: {
    plain: 'ALAB only, two ladders in one: small 4-hour trades and bigger daily trades inside its 175 to 240 channel. No stop loss.',
    looksFor: ['4-hour layer: a 4-hour close at or below 210, 200, 190 or 180 buys that slice (12.5% of the stake each).', 'Daily layer: ALAB trading at or below 205, 195, 185 or 175 buys that step (12.5% each).', 'A daily close under 175 pauses all buying (holds) until a daily close back at or above 175.'],
    exits: '4-hour slices: each sells its own shares about 4.5% above its buy (or at 240). Daily layer: sells in steps at 218, 229, 240 and 250. No stop loss: it holds through dips.',
    why: 'Jeremy spotted ALAB swinging between about 175 and 240 since Nov 5, 2026, with big moves inside each day; small trades catch the daily wiggles, bigger ones the swings across the channel.',
    risk: 'The channel breaks down and ALAB keeps falling: with no stop the shares are held at a loss.',
    art: 'channel',
  },
}

/** The guide for any id: the family (versions and "_live" twins share their parent's guide). */
export function guideFor(id: string, parent?: string | null): Guide | null {
  const fam = strategyFamily(id).replace(/_live$/, '').replace(/_(1h|4h)$/, '')
  if (fam === 'high52') return GUIDES.high52_momentum
  return GUIDES[parent ?? ''] ?? GUIDES[fam] ?? null
}

export type Group = 'portfolio' | 'intraday' | 'bench' | 'shadow'
export const GROUP_LABEL: Record<Group, string> = { portfolio: 'Portfolio desks', intraday: 'Intraday desks', bench: 'Bench (paper, off the floor)', shadow: 'Practice (shadow)' }

export interface CatalogItem {
  id: string
  family: string
  code: string
  name: string
  short: string
  group: Group
  status: string
  version: string
  side: 'long' | 'short'
  trigger: 'close' | 'intraday' | 'bars'
  timeframe: string
  startsOn: string | null
  parent: string | null
  parentName: string | null
  rulesText: { entry: string[]; exit: string[]; notes?: string[] } | null
  source: string[]
  /** results: closed trades, win rate, avg R, open, pending */
  stats: { closed: number; winRate: number | null; avgR: number | null; open: number; pending: number; pnl?: number | null }
  /** where to fetch real examples */
  examplesFrom: 'paper' | 'bench' | 'shadow' | 'session'
  guide: Guide | null
}

const S0 = { closed: 0, winRate: null, avgR: null, open: 0, pending: 0 }

/** One list of every strategy lquid runs, from the payloads the page loads. */
export function buildCatalog(o: { status?: any; compare?: any[]; life?: any; shadow?: any }): CatalogItem[] {
  const out: CatalogItem[] = []
  const cmp = new Map((o.compare ?? []).map((r: any) => [r.id, r]))
  const stat = (id: string) => { const r: any = cmp.get(id); return r ? { closed: r.scorecard?.trades ?? 0, winRate: r.scorecard?.winRate ?? null, avgR: r.scorecard?.avgR ?? null, open: r.open ?? 0, pending: r.pending ?? 0, pnl: r.pnl ?? null } : { ...S0 } }
  for (const s of o.status?.strategies ?? []) {
    const intraday = s.id === 'session_model'
    const ladder = s.id === 'alab_channel'
    out.push({
      id: s.id, family: s.family ?? s.id, code: strategyCode(s.id), name: s.name, short: s.short ?? s.name, group: intraday ? 'intraday' : 'portfolio',
      status: intraday ? 'Active · 15-minute futures' : ladder ? (s.tier && s.tier !== 'active' ? `${s.tier[0].toUpperCase()}${s.tier.slice(1)} · ALAB channel ladder` : 'Active · ALAB only, daily + 4-hour ladders') : 'Active desk', version: s.version, side: 'long', trigger: intraday ? 'bars' : 'close', timeframe: intraday ? '15 min' : 'daily',
      startsOn: s.startsOn ?? null, parent: null, parentName: null, rulesText: s.rulesText ?? null, source: s.source ?? [], stats: stat(s.id), examplesFrom: intraday ? 'session' : 'paper', guide: guideFor(s.id),
    })
  }
  for (const l of o.status?.ladder ?? []) {
    if (l.kind !== 'range_reversion') continue
    out.push({
      id: l.id, family: l.id, code: strategyCode(l.id), name: l.name, short: l.short ?? l.name, group: 'intraday', status: `Active · ${l.rung} bars`, version: (l.key ?? '').split('@')[1] ?? '1.0.0',
      side: 'long', trigger: 'bars', timeframe: l.rung, startsOn: null, parent: 'range_reversion', parentName: 'Range reversion (daily)', rulesText: l.rulesText ?? null, source: l.source ?? [], stats: stat(l.id), examplesFrom: 'paper', guide: GUIDES.range_reversion,
    })
  }
  for (const b of o.life?.benchFamilies ?? []) {
    out.push({
      id: b.family, family: b.family, code: b.code, name: b.name, short: b.short, group: 'bench', status: b.trigger === 'intraday' ? 'Bench · enters during the session' : 'Bench · decides on the close',
      version: (b.versions ?? []).join(', ') || '1.0.0', side: b.side, trigger: b.trigger === 'intraday' ? 'intraday' : 'close', timeframe: 'daily', startsOn: b.forwardFrom ?? null,
      parent: b.parent, parentName: b.parentName, rulesText: b.rulesText, source: b.source ?? [],
      stats: { closed: b.closed ?? 0, winRate: b.winRate ?? null, avgR: b.avgR ?? null, open: b.open ?? 0, pending: b.pending ?? 0 }, examplesFrom: 'bench', guide: guideFor(b.family, b.parent),
    })
  }
  if (o.shadow) {
    const hi = out.find((x) => x.id === 'high52_momentum')
    out.push({
      id: 'high52_momentum_shadow', family: 'high52_momentum', code: 'HI52', name: '52-week high, intraday (practice)', short: 'HI52 intraday', group: 'shadow',
      status: `Practice / shadow (${o.shadow.mode ?? 'unknown'}): records would-be entries, changes nothing`, version: '1.1.0', side: 'long', trigger: 'intraday', timeframe: 'daily', startsOn: '2026-12-14',
      parent: 'high52_momentum', parentName: hi?.short ?? '52-wk high', rulesText: hi?.rulesText ?? null, source: hi?.source ?? [],
      stats: { closed: 0, winRate: null, avgR: null, open: 0, pending: Number(o.shadow.shadowRows ?? 0) }, examplesFrom: 'shadow', guide: GUIDES.high52_momentum,
    })
  }
  return out
}

/** Filters for the list. */
export type Filter = 'all' | Group | 'short' | 'intradayTrigger'
export function filterCatalog(items: CatalogItem[], f: Filter, q = ''): CatalogItem[] {
  const needle = q.trim().toLowerCase()
  return items.filter((x) => {
    if (f === 'short' && x.side !== 'short') return false
    if (f === 'intradayTrigger' && x.trigger !== 'intraday') return false
    if ((f === 'portfolio' || f === 'intraday' || f === 'bench' || f === 'shadow') && x.group !== f) return false
    if (needle && !`${x.name} ${x.short} ${x.code} ${x.id}`.toLowerCase().includes(needle)) return false
    return true
  })
}

/** The list in display order: portfolio desks (status order), intraday desks, the bench (each intraday version right after its close-based parent), practice. */
export function grouped(items: CatalogItem[]): { group: Group; label: string; items: CatalogItem[] }[] {
  const order: Group[] = ['portfolio', 'intraday', 'bench', 'shadow']
  const benchKey = (r: CatalogItem) => `${r.parent ?? r.family}|${r.parent ? 1 : 0}|${r.family}`
  return order.map((g) => {
    const xs = items.filter((x) => x.group === g)
    if (g === 'bench') xs.sort((a, b) => benchKey(a).localeCompare(benchKey(b)))
    return { group: g, label: GROUP_LABEL[g], items: xs }
  }).filter((x) => x.items.length)
}

/**
 * Bench "_live" twins (Dec 14, Jeremy: "let's just have one there"): the same rules as their close-based parent, but they
 * enter during the session. The list shows one entry per pair; the detail switches between the two entry timings.
 */
export const isLiveTwin = (x: CatalogItem) => x.group === 'bench' && !!x.parent && x.trigger === 'intraday'
/** The close-based item of a pair (itself when it is not a live twin or the parent is missing). */
export function baseOf(x: CatalogItem, all: CatalogItem[]): CatalogItem {
  return isLiveTwin(x) ? all.find((p) => p.group === 'bench' && p.family === x.parent) ?? x : x
}
/** The live twin of a close-based bench item, if any. */
export function liveTwinOf(x: CatalogItem, all: CatalogItem[]): CatalogItem | null {
  return x.group === 'bench' && !isLiveTwin(x) ? all.find((t) => isLiveTwin(t) && t.parent === x.family) ?? null : null
}
/** One entry per pair: a matching live twin shows as its parent (kept in order, no duplicates). */
export function collapseTwins(items: CatalogItem[], all: CatalogItem[]): CatalogItem[] {
  const seen = new Set<string>()
  const out: CatalogItem[] = []
  for (const x of items) {
    const b = baseOf(x, all)
    if (!seen.has(b.id)) { seen.add(b.id); out.push(b) }
  }
  return out
}
