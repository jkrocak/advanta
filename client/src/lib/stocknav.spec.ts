import { describe, it, expect } from 'vitest'
import { makeNav, readNav, navPosition, backHref, isTypingTarget, arrowTarget, strategyAnchor } from './stocknav'

describe('stock nav payload', () => {
  it('keeps the screener query (first value of arrays, drops empties) and the symbols', () => {
    const n = makeNav({ view: 'all', sort: 'rsi2', dir: 'asc', page: '2', q: '', sec: ['Tech', 'x'], x: undefined }, ['AAPL', 'MSFT', ''])
    expect(n.qs).toBe('view=all&sort=rsi2&dir=asc&page=2&sec=Tech')
    expect(n.symbols).toEqual(['AAPL', 'MSFT'])
  })
  it('reads only a well-formed state', () => {
    expect(readNav(null)).toBeNull()
    expect(readNav({})).toBeNull()
    expect(readNav({ lqNav: { qs: 1, symbols: ['A'] } })).toBeNull()
    expect(readNav({ lqNav: { qs: '', symbols: [] } })).toBeNull()
    expect(readNav({ lqNav: { qs: 'a=1', symbols: ['A', 3, 'B'] } })).toEqual({ qs: 'a=1', symbols: ['A', 'B'] })
  })
})

describe('position in the list', () => {
  const nav = { qs: 'view=all', symbols: ['AAPL', 'AON', 'MSFT'] }
  it('gives N of M and neighbours', () => {
    expect(navPosition(nav, 'AON')).toEqual({ index: 2, total: 3, prev: 'AAPL', next: 'MSFT' })
    expect(navPosition(nav, 'aapl')).toEqual({ index: 1, total: 3, prev: null, next: 'AON' })
    expect(navPosition(nav, 'MSFT')!.next).toBeNull()
  })
  it('is null without a list or when the stock is not in it', () => {
    expect(navPosition(null, 'AAPL')).toBeNull()
    expect(navPosition(nav, 'NVDA')).toBeNull()
  })
  it('back link carries the query or falls back to /stocks', () => {
    expect(backHref(nav)).toBe('/stocks?view=all')
    expect(backHref({ qs: '', symbols: ['A'] })).toBe('/stocks')
    expect(backHref(null)).toBe('/stocks')
  })
})

describe('keyboard', () => {
  const pos = { index: 2, total: 3, prev: 'AAPL', next: 'MSFT' }
  const div = { tagName: 'DIV', isContentEditable: false } as any
  it('ignores typing targets', () => {
    expect(isTypingTarget({ tagName: 'INPUT' } as any)).toBe(true)
    expect(isTypingTarget({ tagName: 'TEXTAREA' } as any)).toBe(true)
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as any)).toBe(true)
    expect(isTypingTarget(div)).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
  it('maps arrows to prev / next, not with modifiers or in inputs', () => {
    expect(arrowTarget({ key: 'ArrowLeft', target: div }, pos)).toBe('AAPL')
    expect(arrowTarget({ key: 'ArrowRight', target: div }, pos)).toBe('MSFT')
    expect(arrowTarget({ key: 'ArrowRight', altKey: true, target: div }, pos)).toBeNull()
    expect(arrowTarget({ key: 'ArrowRight', target: { tagName: 'INPUT' } as any }, pos)).toBeNull()
    expect(arrowTarget({ key: 'ArrowUp', target: div }, pos)).toBeNull()
    expect(arrowTarget({ key: 'ArrowLeft', target: div }, null)).toBeNull()
    expect(arrowTarget({ key: 'ArrowLeft', target: div }, { ...pos, prev: null })).toBeNull()
  })
  it('strategy anchor id', () => { expect(strategyAnchor('range_reversion')).toBe('s-range_reversion') })
})
