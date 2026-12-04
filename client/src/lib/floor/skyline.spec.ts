import { describe, expect, it } from 'vitest'
import { SKY_CITY, beaconTone, skylineBuildings, skylineKey, windowOrder } from './skyline'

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
    expect(l4.extra).toEqual(['down', 'up', 'down', 'up', 'down', 'up', 'down', 'up']) // past the 32 windows: S7 (−0.8%) .. S0 (+0.1%)
    const lots = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`T${i}`, { sector: 'Health', day: 0.01 }]))
    expect(at(skylineBuildings({ sectors, bySymbol: lots }), 'L4').extra).toHaveLength(64) // capped at SKY_EXTRA per window
    expect(at(b, 'R1').extra).toEqual([])
    expect(skylineBuildings({ sectors: [], bySymbol: many })).toEqual([])
  })
  it('key changes only when a window or sector changes', () => {
    const a = skylineBuildings({ sectors, bySymbol: { A: { sector: 'Tech', day: 0.01 } } })
    const b = skylineBuildings({ sectors, bySymbol: { A: { sector: 'Tech', day: 0.02 } } })
    const c = skylineBuildings({ sectors, bySymbol: { A: { sector: 'Tech', day: -0.01 } } })
    expect(skylineKey(a)).toBe(skylineKey(b))
    expect(skylineKey(a)).not.toBe(skylineKey(c))
    const many = (d: number) => Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`S${i}`, { sector: 'Tech', day: i === 0 ? d : 0.05 }]))
    expect(skylineKey(skylineBuildings({ sectors, bySymbol: many(0.01) }))).not.toBe(skylineKey(skylineBuildings({ sectors, bySymbol: many(-0.01) }))) // an extra office's tone
  })
})

describe('rooftop beacons', () => {
  it('beaconTone: green only above 50% up, red at 50% or below, dim with no stocks', () => {
    expect(beaconTone(6, 10)).toBe('green')
    expect(beaconTone(5, 10)).toBe('red') // exactly half: red
    expect(beaconTone(4, 10)).toBe('red')
    expect(beaconTone(0, 10)).toBe('red')
    expect(beaconTone(10, 10)).toBe('green')
    expect(beaconTone(2, 3)).toBe('green')
    expect(beaconTone(1, 2)).toBe('red')
    expect(beaconTone(1, 1)).toBe('green')
    expect(beaconTone(0, 0)).toBe('dim')
  })
  it('counts every tracked stock of the sector (not only the windows); flat and unknown are not up; no data is dim', () => {
    // Health: 40 stocks on a 32-window building, 21 up (the 8 left out of the windows are all up) -> green
    const many: Record<string, { sector: string; day: number | null }> = {}
    for (let i = 0; i < 40; i++) many[`H${String(i).padStart(2, '0')}`] = { sector: 'Health', day: i < 19 ? -0.05 : i < 21 ? 0.04 : 0.001 }
    // Tech: 10 stocks, 5 up, 1 flat (0.00% once rounded), 1 unknown, 3 down -> 5 of 10 = red
    const tech = { T0: 0.01, T1: 0.02, T2: 0.03, T3: 0.04, T4: 0.05, T5: 0.00004, T6: null, T7: -0.01, T8: -0.02, T9: -0.03 }
    for (const [k, d] of Object.entries(tech)) many[k] = { sector: 'Tech', day: d }
    many.Z = { sector: 'Energy', day: null } // only unknown days: no data yet
    const b = skylineBuildings({ sectors, bySymbol: many })
    const h = at(b, 'L4'), t = at(b, 'R4')
    expect([h.sector, h.tracked, h.trackedUp, h.beacon]).toEqual(['Health', 40, 21, 'green'])
    expect(h.up).toBeLessThan(h.down) // the windows alone would say red
    expect([t.sector, t.tracked, t.trackedUp, t.beacon]).toEqual(['Tech', 10, 5, 'red'])
    many.T5 = { sector: 'Tech', day: 0.001 } // now 6 of 10
    expect(at(skylineBuildings({ sectors, bySymbol: many }), 'R4').beacon).toBe('green')
    expect(at(b, 'L1')).toMatchObject({ sector: 'Energy', tracked: 1, trackedUp: 0, beacon: 'dim' })
    expect(at(b, 'R1')).toMatchObject({ tracked: 0, beacon: 'dim' }) // a sector with no tracked stocks
    expect(skylineBuildings({ sectors: sectors.slice(0, 3), bySymbol: many }).filter((x) => !x.sector).every((x) => x.beacon === 'dim')).toBe(true) // buildings with no sector
  })
  it('key changes when a beacon changes even if no window does', () => {
    const base = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`H${String(i).padStart(2, '0')}`, { sector: 'Health', day: i < 20 ? -0.05 : 0.001 }]))
    const a = skylineBuildings({ sectors, bySymbol: base })
    const b = skylineBuildings({ sectors, bySymbol: { ...base, H39: { sector: 'Health', day: 0.002 }, X: { sector: 'Health', day: 0.0011 } } })
    expect(at(a, 'L4').beacon).toBe('red') // 20 of 40
    expect(at(b, 'L4').beacon).toBe('green') // 21 of 41
    expect(at(a, 'L4').windows).toEqual(at(b, 'L4').windows)
    expect(skylineKey(a)).not.toBe(skylineKey(b))
  })
})
