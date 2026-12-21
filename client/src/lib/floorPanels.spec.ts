import { describe, expect, it } from 'vitest'
import { floorTarget, panelQuery } from './floorPanels'

const floor = (query: Record<string, string> = {}) => ({ path: '/', query, matched: [{}] })
describe('floor panels: links stay on the floor', () => {
  it('a stock link opens the Market sheet on that stock, keeping the room', () => {
    expect(floorTarget({ path: '/stocks/aapl', query: {} }, floor({ room: 'v9', panel: 'strategies', s: 'pead' }))).toEqual({ path: '/', query: { room: 'v9', panel: 'market', mt: 'stocks', sym: 'AAPL' } })
  })
  it('inside the Market sheet the screener filters carry over', () => {
    expect(floorTarget({ path: '/stocks/NVDA', query: {} }, floor({ panel: 'market', mt: 'stocks', sec: 'Tech', sym: 'AAPL' }))?.query).toEqual({ panel: 'market', mt: 'stocks', sec: 'Tech', sym: 'NVDA' })
  })
  it('Strategies, Stocks, Patterns and Journal links open their sheet', () => {
    expect(floorTarget({ path: '/strategy', query: { s: 'pead', view: 'trades' } }, floor())?.query).toEqual({ s: 'pead', view: 'trades', panel: 'strategies' })
    expect(floorTarget({ path: '/stocks', query: {} }, floor())?.query).toEqual({ panel: 'market', mt: 'stocks' })
    expect(floorTarget({ path: '/patterns', query: {} }, floor())?.query).toEqual({ panel: 'market', mt: 'patterns' })
    expect(floorTarget({ path: '/journal', query: {} }, floor())?.query).toEqual({ panel: 'market', mt: 'journal' })
    expect(floorTarget({ path: '/flow', query: {} }, floor())?.query).toEqual({ panel: 'market', mt: 'flow' })
  })
  it('leaves normal navigation alone: off the floor, the first load, other pages', () => {
    expect(floorTarget({ path: '/stocks/AAPL', query: {} }, { path: '/strategy', query: {}, matched: [{}] })).toBeNull()
    expect(floorTarget({ path: '/stocks/AAPL', query: {} }, { path: '/', query: {}, matched: [] })).toBeNull()
    expect(floorTarget({ path: '/crypto', query: {} }, floor())).toBeNull()
    expect(floorTarget({ path: '/lab', query: {} }, floor())).toBeNull()
  })
  it('panelQuery keeps only the floor keys', () => {
    expect(panelQuery({ room: 'v9', panel: 'market', sym: 'X' }, 'strategies', { s: 'pead' })).toEqual({ room: 'v9', panel: 'strategies', s: 'pead' })
    expect(panelQuery({ room: 'v9', panel: 'market', sym: 'X' }, null)).toEqual({ room: 'v9' })
  })
})
