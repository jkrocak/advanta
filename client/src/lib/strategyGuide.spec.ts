import { describe, it, expect } from 'vitest'
import { buildCatalog, filterCatalog, grouped, guideFor, GUIDES } from './strategyGuide'
import { artFor, ART_KEYS } from './strategyArt'
import { fromBench, fromShadow, fromSleeve } from './strategyExamples'

const rules = { entry: ['e'], exit: ['x'] }
const PORTFOLIO = ['pullback_rsi2', 'base_breakout', 'pead', 'cipher_confluence', 'range_reversion', 'cipher_confluence_v1_1', 'double7_pullback', 'high52_momentum', 'wolfe_wave']
const status = {
  strategies: [...PORTFOLIO.map((id) => ({ id, family: id === 'cipher_confluence_v1_1' ? 'cipher_confluence' : undefined, name: id, short: id, version: '1.0.0', rulesText: rules, source: [] })), { id: 'session_model', name: 'Session', short: 'Session', version: '1.0.0', rulesText: rules, source: [] }],
  ladder: [{ id: 'range_reversion_1h', key: 'range_reversion_1h@1.0.0', name: 'Range 1h', short: 'Range 1h', rung: '1h', kind: 'range_reversion', rulesText: rules, source: [] }, { id: 'range_reversion_4h', key: 'range_reversion_4h@1.0.0', name: 'Range 4h', short: 'Range 4h', rung: '4h', kind: 'range_reversion', rulesText: rules, source: [] }, { id: 'random_1h', kind: 'random_control', rung: '1h' }],
}
const BENCH = ['ibs_reversion', 'turtle_breakout', 'rs_line_high', 'value_return', 'value_return_short', 'two_shelf_short', 'two_shelf_long']
const LIVE: [string, string][] = [['value_return_live', 'value_return'], ['value_return_short_live', 'value_return_short'], ['two_shelf_short_live', 'two_shelf_short'], ['two_shelf_long_live', 'two_shelf_long'], ['turtle_breakout_live', 'turtle_breakout'], ['high52_live', 'high52_momentum']]
const life = { benchFamilies: [...BENCH.map((f) => ({ family: f, code: f.slice(0, 4).toUpperCase(), name: f, short: f, versions: ['1.0.0'], side: f.includes('short') ? 'short' : 'long', trigger: 'close', parent: null, parentName: null, forwardFrom: '2026-12-14', since: '2026-12-14', closed: 0, open: 0, pending: 0, rulesText: rules, source: [] })), ...LIVE.map(([f, p]) => ({ family: f, code: 'LIVE', name: f, short: f, versions: ['1.0.0'], side: f.includes('short') ? 'short' : 'long', trigger: 'intraday', parent: p, parentName: p, forwardFrom: '2026-12-14', since: '2026-12-14', closed: 0, open: 0, pending: 0, rulesText: rules, source: [] }))] }
const compare = [{ id: 'double7_pullback', open: 4, pending: 1, pnl: -40, scorecard: { trades: 2, winRate: 1, avgR: 0.3 } }]

describe('strategies dashboard catalog', () => {
  const cat = buildCatalog({ status, compare, life, shadow: { mode: 'shadow', shadowRows: 2 } })
  it('lists every strategy lquid runs: 9 portfolio, session + 1h + 4h, 13 bench, the HI52 practice row', () => {
    expect(cat.filter((x) => x.group === 'portfolio').map((x) => x.id)).toEqual(PORTFOLIO)
    expect(cat.filter((x) => x.group === 'intraday').map((x) => x.id)).toEqual(['session_model', 'range_reversion_1h', 'range_reversion_4h'])
    expect(cat.filter((x) => x.group === 'bench')).toHaveLength(13)
    expect(cat.filter((x) => x.group === 'shadow')).toHaveLength(1)
    expect(cat.find((x) => x.id === 'random_1h')).toBeUndefined() // retired controls are not strategies
  })
  it('every strategy has a plain-language guide and a picture', () => {
    for (const x of cat) {
      expect(x.guide, x.id).toBeTruthy()
      expect(ART_KEYS).toContain(x.guide!.art)
    }
    expect(guideFor('high52_live')).toBe(GUIDES.high52_momentum)
    expect(guideFor('cipher_confluence_v1_1')).toBe(GUIDES.cipher_confluence)
    expect(guideFor('range_reversion_4h')).toBe(GUIDES.range_reversion)
  })
  it('stats come from compare; the shadow row counts would-be entries', () => {
    expect(cat.find((x) => x.id === 'double7_pullback')!.stats).toMatchObject({ closed: 2, avgR: 0.3, open: 4, pending: 1 })
    expect(cat.find((x) => x.group === 'shadow')!.stats.pending).toBe(2)
  })
  it('bench list order puts each intraday version right after its parent; filters work', () => {
    const bench = grouped(cat).find((g) => g.group === 'bench')!.items.map((x) => x.id)
    expect(bench.indexOf('value_return_live')).toBe(bench.indexOf('value_return') + 1)
    expect(bench.indexOf('two_shelf_short_live')).toBe(bench.indexOf('two_shelf_short') + 1)
    expect(filterCatalog(cat, 'short').every((x) => x.side === 'short')).toBe(true)
    expect(filterCatalog(cat, 'short')).toHaveLength(4)
    expect(filterCatalog(cat, 'intradayTrigger').map((x) => x.id)).toEqual([...LIVE.map(([f]) => f), 'high52_momentum_shadow'])
    expect(filterCatalog(cat, 'all', 'turtle').map((x) => x.id)).toEqual(['turtle_breakout', 'turtle_breakout_live'])
  })
})

describe('strategy illustrations', () => {
  it('every picture is complete: bars, numbered steps, finite numbers, marks inside the chart', () => {
    for (const k of ART_KEYS) {
      const a = artFor(k)
      expect(a.bars.length, k).toBeGreaterThan(20)
      expect(a.steps.length, k).toBeGreaterThanOrEqual(2)
      for (const b of a.bars) expect([b.o, b.h, b.l, b.c, b.v].every(Number.isFinite), k).toBe(true)
      for (const b of a.bars) expect(b.h, k).toBeGreaterThanOrEqual(Math.max(b.o, b.c) - 1e-9)
      for (const m of a.marks) { expect(m.i, k).toBeGreaterThanOrEqual(0); expect(m.i, k).toBeLessThan(a.bars.length); expect(Number.isFinite(m.y), k).toBe(true) }
      for (const l of a.lines) expect(Number.isFinite(l.y), k).toBe(true)
      expect(a.side).toBe(k === 'valueShort' || k === 'shelfShort' ? 'short' : 'long')
    }
  })
  it('is deterministic (the same picture every time)', () => {
    expect(JSON.stringify(artFor('valueLong'))).toBe(JSON.stringify(artFor('valueLong')))
  })
})

describe('real examples', () => {
  it('a sleeve: open trades first, then the latest closed ones, with entry, stop, target and R', () => {
    const ex = fromSleeve({ open: [{ symbol: 'AON', entry: 340.89, stop: 313.62, target: null, entryDate: '2026-12-04', openR: -0.71 }], closed: [{ symbol: 'A', entry: 10, exit: 11, r: 0.5, entryDate: '2026-12-01', exitDate: '2026-12-03', exitReason: 'signal', state: { initialStop: 9.2 } }, { symbol: 'B', entry: 10, exit: 9, r: -1, entryDate: '2026-12-01', exitDate: '2026-12-08', state: { stop: 9.2 } }] })
    expect(ex.map((e) => e.symbol)).toEqual(['AON', 'B', 'A'])
    expect(ex[0]).toMatchObject({ status: 'open', entry: 340.89, stop: 313.62, r: -0.71 })
    expect(ex[2]).toMatchObject({ status: 'closed', exit: 11, r: 0.5, stop: 9.2 })
  })
  it('bench trades for one family, short side kept, intraday entries noted; cancelled are left out', () => {
    const rows = [{ family: 'two_shelf_short', symbol: 'X', side: 'short', status: 'open', entryDate: '2026-12-15', entry: 50, state: { stop: 52, target: 46 } }, { family: 'two_shelf_short', symbol: 'Y', status: 'cancelled' }, { family: 'value_return_live', symbol: 'Z', status: 'closed', entry: 10, exit: 11, r: 1, live: { trigger: 'intraday' }, entryDate: '2026-12-15', exitDate: '2026-12-17' }]
    expect(fromBench(rows, 'two_shelf_short')).toEqual([expect.objectContaining({ symbol: 'X', side: 'short', stop: 52, target: 46 })])
    expect(fromBench(rows, 'value_return_live')[0].note).toBe('entered during the session')
  })
  it('shadow rows become practice examples', () => {
    const ex = fromShadow([{ kind: 'switch' }, { kind: 'shadow', symbol: 'AAPL', day: '2026-12-14', quote: { price: 181 }, decision: { action: 'would-fill', entry: 181.2, shares: 2, stop: 166.7 } }])
    expect(ex).toEqual([expect.objectContaining({ symbol: 'AAPL', status: 'shadow', entry: 181.2, stop: 166.7 })])
  })
})

import { baseOf, collapseTwins, isLiveTwin, liveTwinOf } from './strategyGuide'
describe('bench pairs (close + live) show as one entry', () => {
  const mk = (id: string, parent: string | null, trigger: 'close' | 'intraday') => ({ id, family: id, code: id.slice(0, 4).toUpperCase(), name: id, short: id, group: 'bench', status: '', version: '1.0.0', side: 'long', trigger, timeframe: 'daily', startsOn: null, parent, parentName: null, rulesText: null, source: [], stats: { closed: 0, winRate: null, avgR: null, open: 0, pending: 0 }, examplesFrom: 'bench', guide: null }) as any
  const all = [mk('two_shelf_long', null, 'close'), mk('two_shelf_long_live', 'two_shelf_long', 'intraday'), mk('ibs_reversion', null, 'close')]
  it('pairs a live twin with its parent', () => {
    expect(isLiveTwin(all[1])).toBe(true)
    expect(baseOf(all[1], all).id).toBe('two_shelf_long')
    expect(liveTwinOf(all[0], all)?.id).toBe('two_shelf_long_live')
    expect(liveTwinOf(all[2], all)).toBeNull()
  })
  it('the list keeps one entry per pair, even when only the live one matches a filter', () => {
    expect(collapseTwins(all, all).map((x) => x.id)).toEqual(['two_shelf_long', 'ibs_reversion'])
    expect(collapseTwins([all[1]], all).map((x) => x.id)).toEqual(['two_shelf_long'])
  })
})

describe('alab_channel (ALAB channel ladder)', () => {
  const st = { ...status, strategies: [...status.strategies, { id: 'alab_channel', name: 'ALAB channel ladder', short: 'ALAB channel', version: '1.0.0', rulesText: rules, source: [], startsOn: '2026-12-17', tier: 'active' }] }
  it('is a portfolio strategy with its own guide and the channel drawn with the locked levels', () => {
    const x = buildCatalog({ status: st, compare, life }).find((c) => c.id === 'alab_channel')!
    expect(x).toMatchObject({ group: 'portfolio', code: 'ALCH', status: 'Active · ALAB only, ladder on the daily bar', startsOn: '2026-12-17' })
    expect(x.guide?.art).toBe('channel')
    const a = artFor('channel')
    expect(a.lines.map((l) => l.y)).toEqual([250, 240, 229, 218, 207.5, 205, 195, 185, 175])
    expect(a.zones[0]).toMatchObject({ y0: 175, y1: 240 })
  })
  it('a retired ladder says so', () => {
    const r = { ...st, strategies: st.strategies.map((s: any) => (s.id === 'alab_channel' ? { ...s, tier: 'retired' } : s)) }
    expect(buildCatalog({ status: r, compare, life }).find((c) => c.id === 'alab_channel')!.status).toBe('Retired · ALAB channel ladder')
  })
})
