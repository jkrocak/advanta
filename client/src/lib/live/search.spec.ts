import { describe, expect, it } from 'vitest'
import { isTypingTarget, searchStocks, startsSearch } from './search'

const L = [
  { symbol: 'AMD', name: 'Advanced Micro Devices' },
  { symbol: 'AMZN', name: 'Amazon.com' },
  { symbol: 'AAPL', name: 'Apple' },
  { symbol: 'A', name: 'Agilent Technologies' },
  { symbol: 'BAC', name: 'Bank of America' },
  { symbol: 'BRK.B', name: 'Berkshire Hathaway' },
  { symbol: 'MA', name: 'Mastercard' },
  { symbol: 'AMAT', name: 'Applied Materials' },
]
const syms = (q: string, n?: number) => searchStocks(L, q, n).map((s) => s.symbol)

describe('searchStocks (LQ-12)', () => {
  it('is empty for an empty query or no match', () => {
    expect(syms('')).toEqual([])
    expect(syms('   ')).toEqual([])
    expect(syms('zzzz')).toEqual([])
  })
  it('puts the exact ticker first', () => {
    expect(syms('a')[0]).toBe('A')
    expect(syms('ma')[0]).toBe('MA')
    expect(syms('AMD')[0]).toBe('AMD')
  })
  it('then tickers that start with it, shorter first', () => {
    expect(syms('am').slice(0, 3)).toEqual(['AMD', 'AMAT', 'AMZN'])
  })
  it('matches by company name, start of the name before a word inside it', () => {
    expect(syms('apple')).toEqual(['AAPL'])
    expect(syms('america')).toEqual(['BAC'])
    expect(syms('micro')).toEqual(['AMD'])
    expect(syms('bank of')).toEqual(['BAC'])
  })
  it('ignores dots and case in tickers', () => {
    expect(syms('brkb')).toEqual(['BRK.B'])
    expect(syms('brk.b')).toEqual(['BRK.B'])
  })
  it('keeps the list short', () => {
    expect(syms('a', 3)).toHaveLength(3)
  })
})

describe('startsSearch (LQ-12)', () => {
  const div = { tagName: 'DIV', isContentEditable: false } as any
  it('starts on a plain letter or digit', () => {
    expect(startsSearch({ key: 'a', target: div })).toBe(true)
    expect(startsSearch({ key: 'N', target: div })).toBe(true)
    expect(startsSearch({ key: '3', target: null })).toBe(true)
  })
  it('not on other keys or shortcuts', () => {
    for (const key of ['Escape', 'Enter', 'ArrowDown', ' ', 'Tab', '/', 'Shift']) expect(startsSearch({ key, target: div })).toBe(false)
    expect(startsSearch({ key: 'c', ctrlKey: true, target: div })).toBe(false)
    expect(startsSearch({ key: 'r', metaKey: true, target: div })).toBe(false)
    expect(startsSearch({ key: 'a', altKey: true, target: div })).toBe(false)
    expect(startsSearch({ key: 'a', repeat: true, target: div })).toBe(false)
  })
  it('not while typing in another field', () => {
    expect(startsSearch({ key: 'a', target: { tagName: 'INPUT', type: 'text' } as any })).toBe(false)
    expect(startsSearch({ key: 'a', target: { tagName: 'INPUT', type: 'password' } as any })).toBe(false)
    expect(startsSearch({ key: 'a', target: { tagName: 'TEXTAREA' } as any })).toBe(false)
    expect(startsSearch({ key: 'a', target: { tagName: 'DIV', isContentEditable: true } as any })).toBe(false)
  })
  it('a slider or checkbox is not a typing field', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'range' } as any)).toBe(false)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' } as any)).toBe(false)
    expect(isTypingTarget({ tagName: 'BUTTON' } as any)).toBe(false)
  })
})
