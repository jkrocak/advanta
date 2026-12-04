import { describe, expect, it } from 'vitest'
import { tickerItems, tickerKey } from './ticker'

describe('ceiling ticker items', () => {
  it('puts up items outside and down items inside, from indices, breadth and sectors', () => {
    const t = tickerItems({
      indices: [{ label: 'S&P 500', change: 0.0023 }, { label: 'Nasdaq-100', change: -0.0131 }, { label: 'Dow', change: 0.0014 }],
      sectors: [{ short: 'Tech', day: 0.023 }, { short: 'Finance', day: -0.019 }, { short: 'Energy', day: 0.005 }, { short: 'Health', day: -0.003 }],
      bySymbol: { A: { day: 0.01 }, B: { day: 0.02 }, C: { day: -0.01 }, D: { day: 0 }, E: { day: null } },
    })
    expect(t.up.map((i) => i.text)).toEqual(['S&P 500 +0.23%', 'DOW +0.14%', 'ADVANCERS 2', 'TECH +2.30%', 'ENERGY +0.50%'])
    expect(t.down.map((i) => i.text)).toEqual(['NASDAQ-100 −1.31%', 'DECLINERS 1', 'FINANCE −1.90%', 'HEALTH −0.30%'])
    expect(t.up.every((i) => i.tone === 'up')).toBe(true)
    expect(t.down.every((i) => i.tone === 'down')).toBe(true)
  })
  it('skips unknown values and puts flat ones (0.00% once rounded) last on the outside, neutral', () => {
    const t = tickerItems({ indices: [{ label: 'S&P 500', change: null }, { label: 'Dow', change: undefined }, { label: 'Nasdaq-100', change: 0.00004 }], sectors: [{ short: 'Tech', day: NaN }, { short: 'Utilities', day: -0.00004 }, { short: 'Energy', day: 0.012 }] })
    expect(t.up).toEqual([{ text: 'ENERGY +1.20%', tone: 'up' }, { text: 'NASDAQ-100 0.00%', tone: 'flat' }, { text: 'UTILITIES 0.00%', tone: 'flat' }])
    expect(t.down).toEqual([])
  })
  it('starts each face with a neutral LAST CLOSE tag while the market is closed (only when there is something to show)', () => {
    const x = { indices: [{ label: 'Dow', change: 0.01 }, { label: 'S&P 500', change: -0.01 }], sectors: [] }
    const t = tickerItems({ ...x, closed: true })
    expect(t.up).toEqual([{ text: 'LAST CLOSE', tone: 'flat' }, { text: 'DOW +1.00%', tone: 'up' }])
    expect(t.down).toEqual([{ text: 'LAST CLOSE', tone: 'flat' }, { text: 'S&P 500 −1.00%', tone: 'down' }])
    expect(tickerItems({ ...x, closed: false }).up[0].text).toBe('DOW +1.00%')
    expect(tickerItems({ indices: [], sectors: [], closed: true })).toEqual({ up: [], down: [] })
    expect(tickerKey(t)).not.toBe(tickerKey(tickerItems(x)))
  })
  it('is empty with no data, and its key changes only when the items do', () => {
    const e = tickerItems({ indices: [], sectors: [], bySymbol: null })
    expect(e).toEqual({ up: [], down: [] })
    const a = tickerItems({ indices: [{ label: 'Dow', change: 0.01 }], sectors: [] }), b = tickerItems({ indices: [{ label: 'Dow', change: 0.01 }], sectors: [] }), c = tickerItems({ indices: [{ label: 'Dow', change: -0.01 }], sectors: [] })
    expect(tickerKey(a)).toBe(tickerKey(b))
    expect(tickerKey(a)).not.toBe(tickerKey(c))
  })
})
