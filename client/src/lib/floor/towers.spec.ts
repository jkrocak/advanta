import { describe, expect, it } from 'vitest'
import { TOWER_HOOKS, TOWER_RGB, TOWER_ROWS, TOWER_SECTORS, towerKey, towerTexture, towerWindows } from './towers'

const by = {
  AAPL: { sector: 'Technology', day: 0.01 },
  MSFT: { sector: 'Technology', day: -0.03 },
  NVDA: { sector: 'Technology', day: 0.00002 }, // flat once rounded: last
  ORCL: { sector: 'Technology', day: null }, // unknown: last
  XOM: { sector: 'Energy', day: 0.02 },
  NEE: { sector: 'Utilities', day: -0.01 },
  DUK: { sector: 'Utilities', day: -0.002 },
  T: { sector: 'Telecommunications', day: 0.004 },
  ZZZ: { sector: 'Unknown sector', day: 0.5 }, // in neither tower
  NOS: { day: 0.1 }, // no sector
}

describe('towerWindows', () => {
  it('has the approved sectors, left to right', () => {
    expect(TOWER_SECTORS.L).toEqual(['Technology', 'Consumer Discretionary', 'Industrials', 'Health Care', 'Finance', 'Energy'])
    expect(TOWER_SECTORS.R).toEqual(['Utilities', 'Telecommunications', 'Consumer Staples', 'Real Estate', 'Basic Materials'])
    const t = towerWindows({ bySymbol: by })
    expect(t.left.columns.map((c) => c.sector)).toEqual([...TOWER_SECTORS.L])
    expect(t.right.columns.map((c) => c.sector)).toEqual([...TOWER_SECTORS.R])
  })
  it('one window per stock, top-down from the largest move, padded to the same N in every column', () => {
    const t = towerWindows({ bySymbol: by }, 6)
    const tech = t.left.columns[0]
    expect(tech.symbols).toEqual(['MSFT', 'AAPL', 'NVDA', 'ORCL'])
    expect(tech.cells).toEqual(['down', 'up', 'flat', 'flat', 'unused', 'unused'])
    for (const c of [...t.left.columns, ...t.right.columns]) expect(c.cells).toHaveLength(6)
    expect(t.left.columns[1].cells).toEqual(new Array(6).fill('unused'))
    expect(towerWindows({ bySymbol: by }).left.columns[0].cells).toHaveLength(TOWER_ROWS)
  })
  it('cuts a long sector at N rows (the largest moves kept)', () => {
    const t = towerWindows({ bySymbol: by }, 2)
    expect(t.left.columns[0].symbols).toEqual(['MSFT', 'AAPL'])
    expect(t.left.total).toBe(5) // the count is every tracked stock, not only the windows
  })
  it('roof light: beaconTone over all the tower\'s tracked stocks; dim with no day value', () => {
    const t = towerWindows({ bySymbol: by })
    expect([t.left.up, t.left.total, t.left.beacon]).toEqual([2, 5, 'red']) // AAPL, XOM up of 5
    expect([t.right.up, t.right.total, t.right.beacon]).toEqual([1, 3, 'red'])
    expect(towerWindows({ bySymbol: { A: { sector: 'Energy', day: 0.01 }, B: { sector: 'Finance', day: 0.02 }, C: { sector: 'Finance', day: -0.01 } } }).left.beacon).toBe('green')
    expect(towerWindows({ bySymbol: { A: { sector: 'Energy', day: null } } }).left.beacon).toBe('dim')
    const e = towerWindows({})
    expect([e.left.beacon, e.right.beacon, e.left.total]).toEqual(['dim', 'dim', 0])
  })
})

describe('towerTexture', () => {
  it('texel (col, row) = sector col, stock rank row; row 0 = top; unused alpha 0', () => {
    const t = towerWindows({ bySymbol: by }, 4), tex = towerTexture(t.left)
    expect([tex.width, tex.height]).toEqual([6, 4])
    const px = (col: number, row: number) => Array.from(tex.data.slice((row * tex.width + col) * 4, (row * tex.width + col) * 4 + 4))
    expect(px(0, 0)).toEqual([...TOWER_RGB.down, 255]) // Technology's largest move: MSFT down
    expect(px(0, 1)).toEqual([...TOWER_RGB.up, 255])
    expect(px(0, 2)).toEqual([...TOWER_RGB.flat, 255])
    expect(px(5, 0)).toEqual([...TOWER_RGB.up, 255]) // Energy: XOM
    expect(px(1, 0)).toEqual([0, 0, 0, 0])
    expect(px(5, 1)).toEqual([0, 0, 0, 0])
  })
})

describe('towerKey and hooks', () => {
  it('changes with the windows and the beacon only', () => {
    const a = towerWindows({ bySymbol: by }), b = towerWindows({ bySymbol: { ...by, AAPL: { sector: 'Technology', day: 0.011 } } })
    expect(towerKey(a)).toBe(towerKey(b))
    expect(towerKey(towerWindows({ bySymbol: { ...by, AAPL: { sector: 'Technology', day: -0.011 } } }))).not.toBe(towerKey(a))
  })
  it('names the meshes it hooks (provisional, until the bake manifest)', () => {
    expect(TOWER_HOOKS).toEqual({ win: { L: 'TOWER_WIN_L', R: 'TOWER_WIN_R' }, beacon: { L: 'TOWER_BEACON_L', R: 'TOWER_BEACON_R' } })
  })
})
