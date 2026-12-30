import { describe, expect, it } from 'vitest'
import { ago, newsGaps, newsRibbon } from './newsRibbon'

const now = Date.parse('2026-12-29T20:00:00Z')
const h = (n: number) => new Date(now - n * 3600e3).toISOString()

describe('news ribbon (LQ-15)', () => {
  const items = newsRibbon({
    held: ['NVDA'], watched: ['AAPL'], now,
    news: [
      { symbol: 'NVDA', headline: 'Nvidia stock falls 10% after earnings', source: 'Yahoo', publishedAt: h(1), label: 'bearish' },
      { symbol: 'NVDA', headline: 'Regulators open probe into Nvidia chip sales to China', source: 'Reuters', publishedAt: h(3), label: 'bearish' },
      { symbol: 'NVDA', headline: 'Nvidia unveils new data center chip', source: 'CNBC', publishedAt: h(2), label: 'bullish' },
      { symbol: 'AAPL', headline: 'Apple weighs $5 billion investment in Indonesia', source: 'Bloomberg', publishedAt: h(4), label: 'neutral' },
      { symbol: 'TSLA', headline: 'Tesla recalls Cybertruck', source: 'AP', publishedAt: h(1), label: 'bearish' },
    ],
    market: [{ symbol: 'MARKET', headline: 'Stock market today: Dow rises 300 points', source: 'MarketWatch', publishedAt: h(1) }, { symbol: 'MARKET', headline: 'Should I dip into my 401(k) to pay my credit-card debt?', source: 'MarketWatch', publishedAt: h(1) }],
    wide: [
      { id: 'a', headline: 'Senate passes chip export bill', source: 'Politico', publishedAt: h(2), kind: 'policy', also: ['Reuters', 'Axios'] },
      { id: 'b', headline: 'Senate passes the chip export bill', source: 'WSJ', publishedAt: h(2.5), kind: 'policy' },
      { id: 'c', headline: 'Inflation rose 2.7% in November', source: 'BLS', publishedAt: h(5), kind: 'economy' },
      { id: 'd', headline: 'SK Hynix to invest $10 billion in AI', source: 'CNBC', publishedAt: h(6), kind: 'company' },
    ],
  })
  it('shows news stories only, our stocks first and marked, bad news flagged', () => {
    expect(items.map((i) => i.text)).not.toContain('Nvidia stock falls 10% after earnings')
    expect(items.some((i) => /Dow rises|401\(k\)/.test(i.text) || i.sym === 'TSLA')).toBe(false)
    expect(items.slice(0, 3).map((i) => [i.sym, i.flag, !!i.neg])).toEqual([['NVDA', 'held', true], ['NVDA', 'held', false], ['AAPL', 'watch', false]])
    expect(items[0].tone).toBe('down')
  })
  it('gives each story its source and age, the same story once', () => {
    const bill = items.filter((i) => /chip export bill/.test(i.text))
    expect(bill).toHaveLength(1)
    expect(bill[0].src).toBe('Politico +3 · 2h ago')
    expect(items.find((i) => /Inflation/.test(i.text))?.sym).toBe('Economy')
    expect(ago(h(0.02), now)).toBe('just now')
    expect(ago(h(0.45), now)).toBe('25m ago')
  })
  it('reports a down source, never fills it in', () => {
    expect(newsGaps([{ id: 'fed', label: 'Federal Reserve', ok: false }, { id: 'bls', label: 'BLS', ok: true }], {})?.text).toBe('Federal Reserve news unavailable')
    expect(newsGaps(null, { market: true })?.text).toBe('Market news unavailable')
    expect(newsGaps([{ id: 'x', label: 'X', ok: null }], {})).toBeNull()
  })
})
