import { describe, expect, it } from 'vitest'
import { breakdownRibbon, type Breakdown, type BdTheme } from './newsBreakdown'
import { newsRibbon } from './newsRibbon'

const at = '2026-12-30T15:30:00Z', now = Date.parse('2026-12-30T16:30:00Z')
const th = (id: string, extra: Partial<BdTheme> = {}): BdTheme => ({
  id, title: `Theme ${id}`, what: 'x', whatFromHeadline: false, chain: [], stories: ['S1'], top: 'medium', ours: [],
  effects: [{ name: 'Exxon', symbol: 'XOM', kind: 'company', direction: 'up', confidence: 'medium', why: '', stories: ['S1'] }],
  sources: [{ id: 'S1', headline: 'Oil jumps', source: 'Reuters', url: null, publishedAt: at, also: [] }], ...extra,
})
const bd = (themes: BdTheme[], when = at): Breakdown => ({ id: 'b1', slot: 'am', date: '2026-12-30', at: when, model: 'm', version: 'v', summary: '', stories: 9, themes })

describe('AI read on the ribbon (LQ-16)', () => {
  it('one line per theme, our stock flagged and in its direction', () => {
    const r = breakdownRibbon(bd([th('T1', { ours: [{ symbol: 'NVDA', flag: 'held', direction: 'down' }] }), th('T2')]), now)
    expect(r.map((x) => [x.ai, x.sym, x.tone, x.flag])).toEqual([['T1', 'AI read', 'down', 'held'], ['T2', 'AI read', 'up', undefined]])
    expect(r[0].src).toContain('NVDA · XOM ▲ · 1 story')
  })
  it('names who is likely to move, the surest first', () => {
    const effects: BdTheme['effects'] = [
      { name: 'Airlines', symbol: null, kind: 'sector', direction: 'down', confidence: 'low', why: '', stories: ['S1'] },
      { name: 'Missile makers', symbol: null, kind: 'sector', direction: 'up', confidence: 'high', why: '', stories: ['S1'] },
      { name: 'Lockheed Martin', symbol: 'LMT', kind: 'company', direction: 'up', confidence: 'medium', why: '', stories: ['S1'] },
    ]
    const r = breakdownRibbon(bd([th('T1', { title: 'Military action abroad could lift orders for missile makers', effects })]), now)
    expect(r[0].text).toBe('Military action abroad could lift orders for missile makers')
    expect(r[0].src).toMatch(/^Missile makers ▲, LMT ▲ · 1 story/)
    const mine = breakdownRibbon(bd([th('T1', { effects, ours: [{ symbol: 'LMT', flag: 'held', direction: 'up' }] })]), now)
    expect(mine[0].src).toMatch(/^Missile makers ▲, LMT ▲ · 1 story/) // not "LMT · … LMT ▲"
  })
  it('an old read stays off the ribbon', () => {
    expect(breakdownRibbon(bd([th('T1')], '2026-12-29T10:00:00Z'), now)).toEqual([])
    expect(breakdownRibbon(null, now)).toEqual([])
  })
  it('lines about our stocks lead the ribbon', () => {
    const ai = breakdownRibbon(bd([th('T1', { ours: [{ symbol: 'NVDA', flag: 'held', direction: null }] }), th('T2')]), now)
    const out = newsRibbon({ news: [], market: [], wide: [], events: [], held: ['NVDA'], watched: [], now, ai } as any)
    expect(out[0].ai).toBe('T1')
    expect(out.some((x) => x.ai === 'T2')).toBe(true)
  })
})
