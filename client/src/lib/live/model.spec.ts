import { describe, it, expect } from 'vitest'
import { bySymbol, etToMs, etParts, toInstant, cycleOf, deriveWaiting, deriveNodes, deriveEvents, added, newsDrops, pageOf , tradeAlerts, heldLabel } from './model'

describe('live model', () => {
  it('converts ET wall time both ways (EST and EDT)', () => {
    expect(new Date(etToMs('2026-12-03', 9, 45)).toISOString()).toBe('2026-12-03T14:45:00.000Z')
    expect(new Date(etToMs('2026-07-01', 9, 45)).toISOString()).toBe('2026-07-01T13:45:00.000Z')
    expect(etParts(Date.parse('2026-12-03T17:00:00Z')).hour).toBe(12)
    expect(new Date(toInstant('2026-12-03 10:30')).toISOString()).toBe('2026-12-03T15:30:00.000Z')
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
