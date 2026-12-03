import { describe, expect, it } from 'vitest'
import { deriveDesks, scanInfo } from './desks'

const pf = { sleeves: [{ id: 'a', short: 'Alpha', name: 'Alpha long', rung: 'daily', open: 1 }, { id: 'b', short: 'Beta', rung: 'weekly' }, { id: 'c', short: 'Gamma', rung: '4h' }] }
const prov = { lastRun: { status: 'ok', summary: { checked: 250 } }, everyMin: 15, marketOpen: true, lastCheckedAt: '2026-12-03T20:31:00Z', rules: { daily: { active: true }, weekly: { active: false }, '4h': { active: true } },
  board: [{ strategyId: 'a', symbol: 'ZZ', status: 'likely', met: 8, of: 9 }, { strategyId: 'a', symbol: 'AA', status: 'confirmed', met: 9, of: 9 }, { strategyId: 'a', symbol: 'QQ', status: 'not_confirmed' }, { strategyId: 'c', symbol: 'CC', status: 'likely', met: 5, of: 9 }] }
const now = Date.parse('2026-12-03T20:40:00Z')

describe('trading floor desks', () => {
  it('makes one desk per configured strategy (not a fixed list) with its own candidates and count', () => {
    const d = deriveDesks(prov, pf, now)
    expect(d.map((x) => x.name)).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(d[0].opportunityCount).toBe(2)
    expect(d[0].candidates.map((c) => c.symbol)).toEqual(['AA', 'ZZ'])
    expect(d[0].status).toBe('opportunities')
    expect(d[1].status).toBe('disabled')
    expect(d[2].opportunityCount).toBe(1)
  })
  it('a failed watch step shows as an error, never as fresh opportunities', () => {
    const d = deriveDesks({ ...prov, lastRun: { status: 'failed' } }, pf, now)
    expect(d[0].status).toBe('error')
  })
  it('flags a late scan while the market is open', () => {
    expect(scanInfo(prov, now).stale).toBe(false)
    expect(scanInfo(prov, now + 60 * 60_000).stale).toBe(true)
    expect(scanInfo({ ...prov, marketOpen: false }, now + 60 * 60_000).stale).toBe(false)
  })
})
