import { describe, it, expect } from 'vitest'
import { benchRows, pairText, badges, countsText, shadowRow, type BenchFamily } from './bench'

const fam = (family: string, o: Partial<BenchFamily> = {}): BenchFamily => ({ family, code: family.slice(0, 4).toUpperCase(), name: family, short: family, versions: ['1.0.0'], side: 'long', trigger: 'close', parent: null, parentName: null, forwardFrom: '2026-12-14', since: '2026-12-14', closed: 0, open: 0, pending: 0, avgR: null, shrunkR: null, winRate: null, rulesText: { entry: ['e'], exit: ['x'] }, source: [], ...o })
const ALL = [
  fam('ibs_reversion', { forwardFrom: '2026-12-09', closed: 4 }), fam('turtle_breakout', { forwardFrom: '2026-12-09' }), fam('rs_line_high', { forwardFrom: '2026-12-09' }),
  fam('value_return'), fam('value_return_short', { side: 'short' }), fam('two_shelf_short', { side: 'short' }), fam('two_shelf_long'),
  fam('value_return_live', { trigger: 'intraday', parent: 'value_return', parentName: 'Value return' }),
  fam('value_return_short_live', { trigger: 'intraday', parent: 'value_return_short', parentName: 'Value return short', side: 'short' }),
  fam('two_shelf_short_live', { trigger: 'intraday', parent: 'two_shelf_short', parentName: 'Two-shelf short', side: 'short' }),
  fam('two_shelf_long_live', { trigger: 'intraday', parent: 'two_shelf_long', parentName: 'Two-shelf long' }),
  fam('turtle_breakout_live', { trigger: 'intraday', parent: 'turtle_breakout', parentName: 'Turtle' }),
  fam('high52_live', { trigger: 'intraday', parent: 'high52_momentum', parentName: '52-wk high' }),
]

describe('Strategies page bench section', () => {
  it('lists every bench family, including the older ones', () => {
    const rows = benchRows({ benchFamilies: ALL })
    expect(rows).toHaveLength(13)
    for (const f of ['ibs_reversion', 'turtle_breakout', 'rs_line_high', 'value_return', 'value_return_short', 'two_shelf_short', 'two_shelf_long', 'high52_live']) expect(rows.map((r) => r.family)).toContain(f)
  })
  it('puts each intraday version right after the close-based strategy it is paired with, and says so', () => {
    const ids = benchRows({ benchFamilies: ALL }).map((r) => r.family)
    expect(ids.indexOf('value_return_live')).toBe(ids.indexOf('value_return') + 1)
    expect(ids.indexOf('turtle_breakout_live')).toBe(ids.indexOf('turtle_breakout') + 1)
    expect(pairText(ALL.find((r) => r.family === 'two_shelf_long_live')!)).toMatch(/Intraday version of Two-shelf long/)
    expect(pairText(ALL.find((r) => r.family === 'value_return')!)).toBeNull()
  })
  it('badges show short, the trigger timing and the version', () => {
    expect(badges(ALL.find((r) => r.family === 'two_shelf_short_live')!)).toEqual(['short', 'intraday', '1.0.0'])
    expect(badges(ALL.find((r) => r.family === 'ibs_reversion')!)).toEqual(['on the close', '1.0.0'])
    expect(countsText(ALL[0])).toBe('4 closed · 0 open · 0 pending')
  })
  it('the HI52 shadow row is clearly marked practice and shows the switch and count', () => {
    const s = shadowRow({ mode: 'shadow', shadowRows: 3 })
    expect(s.title).toBe('HI52 intraday (shadow)')
    expect(s.marker).toBe('practice / shadow: records would-be entries, changes nothing')
    expect(s).toMatchObject({ mode: 'shadow', count: 3 })
    expect(shadowRow(null)).toMatchObject({ mode: 'unknown', count: 0 })
    expect(benchRows(null)).toEqual([])
  })
})
