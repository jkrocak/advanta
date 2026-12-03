import { describe, it, expect } from 'vitest'
import { compareValues, sortRows, paginate, clampPage, pageCount, toCsv, pickQuery, mergeQuery, clampInt, type Col } from './table'
import { matches, activeCount, PRESETS } from './screener'

const cols: Col[] = [
  { key: 's', label: 'Symbol', get: (r) => r.s },
  { key: 'x', label: 'Value, "x"', get: (r) => r.x, fmt: (v) => (v == null ? '' : v.toFixed(1)) },
]

describe('sorting', () => {
  it('puts missing values last in both directions', () => {
    const rows = [{ s: 'A', x: null }, { s: 'B', x: 2 }, { s: 'C', x: 10 }, { s: 'D', x: NaN }]
    expect(sortRows(rows, cols[1], 'asc').map((r) => r.s)).toEqual(['B', 'C', 'A', 'D'])
    expect(sortRows(rows, cols[1], 'desc').map((r) => r.s)).toEqual(['C', 'B', 'A', 'D'])
  })
  it('is stable and natural for strings', () => {
    const rows = [{ s: 'a10', x: 1 }, { s: 'a2', x: 1 }, { s: 'A1', x: 1 }]
    expect(sortRows(rows, cols[0], 'asc').map((r) => r.s)).toEqual(['A1', 'a2', 'a10'])
    expect(sortRows(rows, cols[1], 'asc').map((r) => r.s)).toEqual(['a10', 'a2', 'A1'])
  })
  it('compareValues handles booleans', () => {
    expect(compareValues(true, false, 'desc')).toBeLessThan(0)
  })
})

describe('pagination', () => {
  it('clamps pages and slices', () => {
    const rows = Array.from({ length: 120 }, (_, i) => i)
    expect(pageCount(120, 50)).toBe(3)
    expect(clampPage(9, 120, 50)).toBe(3)
    expect(clampPage(-2, 120, 50)).toBe(1)
    expect(paginate(rows, 3, 50)).toHaveLength(20)
    expect(paginate(rows, 99, 50)[0]).toBe(100)
    expect(pageCount(0, 50)).toBe(1)
  })
})

describe('csv', () => {
  it('exports raw values, escapes quotes/commas, header included', () => {
    const csv = toCsv(cols, [{ s: 'A,B', x: 1.25 }, { s: 'C', x: null }])
    expect(csv).toBe('Symbol,"Value, ""x"""\r\n"A,B",1.25\r\nC,\r\n')
  })
  it('uses a csv getter when given', () => {
    const c: Col[] = [{ key: 'p', label: 'P', get: () => 0.123, fmt: () => '12.3%', csv: () => 12.3 }]
    expect(toCsv(c, [{}])).toBe('P\r\n12.3\r\n')
  })
})

describe('url state', () => {
  it('picks known keys only and merges/removes', () => {
    expect(pickQuery({ q: 'nv', junk: '1', sort: ['a', 'b'], rsi: '' }, ['q', 'sort', 'rsi'])).toEqual({ q: 'nv', sort: 'a' })
    expect(mergeQuery({ a: '1', b: '2' }, { b: undefined, c: '3' })).toEqual({ a: '1', c: '3' })
    expect(clampInt('abc', 1, 10, 5)).toBe(5)
    expect(clampInt('99', 1, 10, 5)).toBe(10)
  })
})

describe('screener filters (AND semantics)', () => {
  const ctx = { held: new Set(['AAA']), favs: new Set(['BBB']) }
  const rows = [
    { symbol: 'AAA', name: 'Alpha Corp', signals: ['pullback_rsi2'], aboveSma200: true, rsi2: 4, sector: 'Technology', sizeBucket: 'large', adv50: 900e6, phase: 'Markup', news: { veto: false, absorption: false, bad: 0 } },
    { symbol: 'BBB', name: 'Beta Inc', signals: [], aboveSma200: false, rsi2: 60, sector: 'Energy', sizeBucket: 'mid', adv50: 80e6, phase: 'Markdown', news: { veto: true, absorption: false, bad: 2 } },
    { symbol: 'CCC', name: 'Gamma', signals: ['cipher_confluence', 'pead'], aboveSma200: true, rsi2: null, sector: 'Technology', sizeBucket: 'mega', adv50: null, phase: 'Markup', news: null },
  ]
  const f = (flt: any) => rows.filter((r) => matches(r, flt, ctx)).map((r) => r.symbol)
  it('text search hits ticker and company name', () => {
    expect(f({ q: 'alp' })).toEqual(['AAA'])
    expect(f({ q: 'BBB' })).toEqual(['BBB'])
    expect(f({ q: 'inc' })).toEqual(['BBB'])
  })
  it('signal filters', () => {
    expect(f({ sig: 'any' })).toEqual(['AAA', 'CCC'])
    expect(f({ sig: 'pead' })).toEqual(['CCC'])
  })
  it('news, trend, rsi, sector, size, liquidity, held, favourites', () => {
    expect(f({ news: 'veto' })).toEqual(['BBB'])
    expect(f({ news: 'clean' })).toEqual(['AAA'])
    expect(f({ trend: 'up', rsi: '10' })).toEqual(['AAA']) // CCC has no RSI -> excluded
    expect(f({ sec: 'Technology', size: 'mega' })).toEqual(['CCC'])
    expect(f({ adv: '100' })).toEqual(['AAA']) // missing adv excluded
    expect(f({ held: '1' })).toEqual(['AAA'])
    expect(f({ fav: '1' })).toEqual(['BBB'])
    expect(f({ sig: 'any', trend: 'down' })).toEqual([])
  })
  it('counts active filters; presets only use known keys', () => {
    expect(activeCount({ q: 'x', sig: '', rsi: '5' })).toBe(2)
    for (const p of PRESETS) expect(Object.keys(p.q).length).toBeGreaterThan(0)
  })
})

import { filterRows } from './table'
describe('filterRows', () => {
  const rows = [
    { s: 'AAA', why: 'stop', d: '2026-11-03' },
    { s: 'BBB', why: 'target', d: '2026-11-20' },
    { s: 'ABB', why: 'stop', d: '2026-12-01' },
    { s: 'CCC', why: 'stop', d: null as any },
  ]
  const a = { text: (r: any) => r.s, cat: (r: any) => r.why, date: (r: any) => r.d }
  const f = (x: any) => filterRows(rows, x, a).map((r) => r.s)
  it('combines text, category and inclusive date range', () => {
    expect(f({})).toEqual(['AAA', 'BBB', 'ABB', 'CCC'])
    expect(f({ q: 'ab' })).toEqual(['ABB'])
    expect(f({ cat: 'stop' })).toEqual(['AAA', 'ABB', 'CCC'])
    expect(f({ from: '2026-11-20', to: '2026-12-01' })).toEqual(['BBB', 'ABB'])
    expect(f({ cat: 'stop', from: '2026-11-10' })).toEqual(['ABB'])
  })
})

import { toCsv as toCsv2, guardCell, csvHeader } from './table'
import { strategyCell, filterChips, matches as m2 } from './screener'

describe('csv: raw numbers, units, formula guard', () => {
  const c: Col[] = [
    { key: 's', label: 'Stock', get: (r) => r.s },
    { key: 'p', label: 'Close', unit: 'USD', get: (r) => r.p, fmt: (v) => `$${v.toFixed(2)}` },
    { key: 'c', label: '1d change', unit: '%', get: (r) => r.c, csv: (r) => (r.c == null ? null : r.c * 100), fmt: () => 'x' },
  ]
  it('exports raw values with units in the header, never the formatted strings', () => {
    const out = toCsv2(c, [{ s: 'AAA', p: 12.3456, c: -0.0123 }])
    expect(out).toBe('Stock,Close (USD),1d change (%)\r\nAAA,12.3456,-1.23\r\n')
    expect(csvHeader(c[1])).toBe('Close (USD)')
  })
  it('neutralises formula-injection text but not negative numbers', () => {
    for (const bad of ['=SUM(A1)', '+1', '-1+2', '@cmd', '\tx']) expect(guardCell(bad).startsWith("'")).toBe(true)
    expect(guardCell('normal')).toBe('normal')
    const out = toCsv2(c, [{ s: '=HYPERLINK("x")', p: -5, c: null }])
    expect(out.split('\r\n')[1]).toBe(`"'=HYPERLINK(""x"")",-5,`)
  })
  it('only exports the columns it is given (displayed columns)', () => {
    expect(toCsv2([c[0]], [{ s: 'A' }, { s: 'B' }])).toBe('Stock\r\nA\r\nB\r\n')
  })
})

describe('driven by the registered strategy list (5 strategies)', () => {
  const strategies = ['pullback_rsi2', 'base_breakout', 'pead', 'cipher_confluence', 'range_reversion'].map((id) => ({ id, short: id.slice(0, 4) }))
  const mk = (sym: string, sigs: string[], withRange = true) => ({
    symbol: sym, signals: sigs, aboveSma200: true, rsi2: 3, sector: 'Tech', sizeBucket: 'large', adv50: 9e8, phase: 'Markup', news: null,
    strategies: Object.fromEntries(strategies.filter((s) => withRange || s.id !== 'range_reversion').map((s) => [s.id, { passed: 2, total: 6, signal: sigs.includes(s.id) }])),
  })
  const rows = [mk('AAA', ['range_reversion']), mk('BBB', []), mk('CCC', ['pead'], false), mk('DDD', [])]
  const ctx = { held: new Set<string>(), favs: new Set<string>() }
  const cols: Col[] = [{ key: 'symbol', label: 'Stock', get: (r) => r.symbol }, ...strategies.map((s) => ({ key: 'st:' + s.id, label: s.short, get: (r: any) => strategyCell(r, s.id).score, csv: (r: any) => strategyCell(r, s.id).text }))]
  it('CSV row count equals the visible filtered count; one column per registered strategy', () => {
    const filtered = rows.filter((r) => m2(r, { sig: 'any' }, ctx))
    expect(filtered.map((r) => r.symbol)).toEqual(['AAA', 'CCC'])
    const lines = toCsv2(cols, filtered).trim().split('\r\n')
    expect(lines.length - 1).toBe(filtered.length)
    expect(lines[0].split(',').length).toBe(1 + 5)
    const all = toCsv2(cols, rows).trim().split('\r\n')
    expect(all.length - 1).toBe(rows.length)
  })
  it('a strategy missing from a scan row shows n/a, sorts last, and never crashes filters', () => {
    expect(strategyCell(rows[2], 'range_reversion')).toMatchObject({ state: 'na', score: null, text: 'n/a' })
    expect(strategyCell(rows[0], 'range_reversion')).toMatchObject({ state: 'signal', score: 100 })
    expect(strategyCell({}, 'anything').state).toBe('na')
    expect(strategyCell(undefined, 'x').state).toBe('na')
    expect(rows.filter((r) => m2(r, { sig: 'not_registered' }, ctx))).toEqual([])
    expect(rows.filter((r) => m2(r, { sig: 'range_reversion' }, ctx)).map((r) => r.symbol)).toEqual(['AAA'])
    const sorted = sortRows(rows, cols[5], 'desc').map((r) => r.symbol)
    expect(sorted[0]).toBe('AAA')
    expect(sorted[sorted.length - 1]).toBe('CCC')
  })
  it('chips are labelled from the registered list', () => {
    const chips = filterChips({ sig: 'range_reversion', rsi: '10', held: '1' }, strategies)
    expect(chips.map((c) => c.label)).toEqual(['Signal: rang', 'RSI(2) ≤ 10', 'Held'])
    expect(filterChips({}, strategies)).toEqual([])
  })
})

describe('stage filter (draft phase model)', () => {
  it('filters by stage and labels the chip', () => {
    const ctx = { held: new Set<string>(), favs: new Set<string>() }
    const rows = [{ symbol: 'A', stage: 'BASING_ON_SHELF' }, { symbol: 'B', stage: 'UPTREND' }, { symbol: 'C' }]
    expect(rows.filter((r) => m2(r, { stg: 'BASING_ON_SHELF' }, ctx)).map((r) => r.symbol)).toEqual(['A'])
    expect(filterChips({ stg: 'BASING_ON_SHELF' }, []).map((c) => c.label)).toEqual(['Stage: Basing on shelf'])
  })
})

import { ctxLine } from './context'
describe('ctxLine (record-only context)', () => {
  it('summarises phase, shelf and market; tolerates missing parts', () => {
    expect(ctxLine(null)).toBe('—')
    expect(ctxLine({ v: 'ctx_v1', error: 'x' })).toBe('context unavailable')
    expect(ctxLine({ v: 'ctx_v1', stock: { phase: 'BASING_ON_SHELF', shelf: { position: 'at_top_edge' } }, market: { alignment: 'swirling' } })).toBe('Basing on shelf · shelf top edge · market swirling')
    expect(ctxLine({ v: 'ctx_v1', stock: null, market: { alignment: 'leaning up' } })).toBe('market leaning up')
  })
})

describe('ctxLine with phase-machine history', () => {
  it('adds the weekly state-machine phase when present', () => {
    expect(ctxLine({ stock: { phase: 'DOWNTREND', shelf: { position: 'inside' } }, market: { alignment: 'aligned' }, phases: { week: { phase: 'BASING_ON_SHELF' }, month: 'n/a' } })).toBe('Downtrend · weekly basing on shelf · inside shelf · market aligned')
  })
})
