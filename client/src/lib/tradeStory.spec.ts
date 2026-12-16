import { describe, expect, it } from 'vitest'
import { rowOf, toExample, tradeStory } from './tradeStory'
import { PAGE_GUIDES } from './pageGuides'

describe('tradeStory', () => {
  it('open trade: buy, the stop as 1R in dollars, the target in R, and now', () => {
    const t = rowOf('open', { _id: 'a', symbol: 'AAPL', strategyId: 'pullback_rsi2', shares: 10, entry: 100, stop: 92, target: 116, price: 104, unrealized: 40, openR: 0.5, entryDate: '2026-12-09' })
    const s = tradeStory(t, 'RSI2')
    expect(s.tone).toBe('up')
    expect(s.plan).toEqual({ riskPerShare: 8, riskTotal: 80, targetR: 2, nowR: 0.5 })
    expect(s.lines[0]).toBe('RSI2 bought 10 shares of AAPL at $100.00 on Dec 9.')
    expect(s.lines[1]).toContain('$80')
    expect(s.lines[1]).toContain('1R')
    expect(s.lines[2]).toBe('The target is $116.00, 2.0R above the buy.')
    expect(s.lines[3]).toBe('Now $104.00: +$40.00 (+0.50R) since the buy.')
  })

  it('open trade with no fixed target explains the exit rule instead', () => {
    const s = tradeStory(rowOf('open', { _id: 'b', symbol: 'MSFT', strategyId: 'high52_momentum', shares: 2, entry: 50, stop: 46, target: null, price: 49, unrealized: -2, entryDate: '2026-12-10' }), 'HI52', 'Holds up to 126 sessions.')
    expect(s.tone).toBe('down')
    expect(s.lines.some((l) => l === 'No fixed target: holds up to 126 sessions.')).toBe(true)
    expect(s.plan?.targetR).toBeNull()
    expect(s.plan?.nowR).toBeCloseTo(-0.25)
  })

  it('pending order: when it fills and the gap limit', () => {
    const s = tradeStory(rowOf('pending', { _id: 'c', symbol: 'NVDA', strategyId: 'double7_pullback', signalDate: '2026-12-11', refPrice: 120, maxEntry: 123, reserved: { shares: 3 } }), 'Double 7')
    expect(s.headline).toBe('Waiting for the open')
    expect(s.lines.join(' ')).toContain('$123.00 or lower')
    expect(s.lines.join(' ')).toContain('3 shares of room')
    expect(s.plan).toBeNull()
  })

  it('closed trade: days held, exit reason and R', () => {
    const s = tradeStory(rowOf('closed', { _id: 'd', symbol: 'AMD', strategyId: 'base_breakout', shares: 5, entry: 100, exit: 92, stop: 92, pnl: -40, r: -1, exitReason: 'stop', entryDate: '2026-12-01', exitDate: '2026-12-04' }), 'Breakout')
    expect(s.headline).toBe('Closed · loss')
    expect(s.lines[1]).toBe('Sold at $92.00 on Dec 4, 3 days later: stop.')
    expect(s.lines[2]).toContain('−$40.00 (−1.00R)')
    expect(s.lines[2]).toContain('the stop did its job')
    expect(s.plan?.nowR).toBe(-1)
  })

  it('not taken: the reason, no plan', () => {
    const s = tradeStory(rowOf('veto', { _id: 'e', symbol: 'TSLA', strategyId: 'pead', signalDate: '2026-12-08', refPrice: 300, statusReason: 'news veto: lawsuit' }), 'PEAD')
    expect(s.headline).toBe('Not taken · vetoed')
    expect(s.lines[1]).toBe('Why: news veto: lawsuit.')
    expect(s.plan).toBeNull()
  })

  it('toExample keeps the levels for the chart', () => {
    const e = toExample(rowOf('closed', { _id: 'f', symbol: 'X', strategyId: 's', entry: 10, stop: 9, target: 12, exit: 12, r: 2, entryDate: '2026-12-01', exitDate: '2026-12-05' }))
    expect(e).toMatchObject({ symbol: 'X', status: 'closed', entry: 10, stop: 9, target: 12, exit: 12, r: 2, entryDate: '2026-12-01', exitDate: '2026-12-05' })
    expect(toExample(rowOf('skip', { _id: 'g', symbol: 'Y', strategyId: 's', refPrice: 5, signalDate: '2026-12-02' }))).toMatchObject({ status: 'cancelled', entry: 5, entryDate: '2026-12-02' })
  })
})

describe('page guides', () => {
  it('every page has a short guide with steps', () => {
    for (const [id, g] of Object.entries(PAGE_GUIDES)) {
      expect(g.id).toBe(id)
      expect(g.title.length).toBeGreaterThan(5)
      expect(g.summary.length).toBeLessThan(200)
      expect(g.steps.length).toBeGreaterThanOrEqual(3)
      for (const s of g.steps) expect(s.text.length).toBeLessThan(220)
    }
  })
})

import { stockStory } from './stockStory'
describe('stockStory', () => {
  const a = {
    symbol: 'AAPL', last: { c: 110 }, change1d: 0.012, indicators: { sma50: 105, sma200: 100, relVol: 1.8 },
    allTimeHigh: { price: 120, date: '2026-11-01', drawdown: 110 / 120 - 1 },
    shelf: { zones: { lookback: { position: 'above', ref: { bottom: 95, top: 104 } } } },
    news: { veto: false },
    strategies: [
      { id: 'pullback_rsi2', name: 'Pullback RSI2', short: 'RSI2', checklist: [{ pass: true }, { pass: false }], signal: null },
      { id: 'double7_pullback', name: 'Double 7', short: 'Double 7', checklist: [{ pass: true }, { pass: true }, { pass: false }], signal: null },
    ],
  }
  it('restates the payload in plain sentences and ranks strategies by closeness', () => {
    const s = stockStory(a)
    const t = s.lines.map((l) => l.text)
    expect(t[0]).toBe('AAPL closed at $110.00, up 1.2% on the day.')
    expect(t[1]).toBe('Uptrend: above both its 50-day and 200-day averages.')
    expect(t[2]).toBe('8.3% below its high of $120.00.')
    expect(t[3]).toContain('above its heavy-volume shelf')
    expect(t[4]).toBe('Heavy volume today: 1.8× its normal day.')
    expect(t[5]).toBe('No signal today. Closest: Double 7, with 2 of 3 rules passing.')
    expect(s.strategies.map((x) => x.id)).toEqual(['double7_pullback', 'pullback_rsi2'])
  })
  it('a signal ranks first and is said plainly; a news veto is flagged', () => {
    const s = stockStory({ ...a, news: { veto: true, vetoReason: 'lawsuit.' }, strategies: [...a.strategies, { id: 'pead', name: 'PEAD', short: 'PEAD', checklist: [{ pass: true }], signal: { refPrice: 1 } }] })
    expect(s.strategies[0].id).toBe('pead')
    expect(s.lines.some((l) => l.text.startsWith('Signal today from PEAD'))).toBe(true)
    expect(s.lines.some((l) => l.text === 'Bad news flagged: new buys are vetoed for now (lawsuit).' && l.tone === 'down')).toBe(true)
  })
})

describe('a trade with no stop (alab_channel)', () => {
  it('says there is no stop, explains the sells, and draws no R plan', () => {
    const t = rowOf('open', { _id: 'h', symbol: 'ALAB', strategyId: 'alab_channel', shares: 3, entry: 200, target: 229, price: 210, unrealized: 30, openR: null, entryDate: '2026-12-17', partials: [{ shares: 1, price: 218 }], state: { ladder: true } })
    const s = tradeStory(t, 'ALAB channel', 'Sells in steps at 218, 229, 240 and 250.')
    expect(s.plan).toBeNull()
    expect(s.lines).toContain('Part was already sold at its sell levels; the rest is held.')
    expect(s.lines).toContain('No stop loss. Sells in steps at 218, 229, 240 and 250.')
    expect(s.lines.join(' ')).not.toContain('1R')
  })
})
