import { describe, expect, it } from 'vitest'
import { skepFor, skepMap } from './skep'

const sk = (verdict: string, mult: number, enforced = false, reasons = ['r1', 'r2']) => ({ stage: 'queue', verdict, mult, reasons, mode: enforced ? 'enforce' : 'shadow', enforced })
const pending = [
  { symbol: 'NVDA', strategyId: 'range_reversion', side: 'buy', status: 'pending', skeptic: sk('VETO', 0) },
  { symbol: 'NXPI', strategyId: 'double7_pullback', side: 'buy', status: 'pending', skeptic: sk('REDUCE', 0.75) },
  { symbol: 'HD', strategyId: 'double7_pullback', side: 'buy', status: 'pending', skeptic: sk('PASS', 1) },
  { symbol: 'LIN', strategyId: 'double7_pullback', side: 'buy', status: 'pending' },
  { symbol: 'OLD', strategyId: 'double7_pullback', side: 'buy', status: 'filled', skeptic: sk('VETO', 0) },
]
const name = (id: string) => ({ range_reversion: 'Range', double7_pullback: 'Double 7' } as Record<string, string>)[id] ?? id

describe('skepMap (Live skeptic badge, display only)', () => {
  it('is empty without data', () => {
    expect(skepMap(null).size).toBe(0)
    expect(skepMap([]).size).toBe(0)
  })
  it('badges only pending buys with VETO or REDUCE', () => {
    const m = skepMap(pending, name)
    expect([...m.keys()].sort()).toEqual(['double7_pullback|NXPI', 'range_reversion|NVDA'])
    expect(m.get('range_reversion|NVDA')!.label).toBe('Veto')
    expect(m.get('double7_pullback|NXPI')!.label).toBe('Trim ×0.75')
    expect(m.get('double7_pullback|NXPI')!.short).toBe('T')
  })
  it('says shadow verdicts are recorded only, with the first reason', () => {
    const t = skepMap(pending, name).get('range_reversion|NVDA')!
    expect(t.enforced).toBe(false)
    expect(t.title).toBe('Skeptic VETO on NVDA (Range): r1\nShadow mode: recorded only, the order runs as placed. Display only, no rule change.')
  })
  it('says what an enforced verdict does', () => {
    const m = skepMap([{ symbol: 'A', strategyId: 's', skeptic: sk('REDUCE', 0.5, true) }])
    expect(m.get('s|A')!.title).toContain('Skeptic is on: this buy is cut to 50%.')
  })
  it('skepFor picks the strictest badge across a card\'s keys', () => {
    const m = skepMap(pending, name)
    expect(skepFor(m, ['double7_pullback|NXPI', 'range_reversion|NXPI'])!.verdict).toBe('REDUCE')
    expect(skepFor(m, ['double7_pullback|NXPI', 'range_reversion|NVDA'])!.verdict).toBe('VETO')
    expect(skepFor(m, ['double7_pullback|HD'])).toBeNull()
    expect(skepFor(m, undefined)).toBeNull()
  })
})
