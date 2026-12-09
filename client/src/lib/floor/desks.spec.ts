import { describe, expect, it } from 'vitest'
import { applyDeskPanels, deriveDesks, floorDeskId, mergeDeskFamilies, scanInfo, tradeDeskId, waitDeskId, type DeskState } from './desks'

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

describe('applyDeskPanels: bubbles and monitors follow the panel lists', () => {
  const base = deriveDesks(prov, pf, now)
  const wait = [
    { symbol: 'AAPL', strategyId: 'a', strats: [{ id: 'a' }], kind: 'order', met: 3, of: 3, price: 10, firstPrice: 10, spark: [10], tf: 'daily' },
    { symbol: 'MSFT', strategyId: 'a', strats: [{ id: 'a' }, { id: 'c' }], kind: 'order', met: 3, of: 3, price: 20, firstPrice: 20, spark: [], tf: 'daily' },
  ]
  const trades = [
    { symbol: 'TGT', strategyId: 'b', strats: [{ id: 'b' }], price: 50, entry: 40, cost: 80 },
    { symbol: 'DUAL', strategyId: 'a', strats: [{ id: 'a' }, { id: 'c' }], price: 10, entry: 9 },
    { symbol: 'SHAD', strategyId: 'random_4h', strats: [{ id: 'random_4h' }], control: true, price: 1, entry: 1, cost: 10 },
  ]
  const items = [
    { symbol: 'TGT', strategyId: 'b', cost: 80 },
    { symbol: 'DUAL', strategyId: 'a', cost: 10 },
    { symbol: 'DUAL', strategyId: 'c', cost: 90 },
    { symbol: 'SHAD', strategyId: 'random_4h', cost: 10, control: true },
  ]
  it('assigns a Potential Buys card to the lead strategy so the left bubbles sum to the panel total', () => {
    expect(waitDeskId(wait[1])).toBe('a')
    const d = applyDeskPanels(base, wait, [], [])
    expect(d.map((x) => [x.name, x.opportunityCount, x.open])).toEqual([['Alpha', 2, 0], ['Beta', 0, 0], ['Gamma', 0, 0]])
    expect(d.reduce((n, x) => n + x.opportunityCount, 0)).toBe(wait.length)
  })
  it('assigns an In Trades card to the largest position-value desk; shadow rows are not counted', () => {
    expect(tradeDeskId(trades[1], items)).toBe('c')
    expect(tradeDeskId(trades[2], items)).toBe(null)
    const d = applyDeskPanels(base, [], trades, items)
    expect(d.map((x) => [x.name, x.open, x.candidates.map((c) => c.symbol)])).toEqual([
      ['Alpha', 0, []],
      ['Beta', 1, ['TGT']],
      ['Gamma', 1, ['DUAL']],
    ])
    expect(d.reduce((n, x) => n + x.open, 0)).toBe(2) // not 3: the shadow row has no desk
  })
  it('monitor list is In Trades then Potential Buys; No stocks only when both bubbles are 0', () => {
    const d = applyDeskPanels(base, wait, trades, items)
    expect(d[0].opportunityCount).toBe(2)
    expect(d[0].open).toBe(0)
    expect(d[0].candidates.map((c) => c.symbol)).toEqual(['AAPL', 'MSFT'])
    expect(d[1].opportunityCount).toBe(0)
    expect(d[1].open).toBe(1)
    expect(d[1].candidates.map((c) => c.symbol)).toEqual(['TGT'])
    expect(d[2].candidates.map((c) => c.symbol)).toEqual(['DUAL'])
    expect(d.every((x) => (x.opportunityCount + x.open === 0) === (x.candidates.length === 0))).toBe(true)
  })
})

describe('mergeDeskFamilies (v9)', () => {
  const mk = (id: string, cands: [string, string][], open: number, opp: number): DeskState => ({ strategyId: id, name: id === 'cipher_confluence_v1_1' ? 'Cipher 1.1' : 'Cipher', long: '', tf: 'daily', status: opp ? 'opportunities' : 'idle', opportunityCount: opp, open, lastUpdatedAt: null, candidates: cands.map(([symbol, status]) => ({ symbol, status, met: 0, of: 0, price: null, firstPrice: null, spark: [], trigger: '', tf: 'daily' })) })
  it('merges versions of one family into one desk: trades first, counts summed, first id kept', () => {
    const a = mk('cipher_confluence', [['AAA', 'open'], ['BBB', 'likely']], 1, 1)
    const b = mk('cipher_confluence_v1_1', [['CCC', 'open'], ['BBB', 'likely'], ['DDD', 'confirmed']], 1, 2)
    const out = mergeDeskFamilies([a, b, mk('pead', [], 0, 0)])
    expect(out.map((d) => d.strategyId)).toEqual(['cipher_confluence', 'pead'])
    expect(out[0].candidates.map((c) => c.symbol)).toEqual(['AAA', 'CCC', 'BBB', 'DDD'])
    expect(out[0].open).toBe(2); expect(out[0].opportunityCount).toBe(3); expect(out[0].name).toBe('Cipher')
    expect(floorDeskId('cipher_confluence_v1_1', out)).toBe('cipher_confluence')
    expect(floorDeskId('wolfe_wave@1.1', out)).toBe('wolfe_wave@1.1')
  })
})
