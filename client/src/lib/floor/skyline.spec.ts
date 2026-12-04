import { describe, expect, it } from 'vitest'
import { SKY_CITY, skylineBuildings, skylineKey, windowOrder } from './skyline'

const sectors = ['Tech', 'Discretionary', 'Industrials', 'Health', 'Finance', 'Energy', 'Utilities', 'Telecom', 'Staples', 'Real estate', 'Materials'].map((s) => ({ sector: s, short: s, day: 0.01 }))
const at = (b: ReturnType<typeof skylineBuildings>, id: string) => b.find((x) => x.id === id)!

describe('skyline data windows', () => {
  it('picks the 8 sectors with the most tracked stocks (ties in wall order), best-seen buildings first; windows by size of move, flat/unknown last', () => {
    const bySymbol: Record<string, { sector: string; day: number | null }> = {
      A: { sector: 'Materials', day: 0.01 }, B: { sector: 'Materials', day: -0.03 }, C: { sector: 'Materials', day: 0 }, D: { sector: 'Materials', day: null },
      E: { sector: 'Energy', day: 0.02 }, F: { sector: 'Energy', day: -0.02 },
      G: { sector: 'Tech', day: 0.005 },
    }
    const b = skylineBuildings({ sectors, bySymbol })
    expect(b.map((x) => x.id)).toEqual(['L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4']) // building order = texture rows 0..7
    // rank: Materials, Energy, Tech, Discretionary, Industrials, Health, Finance, Utilities -> L4, R4, L1, R1, L3, R2, R3, L2
    expect(['L4', 'R4', 'L1', 'R1', 'L3', 'R2', 'R3', 'L2'].map((id) => at(b, id).sector)).toEqual(['Materials', 'Energy', 'Tech', 'Discretionary', 'Industrials', 'Health', 'Finance', 'Utilities'])
    // L4's visible windows are 1, 2, 5, 6, ...: B −3%, A +1%, then C (0) and D (null)
    const l4 = at(b, 'L4').windows
    expect(l4.length).toBe(32)
    expect([l4[1], l4[2], l4[5], l4[6]]).toEqual(['down', 'up', 'flat', 'flat'])
    expect(l4.filter((t) => t !== 'unused').length).toBe(4)
    expect(at(b, 'R4').windows.slice(1, 3)).toEqual(['up', 'down']) // E and F tie on |day|: by symbol
    expect([at(b, 'L4').up, at(b, 'L4').down]).toEqual([1, 1])
    expect(at(b, 'L1').windows).toEqual(['up', ...new Array(17).fill('unused')]) // 3x6: window 0 is visible
    expect(at(b, 'R1').windows.every((t) => t === 'unused')).toBe(true) // no tracked stocks: all unused
  })
  it('fills the visible windows first, then the rest; falls back to the wall order; caps at the window count', () => {
    expect(windowOrder(32, SKY_CITY.visible[3]).slice(0, 18)).toEqual([1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 21, 22, 25, 26, 29, 30, 0, 3])
    expect(windowOrder(18, SKY_CITY.visible[1])).toEqual(Array.from({ length: 18 }, (_, i) => i))
    expect(['L4', 'R4', 'L1', 'R1', 'L3', 'R2', 'R3', 'L2'].map((id) => at(skylineBuildings({ sectors, bySymbol: null }), id).sector)).toEqual(sectors.slice(0, 8).map((s) => s.sector))
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`S${i}`, { sector: 'Health', day: (i % 2 ? -1 : 1) * (i + 1) / 1000 }]))
    const b = skylineBuildings({ sectors, bySymbol: { ...many, X: { sector: null, day: 0.5 }, Y: null } })
    const l4 = at(b, 'L4')
    expect(l4.sector).toBe('Health')
    expect(l4.windows.every((t) => t !== 'unused')).toBe(true) // 40 stocks, 32 windows
    expect(l4.windows[1]).toBe('down') // S39: −4.0%, the first visible window
    expect(skylineBuildings({ sectors: [], bySymbol: many })).toEqual([])
  })
  it('key changes only when a window or sector changes', () => {
    const a = skylineBuildings({ sectors, bySymbol: { A: { sector: 'Tech', day: 0.01 } } })
    const b = skylineBuildings({ sectors, bySymbol: { A: { sector: 'Tech', day: 0.02 } } })
    const c = skylineBuildings({ sectors, bySymbol: { A: { sector: 'Tech', day: -0.01 } } })
    expect(skylineKey(a)).toBe(skylineKey(b))
    expect(skylineKey(a)).not.toBe(skylineKey(c))
  })
})
