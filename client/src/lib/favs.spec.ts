import { describe, expect, it } from 'vitest'
import { readFavs, toggleFavIn } from './favs'
import { FAV_KEY } from './screener'

function mem(init?: string) {
  const m = new Map<string, string>()
  if (init !== undefined) m.set(FAV_KEY, init)
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('favs', () => {
  it('reads the screener key and survives junk', () => {
    expect([...readFavs(mem('["AAPL","MSFT"]'))]).toEqual(['AAPL', 'MSFT'])
    expect(readFavs(mem('not json')).size).toBe(0)
    expect(readFavs(mem('{"a":1}')).size).toBe(0)
    expect(readFavs(null).size).toBe(0)
  })
  it('toggles on and off and keeps other symbols', () => {
    const s = mem('["MSFT"]')
    expect(toggleFavIn(s, 'AAPL')).toBe(true)
    expect(JSON.parse(s.m.get(FAV_KEY)!)).toEqual(['MSFT', 'AAPL'])
    expect(toggleFavIn(s, 'AAPL')).toBe(false)
    expect(JSON.parse(s.m.get(FAV_KEY)!)).toEqual(['MSFT'])
  })
  it('does not throw when storage refuses writes', () => {
    const s = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(toggleFavIn(s, 'AAPL')).toBe(true)
  })
})
