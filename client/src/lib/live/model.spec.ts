import { describe, it, expect } from 'vitest'
import { bySymbol, etToMs, etParts, toInstant, cycleOf, deriveWaiting, deriveNodes, deriveEvents, deriveTrades, withoutPending, PENDING_LABEL, added, newsDrops, pageOf , tradeAlerts, heldLabel, updatedLabel, closedLine } from './model'
import { sortTradeCards, sortWaitCards, tradeCards, arrangeTradeCards, filterTradeCards, parseTradeView, tradeFilterOn, TRADE_VIEW_DEFAULTS, type TradeItem } from './model'

describe('live model', () => {
  it('converts ET wall time both ways (EST and EDT)', () => {
    expect(new Date(etToMs('2026-12-03', 9, 45)).toISOString()).toBe('2026-12-03T14:45:00.000Z')
    expect(new Date(etToMs('2026-07-01', 9, 45)).toISOString()).toBe('2026-07-01T13:45:00.000Z')
    expect(etParts(Date.parse('2026-12-03T17:00:00Z')).hour).toBe(12)
    expect(new Date(toInstant('2026-12-03 10:30')).toISOString()).toBe('2026-12-03T15:30:00.000Z')
  })
  it('closed-market line follows the ET calendar (weekend, before the open, after the close)', () => {
    expect(closedLine(Date.parse('2026-12-05T17:20:00Z'))).toBe('Weekend, market closed. Next session Monday 9:30 AM ET.') // Sat 12:20 ET
    expect(closedLine(Date.parse('2026-12-07T03:00:00Z'))).toMatch(/^Weekend/) // Sun 22:00 ET
    expect(closedLine(Date.parse('2026-12-07T13:00:00Z'))).toBe('Market closed. Opens at 9:30 AM ET.') // Mon 8:00 ET
    expect(closedLine(Date.parse('2026-12-07T22:00:00Z'))).toBe('Market closed. Tonight’s run settles the list.') // Mon 17:00 ET
    expect(closedLine(Date.parse('2026-12-04T23:00:00Z'))).toMatch(/Tonight/) // Fri 18:00 ET: Friday's nightly still runs
  })
  it('market cycle is full right when the next result is due', () => {
    const prov = { marketOpen: true, everyMin: 15, lastCheckedAt: '2026-12-03T17:01:40Z', nextCheckAt: '2026-12-03T17:15:00Z' }
    const c = cycleOf(prov, Date.parse('2026-12-03T17:08:20Z'))
    expect(c.mode).toBe('market')
    expect(new Date(c.end).toISOString()).toBe('2026-12-03T17:16:40.000Z')
    expect(c.frac).toBeCloseTo(0.444, 2)
    expect(cycleOf(prov, Date.parse('2026-12-03T17:20:00Z')).frac).toBe(1)
  })
  it('idle cycle runs between session milestones', () => {
    const c = cycleOf({ marketOpen: false }, Date.parse('2026-12-03T23:00:00Z')) // 18:00 ET Thu
    expect(c.mode).toBe('idle')
    expect(new Date(c.start).toISOString()).toBe('2026-12-03T22:00:00.000Z')
    expect(new Date(c.end).toISOString()).toBe('2026-12-04T14:30:00.000Z')
  })
  it('waiting puts orders first, then newest likely; nodes count likely rows', () => {
    const pf = { sleeves: [{ id: 'd7', short: 'Double 7s', pctOfEquity: 0.1 }], alloc: { maxSleevePct: 0.2 }, pending: [{ strategyId: 'd7', symbol: 'ZZZ', signalDate: '2026-12-02' }] }
    const prov = { board: [
      { strategyId: 'd7', symbol: 'AAA', status: 'likely', firstSeen: '2026-12-03T15:00:00Z' },
      { strategyId: 'd7', symbol: 'BBB', status: 'likely', firstSeen: '2026-12-03T16:00:00Z' },
      { strategyId: 'd7', symbol: 'CCC', status: 'not_confirmed', firstSeen: '2026-12-03T16:00:00Z' },
    ] }
    expect(deriveWaiting(prov, pf).map((w) => w.symbol)).toEqual(['ZZZ', 'BBB', 'AAA'])
    expect(deriveWaiting({ board: [{ strategyId: 'd7', symbol: 'NEAR', status: 'likely', met: 3, of: 3, firstSeen: '2026-12-03T15:00:00Z' }, { strategyId: 'd7', symbol: 'FAR', status: 'likely', met: 1, of: 3, firstSeen: '2026-12-03T16:00:00Z' }] }, pf).filter((w) => w.kind === 'likely').map((w) => w.symbol)).toEqual(['NEAR', 'FAR'])
    expect(deriveNodes(prov, pf)[0]).toMatchObject({ likely: 2, usage: 0.5 })
    expect(deriveEvents(prov, pf).map((e) => e.symbol)).toEqual(['BBB', 'AAA'])
    expect(added(new Set(['d7|AAA']), deriveWaiting(prov, pf))).toEqual(['d7|ZZZ', 'd7|BBB'])
  })
})

describe('news droplets and paging', () => {
  const now = Date.parse('2026-12-03T17:00:00Z')
  const h = (symbol: string, score: number, label: any, hoursAgo = 1) => ({ symbol, headline: 'x', source: 'nasdaq', publishedAt: new Date(now - hoursAgo * 3600e3).toISOString(), score, label })
  it('only scored headlines make a droplet; direction from the summed score; heat rises with burst and move', () => {
    const d = newsDrops([h('A', 0, 'neutral'), h('B', -0.67, 'bearish'), h('C', 0.33, 'bullish'), h('C', 0.67, 'bullish'), h('C', 1, 'bullish'), h('C', 1, 'bullish'), h('C', 1, 'bullish'), h('D', -1, 'bearish', 60)], { C: 0.07 }, now)
    expect(Object.keys(d).sort()).toEqual(['B', 'C'])
    expect(d.B.dir).toBe('bear')
    expect(d.C.dir).toBe('bull')
    expect(d.C.heat).toBeGreaterThan(d.B.heat)
  })
  it('pages keep pinned items on top and cycle the rest', () => {
    const xs = Array.from({ length: 10 }, (_, i) => i)
    expect(pageOf(xs, 20, 3, () => false)).toEqual({ shown: xs, pages: 1, page: 0 })
    const p0 = pageOf(xs, 4, 0, (x) => x === 7), p1 = pageOf(xs, 4, 1, (x) => x === 7)
    expect(p0.shown).toEqual([7, 0, 1, 2]) // hot leads page one only
    expect(p1.shown).toEqual([3, 4, 5, 6])
    expect(p1.pages).toBe(3)
  })
  it('pages never repeat when many items are pinnable', () => {
    const xs = Array.from({ length: 31 }, (_, i) => i)
    const seen = new Set<number>()
    const a = pageOf(xs, 9, 0, (x) => x % 2 === 0), b = pageOf(xs, 9, 1, (x) => x % 2 === 0)
    expect(a.shown.filter((x) => b.shown.includes(x))).toEqual([]) // no item on two pages
    for (let k = 0; k < a.pages; k++) pageOf(xs, 9, k, (x) => x % 2 === 0).shown.forEach((x) => seen.add(x))
    expect(seen.size).toBe(31)
  })
})

describe('tradeAlerts', () => {
  const s = (id: string) => id.toUpperCase()
  const pos = { strategyId: 'b', symbol: 'SBUX', entry: 100, shares: 10, stop: 93, entryDate: '2026-12-01', price: 101 }
  it('first load is only a baseline', () => { expect(tradeAlerts(null, [pos], [], s)).toEqual([]) })
  it('new position = bought with fill, size, stop', () => {
    const [a] = tradeAlerts([], [pos], [], s)
    expect(a).toMatchObject({ kind: 'buy', symbol: 'SBUX', price: 100, shares: 10, stop: 93, short: 'B' })
  })
  it('gone position = closed, P&L from the exit fill', () => {
    const [a] = tradeAlerts([pos], [], [{ kind: 'exit', symbol: 'SBUX', sleeve: 'b', price: 106 }], s, Date.parse('2026-12-03T12:00:00Z'))
    expect(a.kind).toBe('win'); expect(a.pnl).toBeCloseTo(60); expect(a.pnlPct).toBeCloseTo(0.06); expect(a.heldMs).toBeGreaterThan(86400000)
    const [b] = tradeAlerts([pos], [], [{ kind: 'exit', symbol: 'SBUX', sleeve: 'b', price: 95 }], s)
    expect(b.kind).toBe('loss')
  })
  it('held label', () => { expect(heldLabel(3 * 86400000 + 4 * 3600000)).toBe('3d 4h'); expect(heldLabel(12 * 60000)).toBe('12m') })
})

describe('bySymbol', () => {
  it('one card per stock, closest strategy first, every key kept', () => {
    const it = (sym: string, id: string) => ({ key: `${id}|${sym}`, symbol: sym, strategyId: id, short: id.toUpperCase(), met: 1, of: 2, kind: 'likely', tf: 'daily' })
    const cards = bySymbol([it('AAPL', 'a'), it('MSFT', 'a'), it('AAPL', 'b'), it('AAPL', 'c')], (x) => ({ id: x.strategyId, short: x.short, kind: x.kind, met: x.met, of: x.of, tf: x.tf }))
    expect(cards.map((c) => c.symbol)).toEqual(['AAPL', 'MSFT'])
    expect(cards[0].strats.map((s) => s.id)).toEqual(['a', 'b', 'c'])
    expect(cards[0].keys).toEqual(['a|AAPL', 'b|AAPL', 'c|AAPL'])
    expect(cards[0].key).toBe('sym|AAPL')
  })
})

describe('deriveTrades: pending daily orders (fill at the open)', () => {
  const pf = {
    sleeves: [{ id: 'd7', short: 'Double 7s', rung: 'daily' }, { id: 'pb', short: 'Pullback', rung: 'daily' }, { id: 'r1h', short: 'Range 1h', rung: '1h' }],
    open: [
      { strategyId: 'pb', symbol: 'SMALL', entry: 100, price: 101, unrealizedPct: 0.01, stop: 92, target: null },
      { strategyId: 'pb', symbol: 'BIG', entry: 100, price: 90, unrealizedPct: -0.1, stop: 92, target: null },
    ],
    pending: [
      { strategyId: 'd7', symbol: 'ZZZ', side: 'buy', status: 'pending', signalDate: '2026-12-03', refPrice: 55.5 },
      { strategyId: 'd7', symbol: 'AAA', side: 'buy', status: 'pending', signalDate: '2026-12-03', refPrice: 12 },
      { strategyId: 'r1h', symbol: 'HRLY', side: 'buy', status: 'pending', signalDate: '2026-12-04 10:30', refPrice: 30 },
      { strategyId: 'pb', symbol: 'SMALL', side: 'buy', status: 'pending', signalDate: '2026-12-03', refPrice: 101 },
    ],
  }
  it('positions first (largest move first), then daily pending orders flagged pending, muted label, no P&L', () => {
    const t = deriveTrades(pf)
    expect(t.map((x) => [x.symbol, !!x.pending])).toEqual([['BIG', false], ['SMALL', false], ['AAA', true], ['ZZZ', true]])
    const z = t.find((x) => x.symbol === 'ZZZ')!
    expect(z).toMatchObject({ pending: true, label: PENDING_LABEL, pnlPct: 0, price: 55.5, stop: null, target: null, short: 'Double 7s' })
    expect(PENDING_LABEL).toBe('Pending - fills at the open')
  })
  it('intraday (1h / 4h) orders and orders already held as a position are not listed as pending', () => {
    const t = deriveTrades(pf)
    expect(t.some((x) => x.symbol === 'HRLY')).toBe(false)
    expect(t.filter((x) => x.symbol === 'SMALL')).toHaveLength(1)
  })
  it('once filled the pending item becomes the position (same key, P&L shown)', () => {
    const filled = { ...pf, pending: pf.pending.filter((o) => o.symbol !== 'ZZZ'), open: [...pf.open, { strategyId: 'd7', symbol: 'ZZZ', entry: 55.6, price: 56, unrealizedPct: 0.007, stop: 51, target: null }] }
    const z = deriveTrades(filled).find((x) => x.symbol === 'ZZZ')!
    expect(z.pending).toBeUndefined()
    expect(z.key).toBe('d7|ZZZ')
    expect(z.pnlPct).toBeCloseTo(0.007)
  })
  it('Potential buys leave out the daily orders now shown as pending trades (one stock, one place)', () => {
    const w = deriveWaiting({ board: [{ strategyId: 'pb', symbol: 'LIKE', status: 'likely', firstSeen: '2026-12-04T15:00:00Z' }] }, pf)
    const shown = withoutPending(w, deriveTrades(pf))
    // ZZZ / AAA moved to In trades; the 1h order stays; SMALL (already held, not a pending trade) stays an order card
    expect(shown.map((x) => x.symbol)).toEqual(['HRLY', 'SMALL', 'LIKE'])
  })
})

describe('deriveTrades: random controls (pf.controlOpen) are a counterpart metric, never trade rows', () => {
  const pf = {
    sleeves: [{ id: 'pb', short: 'Pullback', rung: 'daily' }],
    open: [{ strategyId: 'pb', symbol: 'AAA', entry: 100, price: 101, unrealizedPct: 0.01, stop: 92, target: null, markAtTs: '2026-12-04T17:25:00.000Z' }],
    controlOpen: [{ strategyId: 'random_4h', account: 'random_4h', symbol: 'ADP', entry: 300, price: 310, unrealizedPct: 0.0333, stop: 276, target: 330, sleeveName: 'Random 4h', control: true, markAtTs: '2026-12-04T17:25:00.000Z' }],
    pending: [{ strategyId: 'pb', symbol: 'ZZZ', side: 'buy', status: 'pending', signalDate: '2026-12-03', refPrice: 5 }],
  }
  it('lists real opens then pending; the control rows are not listed', () => {
    const t = deriveTrades(pf)
    expect(t.map((x) => x.symbol)).toEqual(['AAA', 'ZZZ'])
    expect(t.some((x) => x.control || x.strategyId.startsWith('random_'))).toBe(false)
  })
  it('pnlPct comes from unrealizedPct (0 when absent); markAtTs passes through and is absent when missing', () => {
    const t = deriveTrades({ ...pf, open: [{ ...pf.open[0], unrealizedPct: undefined, markAtTs: undefined }] })
    expect(t[0].pnlPct).toBe(0)
    expect('markAtTs' in t[0]).toBe(false)
    const u = deriveTrades(pf)
    expect(u[0].markAtTs).toBe('2026-12-04T17:25:00.000Z')
  })
  it('no controlOpen (older server): same result', () => {
    const { controlOpen: _c, ...old } = pf
    expect(deriveTrades(old).map((x) => x.symbol)).toEqual(['AAA', 'ZZZ'])
  })
})

describe('updatedLabel: ET clock with suffix; date when the mark is not today', () => {
  it('same ET day: "updated 12:25 ET" (no date, even if the viewer is in another zone)', () => {
    const ts = '2026-12-04T17:25:00.000Z' // 12:25 ET
    const now = etToMs('2026-12-04', 15, 0)
    expect(updatedLabel(ts, now)).toBe('updated 12:25 ET')
    expect(updatedLabel(etToMs('2026-12-04', 9, 30), now)).toBe('updated 9:30 ET')
    expect(updatedLabel(etToMs('2026-12-04', 16, 0), now)).toBe('updated 4:00 ET')
  })
  it('a Friday close must not look current on Monday morning: the date is included', () => {
    const mon = etToMs('2026-12-07', 9, 30)
    expect(updatedLabel('2026-12-04T21:00:00.000Z', mon)).toBe('updated Dec 4, 4:00 ET')
    expect(updatedLabel('2026-12-04T17:25:00.000Z', mon)).toBe('updated Dec 4, 12:25 ET')
  })
  it('includes the year when the mark is from another year', () => {
    expect(updatedLabel(etToMs('2025-12-31', 16, 0), etToMs('2026-01-02', 9, 30))).toBe('updated Dec 31, 2025, 4:00 ET')
  })
})

describe('sortWaitCards (Potential buys order)', () => {
  const c = (symbol: string, kind: string) => ({ symbol, kind })
  it('confirmed and orders first, then likely; alphabetical inside each group', () => {
    const out = sortWaitCards([c('MSFT', 'likely'), c('NVDA', 'confirmed'), c('AAPL', 'likely'), c('CRDO', 'confirmed'), c('ORLY', 'order'), c('ARM', 'likely')])
    expect(out.map((x) => x.symbol)).toEqual(['CRDO', 'NVDA', 'ORLY', 'AAPL', 'ARM', 'MSFT'])
  })
  it('does not mutate its input and handles empty', () => {
    const a = [c('B', 'likely'), c('A', 'likely')]
    sortWaitCards(a)
    expect(a.map((x) => x.symbol)).toEqual(['B', 'A'])
    expect(sortWaitCards([])).toEqual([])
  })
  it('sorts symbols with punctuation and case predictably', () => {
    expect(sortWaitCards([c('BRK.B', 'likely'), c('BA', 'likely'), c('bac', 'likely')]).map((x) => x.symbol)).toEqual(['BA', 'bac', 'BRK.B'])
  })
})

describe('sortTradeCards (In trades order)', () => {
  const c = (symbol: string, pnl: number | null, pnlPct = 0, extra: { pending?: boolean; control?: boolean } = {}) => ({ symbol, pnl, pnlPct, ...extra })
  it('real trades by $ P&L best first, then pending (A-Z), then shadow rows by $ P&L', () => {
    const out = sortTradeCards([
      c('SHB', 5, 0.01, { control: true }), c('LOSS', -40, -0.04), c('PZ', null, 0, { pending: true }), c('WIN', 120, 0.02),
      c('SHA', 30, 0.02, { control: true }), c('PA', null, 0, { pending: true }), c('FLAT', 0, 0),
    ])
    expect(out.map((x) => x.symbol)).toEqual(['WIN', 'FLAT', 'LOSS', 'PA', 'PZ', 'SHA', 'SHB'])
  })
  it('$ beats %: a small % on a big position ranks above a big % on a small one', () => {
    expect(sortTradeCards([c('SMALL', 10, 0.08), c('BIG', 50, 0.01)]).map((x) => x.symbol)).toEqual(['BIG', 'SMALL'])
  })
  it('unknown $ goes after known $ in its group, ordered by %', () => {
    expect(sortTradeCards([c('U1', null, 0.01), c('K', -5, -0.01), c('U2', null, 0.03)]).map((x) => x.symbol)).toEqual(['K', 'U2', 'U1'])
  })
  it('does not mutate its input', () => {
    const a = [c('B', 1), c('A', 2)]
    sortTradeCards(a)
    expect(a.map((x) => x.symbol)).toEqual(['B', 'A'])
  })
})

describe('deriveTrades $ P&L', () => {
  it('uses unrealized when present, else (price - entry) x shares, null for pending', () => {
    const t = deriveTrades({ sleeves: [{ id: 'pb', short: 'PB', rung: 'daily' }], open: [
      { strategyId: 'pb', symbol: 'A', entry: 10, price: 12, shares: 5, unrealized: 9.5, unrealizedPct: 0.2 },
      { strategyId: 'pb', symbol: 'B', entry: 10, price: 9, shares: 4, unrealizedPct: -0.1 },
    ], pending: [{ strategyId: 'pb', symbol: 'C', side: 'buy', status: 'pending', refPrice: 5 }] })
    expect(t.find((x) => x.symbol === 'A')!.pnl).toBe(9.5)
    expect(t.find((x) => x.symbol === 'B')!.pnl).toBe(-4)
    expect(t.find((x) => x.symbol === 'C')!.pnl ?? null).toBeNull()
  })
})

describe('in-trades cards (round 7)', () => {
  const s = (x: TradeItem) => ({ id: x.strategyId, short: x.short, kind: 'open', met: 1, of: 1, tf: '' })
  const t = (symbol: string, strategyId: string, pnl: number | null, pnlPct: number, cost: number | null, extra: Partial<TradeItem> = {}): TradeItem =>
    ({ key: `${strategyId}|${symbol}`, symbol, strategyId, short: strategyId, pnlPct, pnl, cost, entry: 10, price: 10, stop: null, target: null, ...extra })
  it('sums the $ and % of a stock held under several strategies, and sorts by that total', () => {
    const items = [t('AAPL', 'a', 10, 0.01, 1000), t('MSFT', 'a', 25, 0.05, 500), t('AAPL', 'b', 30, 0.03, 1000)]
    const cards = sortTradeCards(tradeCards(items, s))
    expect(cards.map((c) => c.symbol)).toEqual(['AAPL', 'MSFT'])
    expect(cards[0].pnl).toBe(40); expect(cards[0].pnlPct).toBeCloseTo(0.02); expect(cards[0].strats).toHaveLength(2)
    expect(cards[1].pnl).toBe(25)
  })
  it('averages the % without costs, leaves $ unknown when one part is unknown, and does not mix shadow rows', () => {
    const items = [t('X', 'a', 5, 0.02, null), t('X', 'b', null, 0.04, null), t('Y', 'a', 3, 0.01, 300), t('Y', 'c', 99, 0.5, 300, { control: true })]
    const cards = tradeCards(items, s)
    const x = cards.find((c) => c.symbol === 'X')!; expect(x.pnl).toBeNull(); expect(x.pnlPct).toBeCloseTo(0.03)
    const y = cards.find((c) => c.symbol === 'Y')!; expect(y.pnl).toBe(3); expect(y.pnlPct).toBe(0.01)
  })
})

describe('deriveWaiting: live Potential Buys (pending + likely; vetoed hidden)', () => {
  const pf = {
    sleeves: [{ id: 'pb', short: 'Pullback', rung: 'daily' }, { id: 'd7', short: 'Double 7s', rung: 'daily' }, { id: 'pead', short: 'Earnings drift', rung: 'daily' }],
    pending: [
      { strategyId: 'pead', symbol: 'DOCU', signalDate: '2026-12-04', refPrice: 70 },
      { strategyId: 'd7', symbol: 'BNY', signalDate: '2026-12-04', refPrice: 80 },
    ],
  }
  const prov = { board: [
    { strategyId: 'pead', symbol: 'DOCU', status: 'confirmed', orderStatus: 'pending', firstSeen: '2026-12-04T15:00:00Z' },
    { strategyId: 'd7', symbol: 'BNY', status: 'confirmed', orderStatus: 'pending', firstSeen: '2026-12-04T15:00:00Z', met: 3, of: 3 },
    { strategyId: 'pb', symbol: 'MSFT', status: 'confirmed', orderStatus: 'vetoed', skipReason: 'news veto: guidance_cut', firstSeen: '2026-12-04T15:00:00Z', met: 3, of: 3 },
    { strategyId: 'd7', symbol: 'MSFT', status: 'confirmed', orderStatus: 'vetoed', skipReason: 'news veto: guidance_cut', firstSeen: '2026-12-04T15:00:00Z', met: 3, of: 3 },
    { strategyId: 'range', symbol: 'ARM', status: 'confirmed', orderStatus: 'vetoed', skipReason: 'news veto: legal', firstSeen: '2026-12-04T15:00:00Z' },
    { strategyId: 'pb', symbol: 'LIKE', status: 'likely', firstSeen: '2026-12-04T16:00:00Z', met: 2, of: 3 },
    { strategyId: 'd7', symbol: 'OLD', status: 'confirmed', orderStatus: 'filled', firstSeen: '2026-12-03T15:00:00Z' },
    { strategyId: 'd7', symbol: 'CVX', status: 'not_confirmed', firstSeen: '2026-12-04T15:00:00Z' },
  ] }
  it('keeps pending buys and likely setups, hides vetoed / filled / not_confirmed', () => {
    const w = deriveWaiting(prov, pf)
    expect(w.map((x) => [x.symbol, x.kind])).toEqual([['BNY', 'order'], ['DOCU', 'order'], ['LIKE', 'likely']])
    expect(w.some((x) => x.symbol === 'MSFT' || x.symbol === 'ARM' || x.symbol === 'CVX' || x.symbol === 'OLD')).toBe(false)
  })
  it('a confirmed pending row still appears when the portfolio pending list is empty (board is enough)', () => {
    const w = deriveWaiting(prov, { ...pf, pending: [] })
    expect(w.map((x) => x.symbol).sort()).toEqual(['BNY', 'DOCU', 'LIKE'])
    expect(w.find((x) => x.symbol === 'DOCU')!.kind).toBe('confirmed')
  })
})

describe('deriveTrades entryAt', () => {
  it('passes entryDate through as a time and omits it when missing', () => {
    const t = deriveTrades({ sleeves: [{ id: 'pb', short: 'PB', rung: 'daily' }], open: [
      { strategyId: 'pb', symbol: 'A', entry: 10, price: 11, shares: 2, entryDate: '2026-11-01' },
      { strategyId: 'pb', symbol: 'B', entry: 10, price: 11, shares: 2 },
    ] })
    expect(t.find((x) => x.symbol === 'A')!.entryAt).toBe(toInstant('2026-11-01'))
    expect(t.find((x) => x.symbol === 'B')!.entryAt).toBeUndefined()
  })
})

describe('in-trades panel view (filter/sort, display only)', () => {
  const s = (x: TradeItem) => ({ id: x.strategyId, short: x.short, kind: 'open', met: 1, of: 1, tf: '' })
  const t = (symbol: string, strategyId: string, pnl: number | null, pnlPct: number, extra: Partial<TradeItem> = {}): TradeItem =>
    ({ key: `${strategyId}|${symbol}`, symbol, strategyId, short: strategyId, pnlPct, pnl, cost: 100, entry: 10, price: 10, stop: null, target: null, ...extra })
  const cards = tradeCards([
    t('WIN', 'double7_pullback', 40, 0.04, { short: 'Double 7s', entryAt: 300 }),
    t('LOSS', 'high52_momentum', -20, -0.02, { short: 'High 52', entryAt: 100 }),
    t('FLAT', 'cipher_confluence', 0, 0, { short: 'Cipher', entryAt: 200 }),
    t('OLD', 'range_reversion', -5, -0.01, { short: 'Range', entryAt: 50 }),
    t('SPLIT', 'double7_pullback', 10, 0.01, { short: 'Double 7s', entryAt: 400 }),
    t('SPLIT', 'high52_momentum', 5, 0.01, { short: 'High 52', entryAt: 80 }),
  ], s)

  it('parseTradeView keeps defaults for junk and accepts a valid saved choice', () => {
    expect(parseTradeView(null)).toEqual(TRADE_VIEW_DEFAULTS)
    expect(parseTradeView({ sort: 'nope', dir: 'up', side: 'maybe', strategy: 1 })).toEqual(TRADE_VIEW_DEFAULTS)
    expect(parseTradeView({ sort: 'age', dir: 'asc', strategy: 'high52_momentum', side: 'losers' })).toEqual({ sort: 'age', dir: 'asc', strategy: 'high52_momentum', side: 'losers' })
  })

  it('filters by desk (any strategy on a merged card) and by winners/losers; flat is neither', () => {
    const d7 = filterTradeCards(cards, { strategy: 'double7_pullback', side: 'all' }).map((c) => c.symbol)
    expect(d7.sort()).toEqual(['SPLIT', 'WIN'])
    expect(filterTradeCards(cards, { strategy: '', side: 'winners' }).map((c) => c.symbol).sort()).toEqual(['SPLIT', 'WIN'])
    expect(filterTradeCards(cards, { strategy: '', side: 'losers' }).map((c) => c.symbol).sort()).toEqual(['LOSS', 'OLD'])
    expect(filterTradeCards(cards, { strategy: 'cipher_confluence', side: 'winners' })).toEqual([])
    expect(tradeFilterOn({ strategy: '', side: 'all' })).toBe(false)
    expect(tradeFilterOn({ strategy: 'x', side: 'all' })).toBe(true)
    expect(tradeFilterOn({ strategy: '', side: 'losers' })).toBe(true)
  })

  it('filters by status: open = held positions only, pending = orders for the next open; winners/losers never include pending', () => {
    const pend = { ...cards[0], key: 'pb|PEND', symbol: 'PEND', strategyId: 'pullback_rsi2', short: 'RSI2', pnl: null, pnlPct: 0, pending: true, entryAt: undefined, strats: [{ id: 'pullback_rsi2', short: 'RSI2' }] }
    const all = [...cards, pend]
    expect(filterTradeCards(all, { strategy: '', side: 'pending' }).map((c) => c.symbol)).toEqual(['PEND'])
    expect(filterTradeCards(all, { strategy: '', side: 'open' }).map((c) => c.symbol).sort()).toEqual(['FLAT', 'LOSS', 'OLD', 'SPLIT', 'WIN'])
    expect(filterTradeCards(all, { strategy: '', side: 'winners' }).map((c) => c.symbol)).not.toContain('PEND')
    expect(filterTradeCards(all, { strategy: '', side: 'losers' }).map((c) => c.symbol)).not.toContain('PEND')
    expect(filterTradeCards(all, { strategy: 'double7_pullback', side: 'pending' })).toEqual([])
    expect(filterTradeCards(all, { strategy: 'pullback_rsi2', side: 'pending' }).map((c) => c.symbol)).toEqual(['PEND'])
    expect(parseTradeView({ side: 'pending' }).side).toBe('pending')
    expect(parseTradeView({ side: 'open' }).side).toBe('open')
    expect(tradeFilterOn({ strategy: '', side: 'open' })).toBe(true)
  })

  it('sorts by $, %, symbol, strategy and entry date, both directions; unknown age last', () => {
    const prefs = { strategy: '', side: 'all' as const }
    // SPLIT $ is 15 (10+5), WIN is 40
    expect(arrangeTradeCards(cards, { ...prefs, sort: 'pnl', dir: 'desc' }).map((c) => c.symbol)).toEqual(['WIN', 'SPLIT', 'FLAT', 'OLD', 'LOSS'])
    expect(arrangeTradeCards(cards, { ...prefs, sort: 'pnl', dir: 'asc' }).map((c) => c.symbol)).toEqual(['LOSS', 'OLD', 'FLAT', 'SPLIT', 'WIN'])
    expect(arrangeTradeCards(cards, { ...prefs, sort: 'symbol', dir: 'asc' }).map((c) => c.symbol)).toEqual(['FLAT', 'LOSS', 'OLD', 'SPLIT', 'WIN'])
    // lead strategy short, then symbol: Cipher/FLAT, Double 7s/SPLIT, Double 7s/WIN, High 52/LOSS, Range/OLD
    expect(arrangeTradeCards(cards, { ...prefs, sort: 'strategy', dir: 'asc' }).map((c) => c.symbol)).toEqual(['FLAT', 'SPLIT', 'WIN', 'LOSS', 'OLD'])
    expect(arrangeTradeCards(cards, { ...prefs, sort: 'age', dir: 'asc' }).map((c) => c.symbol)).toEqual(['OLD', 'SPLIT', 'LOSS', 'FLAT', 'WIN']) // SPLIT uses earliest 80
    expect(arrangeTradeCards(cards, { ...prefs, sort: 'age', dir: 'desc' }).map((c) => c.symbol)).toEqual(['WIN', 'FLAT', 'LOSS', 'SPLIT', 'OLD'])
    const missing = [{ ...cards[0], symbol: 'NEW', entryAt: undefined }]
    expect(arrangeTradeCards([...cards.slice(0, 1), ...missing], { ...prefs, sort: 'age', dir: 'desc' }).map((c) => c.symbol)).toEqual(['WIN', 'NEW'])
    expect(arrangeTradeCards([...cards.slice(0, 1), ...missing], { ...prefs, sort: 'age', dir: 'asc' }).map((c) => c.symbol)).toEqual(['WIN', 'NEW'])
  })

  it('a merged card keeps the earliest entryAt, and the default list is unchanged by a filter helper on a copy', () => {
    const split = cards.find((c) => c.symbol === 'SPLIT')!
    expect(split.entryAt).toBe(80)
    expect(split.strats).toHaveLength(2)
    const before = cards.map((c) => c.symbol)
    arrangeTradeCards(cards, { sort: 'symbol', dir: 'asc', strategy: 'high52_momentum', side: 'losers' })
    expect(cards.map((c) => c.symbol)).toEqual(before)
  })
})
