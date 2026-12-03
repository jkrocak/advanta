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
  it('exports displayed values, escapes quotes/commas, header included', () => {
    const csv = toCsv(cols, [{ s: 'A,B', x: 1.25 }, { s: 'C', x: null }])
    expect(csv).toBe('Symbol,"Value, ""x"""\r\n"A,B",1.3\r\nC,\r\n')
  })
  it('uses a csv getter when given', () => {
    const c: Col[] = [{ key: 'p', label: 'P', get: () => 0.123, fmt: () => '12.3%', csv: () => 0.123 }]
    expect(toCsv(c, [{}])).toBe('P\r\n0.123\r\n')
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
