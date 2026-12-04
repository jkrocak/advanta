import { describe, expect, it } from 'vitest'
import { TOWER_GRID, TOWER_MESHES, TOWER_RGB, TOWER_ROWS, TOWER_SECTORS, towerKey, towerTextureGrid, towerWindows, TOWER_CODES, towerLabelQuads } from './towers'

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
    expect(TOWER_ROWS).toBe(48) // the round-5 towers' floors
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

describe('towerTextureGrid', () => {
  const px = (tex: { width: number; data: Uint8Array }, col: number, row: number) => Array.from(tex.data.slice((row * tex.width + col) * 4, (row * tex.width + col) * 4 + 4))
  it('one shared 11 x 48 texture: left sectors cols 0-5, right 6-10; index = row * 11 + col; row 0 = top; unused alpha 0', () => {
    const tex = towerTextureGrid(towerWindows({ bySymbol: by }))
    expect(TOWER_GRID).toEqual({ width: 11, height: 48 })
    expect([tex.width, tex.height, tex.data.length]).toEqual([11, 48, 11 * 48 * 4])
    expect(px(tex, 0, 0)).toEqual([...TOWER_RGB.down, 255]) // Technology's largest move: MSFT down
    expect(px(tex, 0, 1)).toEqual([...TOWER_RGB.up, 255])
    expect(px(tex, 0, 2)).toEqual([...TOWER_RGB.flat, 255])
    expect(px(tex, 0, 4)).toEqual([0, 0, 0, 0])
    expect(px(tex, 5, 0)).toEqual([...TOWER_RGB.up, 255]) // Energy: XOM
    expect(px(tex, 1, 0)).toEqual([0, 0, 0, 0])
    expect(px(tex, 6, 0)).toEqual([...TOWER_RGB.down, 255]) // Utilities (right tower, col 6): NEE -1% first
    expect(px(tex, 6, 1)).toEqual([...TOWER_RGB.down, 255]) // DUK
    expect(px(tex, 7, 0)).toEqual([...TOWER_RGB.up, 255]) // Telecommunications: T
    expect(px(tex, 10, 0)).toEqual([0, 0, 0, 0]) // Basic Materials: none
    expect(tex.data.slice(47 * 11 * 4).every((v) => v === 0)).toBe(true) // the bottom floor: nothing that deep
  })
  it('a full column fills all 48 floors, the 49th stock left out', () => {
    const many = Object.fromEntries(Array.from({ length: 49 }, (_, i) => [`F${i}`, { sector: 'Finance', day: 0.01 + i / 1000 }]))
    const tex = towerTextureGrid(towerWindows({ bySymbol: many }))
    for (let row = 0; row < 48; row++) expect(px(tex, 4, row)).toEqual([...TOWER_RGB.up, 255])
    expect(px(tex, 3, 0)).toEqual([0, 0, 0, 0])
  })
})

describe('towerKey and hooks', () => {
  it('changes with the windows and the beacon only', () => {
    const a = towerWindows({ bySymbol: by }), b = towerWindows({ bySymbol: { ...by, AAPL: { sector: 'Technology', day: 0.011 } } })
    expect(towerKey(a)).toBe(towerKey(b))
    expect(towerKey(towerWindows({ bySymbol: { ...by, AAPL: { sector: 'Technology', day: -0.011 } } }))).not.toBe(towerKey(a))
  })
  it('names the round-5/6/7 meshes it hooks (manifest-r7b.json)', () => {
    expect(TOWER_MESHES).toEqual({ win: { L: 'TOWER_WIN_L', R: 'TOWER_WIN_R' }, roof: { L: 'TOWER_ROOF_L', R: 'TOWER_ROOF_R' } })
  })
})

describe('sector code plates (round 7)', () => {
  it('one 2-letter code per sector column, in the towers\' column order', () => {
    expect(TOWER_CODES.L).toHaveLength(TOWER_SECTORS.L.length)
    expect(TOWER_CODES.R).toHaveLength(TOWER_SECTORS.R.length)
    expect([...TOWER_CODES.L, ...TOWER_CODES.R].join(' ')).toBe('TC DS IN HL FN EN UT TL ST RE MT')
    expect(new Set([...TOWER_CODES.L, ...TOWER_CODES.R]).size).toBe(11)
  })
  it('puts a plate above each column of the shared grid, left to right, on the tower face', () => {
    const q = towerLabelQuads()
    expect(q.map((x) => x.col)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(q.map((x) => x.code).join(' ')).toBe('TC DS IN HL FN EN UT TL ST RE MT')
    const cx = (x: (typeof q)[number]) => (x.corners[0][0] + x.corners[1][0]) / 2
    for (let i = 1; i < 6; i++) expect(cx(q[i])).toBeGreaterThan(cx(q[i - 1]))
    for (let i = 7; i < 11; i++) expect(cx(q[i])).toBeGreaterThan(cx(q[i - 1]))
    expect(cx(q[0])).toBeCloseTo(-95.9 + 0.5 * 0.218, 0) // the left tower's first column (windows centre x -95.875)
    expect(cx(q[6])).toBeCloseTo(81.7 - 0.5 * 0.218, 0) // the right tower's first column (windows centre x 81.71)
    for (const x of q) { expect(x.corners[0][1]).toBeGreaterThan(14.17); expect(x.corners[2][1]).toBeGreaterThan(x.corners[0][1]) }
  })
})
