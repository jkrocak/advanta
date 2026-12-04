import { describe, expect, it } from 'vitest'
import { skylineBuildings, skylineKey } from './skyline'

const sectors = ['Tech', 'Discretionary', 'Industrials', 'Health', 'Finance', 'Energy', 'Utilities', 'Telecom', 'Staples', 'Real estate', 'Materials'].map((s) => ({ sector: s, short: s, day: 0.01 }))

describe('skyline data windows', () => {
  it('picks the 8 sectors with the most tracked stocks (ties in wall order); windows by size of move, flat/unknown last', () => {
    const bySymbol: Record<string, { sector: string; day: number | null }> = {
      A: { sector: 'Materials', day: 0.01 }, B: { sector: 'Materials', day: -0.03 }, C: { sector: 'Materials', day: 0 }, D: { sector: 'Materials', day: null },
      E: { sector: 'Energy', day: 0.02 }, F: { sector: 'Energy', day: -0.02 },
      G: { sector: 'Tech', day: 0.005 },
    }
    const b = skylineBuildings({ sectors, bySymbol })
    expect(b.map((x) => x.sector)).toEqual(['Materials', 'Energy', 'Tech', 'Discretionary', 'Industrials', 'Health', 'Finance', 'Utilities'])
    expect(b[0].windows).toEqual(['down', 'up', 'flat', 'flat']) // B −3%, A +1%, then C (0) and D (null)
    expect(b[1].windows).toEqual(['up', 'down']) // E and F tie on |day|: by symbol
    expect([b[0].up, b[0].down]).toEqual([1, 1])
    expect(b[3].windows).toEqual([]) // no tracked stocks: no windows
  })
  it('falls back to the wall order with no per-symbol data, caps the windows, and ignores stocks of unknown sectors', () => {
    expect(skylineBuildings({ sectors, bySymbol: null }).map((x) => x.sector)).toEqual(sectors.slice(0, 8).map((s) => s.sector))
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`S${i}`, { sector: 'Health', day: (i % 2 ? -1 : 1) * (i + 1) / 1000 }]))
    const b = skylineBuildings({ sectors, bySymbol: { ...many, X: { sector: null, day: 0.5 }, Y: null } }, 8, 32)
    expect(b[0].sector).toBe('Health')
    expect(b[0].windows.length).toBe(32)
    expect(b[0].windows[0]).toBe('down') // S39: −4.0%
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
