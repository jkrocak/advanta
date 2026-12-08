import { describe, expect, it } from 'vitest'
import { tallyOf } from './tally'

describe('tallyOf (Live "Today" chip, display only)', () => {
  const ev = [
    { kind: 'skip', symbol: 'AAPL', sleeveName: 'RSI2', memo: 'open risk cap (4% of equity to stops)' },
    { kind: 'entry', symbol: 'DOCU', sleeveName: 'PEAD', shares: 2, price: 89.4347 },
    { kind: 'skip', symbol: 'ICE', sleeveName: 'Double 7', memo: 'sleeve full (20% of equity per strategy)' },
    { kind: 'veto', symbol: 'XYZ', memo: 'news: lawsuit' },
  ]
  it('counts each kind', () => {
    const t = tallyOf(ev)
    expect([t.bought, t.sold, t.skipped, t.vetoed, t.total]).toEqual([1, 0, 2, 1, 4])
    expect(t.key).toBe('1-0-2-1')
  })
  it('hover text: summary first, buys before skips, reasons shown', () => {
    const lines = tallyOf(ev, 'Mon Dec 7').title.split('\n')
    expect(lines[0]).toBe('Mon Dec 7 (paper): 1 bought · 0 sold · 2 skipped · 1 vetoed')
    expect(lines[1]).toBe('Bought DOCU (PEAD) 2 @ $89.43')
    expect(lines[2]).toBe('News veto XYZ · news: lawsuit')
    expect(lines).toContain('Skipped AAPL (RSI2) · open risk cap (4% of equity to stops)')
  })
  it('empty or missing events are quiet', () => {
    expect(tallyOf(undefined).total).toBe(0)
    expect(tallyOf(null).key).toBe('0-0-0-0')
  })
  it('counts a cancelled order (opened above the buy zone) with its reason', () => {
    const t = tallyOf([...ev, { kind: 'cancel', symbol: 'CDNS', sleeveName: 'Range 4h', memo: 'opened 293.23, above the buy zone 292.45' }], 'Tue Dec 8')
    expect(t.cancelled).toBe(1)
    expect(t.key).toBe('1-0-2-1-1')
    const lines = t.title.split('\n')
    expect(lines[0]).toBe('Tue Dec 8 (paper): 1 bought · 0 sold · 2 skipped · 1 vetoed · 1 cancelled')
    expect(lines[3]).toBe('Cancelled CDNS (Range 4h) · opened 293.23, above the buy zone 292.45')
  })
})
