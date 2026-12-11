import { describe, expect, it } from 'vitest'
import { clip, stamp, tickerFeed } from './ticker'

const now = Date.parse('2026-12-09T15:30:00')
const iso = (ms: number) => new Date(ms).toISOString()
const base = { indices: [{ label: 'S&P 500', change: 0.0015 }, { label: 'Nasdaq-100', change: 0.0107 }, { label: 'Dow', change: 0.0067 }], sectors: [{ short: 'Tech', day: 0.02 }, { short: 'Staples', day: -0.01 }], bySymbol: { NVDA: { day: 0.041 }, AMD: { day: 0.002 }, COIN: { day: -0.033 } }, closed: false, now }
const all = (t: ReturnType<typeof tickerFeed>) => [...t.up, ...t.down]

describe('v9 ticker feed (t2914u)', () => {
  const news = [
    { symbol: 'NVDA', headline: 'Nvidia suppliers raise output forecasts', source: 'Reuters', publishedAt: iso(now - 40 * 6e4), label: 'bullish' },
    { symbol: 'NVDA', headline: 'Nvidia suppliers raise output forecasts!', source: 'Yahoo', publishedAt: iso(now - 50 * 6e4), label: 'bullish' }, // same headline: once
    { symbol: 'AMD', headline: 'AMD launches accelerator line', source: 'Yahoo Finance', publishedAt: iso(now - 2 * 36e5), label: 'bullish' },
    { symbol: 'COIN', headline: 'Coinbase slides as volumes cool', source: 'Google News', publishedAt: iso(now - 3 * 36e5), label: 'bearish' },
    { symbol: 'ZZZ', headline: 'Not on screen at all', source: 'X', publishedAt: iso(now - 36e5), label: 'neutral' },
  ]
  const market = [{ symbol: 'MARKET', headline: 'Stocks edge higher as investors weigh Fed path', source: 'Reuters', publishedAt: iso(now - 20 * 6e4), label: 'bullish' }]
  const events = [{ id: 'e1', sym: 'AMD', text: 'bought · Breakout', tone: 'up' as const, at: now - 5 * 6e4 }, { id: 'e2', sym: 'COIN', text: 'stop hit at 91.20 · Pullback', tone: 'down' as const, at: now - 9 * 6e4 }]
  const t = tickerFeed({ ...base, news, market, events, held: ['COIN', 'NVDA'], watched: ['AMD'] })

  it('leads with headlines for held and watched symbols, with source and time', () => {
    const items = all(t)
    const nv = items.find((i) => i.sym === 'NVDA' && i.text.startsWith('Nvidia'))
    expect(nv?.src).toMatch(/^Reuters · /)
    expect(items.some((i) => i.sym === 'ZZZ')).toBe(false) // not held or watched
    expect(items.some((i) => i.sym === 'MARKET' && i.src?.startsWith('Reuters'))).toBe(true)
  })
  it('keeps key events and notable moves, and index levels a small minority', () => {
    const items = all(t)
    expect(items.some((i) => i.text.startsWith('stop hit'))).toBe(true)
    expect(items.some((i) => i.sym === 'NVDA' && /^\+4\.10% today/.test(i.text))).toBe(true)
    const idx = items.filter((i) => ['S&P 500', 'NASDAQ-100', 'DOW'].includes(i.sym ?? '') || /^(S&P|NASDAQ|DOW)/i.test(i.text))
    expect(idx.length).toBeLessThanOrEqual(2)
    expect(idx.length / items.length).toBeLessThan(0.25)
  })
  it('never repeats an item in one loop', () => {
    const items = all(t)
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length)
    expect(items.filter((i) => i.text.toLowerCase().startsWith('nvidia suppliers')).length).toBe(1)
  })
  it('falls back to the generic list on a quiet day, and is stable (same input, same key text)', () => {
    const q = tickerFeed({ ...base, news: [], market: [], events: [], held: [], watched: [] })
    expect(all(q).length).toBeGreaterThan(0)
    expect(JSON.stringify(tickerFeed({ ...base, news, market, events, held: ['COIN', 'NVDA'], watched: ['AMD'] }))).toBe(JSON.stringify(t))
  })
  it('clips long headlines at a word and stamps times without "ago"', () => {
    expect(clip('word '.repeat(40)).length).toBeLessThanOrEqual(78)
    expect(clip('word '.repeat(40)).endsWith('…')).toBe(true)
    expect(stamp(now - 36e5, now)).toMatch(/\d:\d\d/)
    expect(stamp(now - 3 * 864e5, now)).toMatch(/^[A-Z][a-z]{2} \d+, /)
  })
})

describe('tickerFeed faces (Dec 11)', () => {
  it('puts green and neutral items outside and red items inside', () => {
    const now = Date.parse('2026-12-11T15:00:00Z')
    const t = tickerFeed({ indices: [{ label: 'S&P 500', change: -0.01 }], sectors: [{ short: 'Tech', day: -0.02 }, { short: 'Energy', day: 0.01 }], bySymbol: { A: { day: 0.01 }, B: { day: -0.03 } }, news: [{ symbol: 'A', headline: 'A beats estimates', label: 'bullish', publishedAt: '2026-12-11T14:00:00Z' }, { symbol: 'B', headline: 'B cuts guidance', label: 'bearish', publishedAt: '2026-12-11T14:10:00Z' }, { symbol: 'A', headline: 'A holds meeting', publishedAt: '2026-12-11T13:00:00Z' }], market: [], events: [], held: ['A', 'B'], watched: [], now })
    expect(t.up.length).toBeGreaterThan(0)
    expect(t.up.every((i) => i.tone !== 'down')).toBe(true)
    expect(t.down.length).toBeGreaterThan(0)
    expect(t.down.every((i) => i.tone === 'down')).toBe(true)
    expect(t.down.some((i) => i.text === 'B cuts guidance')).toBe(true)
  })
})
