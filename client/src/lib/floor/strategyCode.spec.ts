import { describe, expect, it } from 'vitest'
import { STRATEGY_CODES, strategyCode, strategyFamily } from './strategyCode'

describe('strategyCode', () => {
  it('maps every known family to a unique 4-char ID', () => {
    const v = Object.values(STRATEGY_CODES)
    expect(new Set(v).size).toBe(v.length)
    for (const c of v) expect(c).toMatch(/^[A-Z0-9]{4}$/)
  })
  it('ignores the version: one ID per family', () => {
    expect(strategyCode('wolfe_wave@1.0.0')).toBe('WLFW')
    expect(strategyCode('wolfe_wave@1.1')).toBe('WLFW')
    expect(strategyCode('wolfe_wave')).toBe('WLFW')
    expect(strategyCode('cipher_confluence')).toBe('CIPH')
    expect(strategyCode('cipher_confluence_v1_1')).toBe('CIPH')
    expect(strategyFamily('Pullback_RSI2-v2.0')).toBe('pullback_rsi2')
  })
  it('the known ids', () => {
    expect(['base_breakout', 'pullback_rsi2', 'pead', 'range_reversion', 'double7_pullback', 'high52_momentum'].map(strategyCode)).toEqual(['BRKO', 'PRSI', 'PEAD', 'RNGR', 'DBL7', 'HI52'])
  })
  it('an unknown family gets a stable 4-char code, never a mapped one', () => {
    const a = strategyCode('mean_reversion_x'), b = strategyCode('mean_reversion_x@2')
    expect(a).toBe(b)
    expect(a).toMatch(/^[A-Z0-9]{4}$/)
    expect(Object.values(STRATEGY_CODES)).not.toContain(a)
  })
})

describe('bench candidate IDs', () => {
  it('are mapped, 4 characters and unique', () => {
    expect(strategyCode('ibs_reversion@1.0.0')).toBe('IBSR')
    expect(strategyCode('turtle_breakout')).toBe('TRTL')
    expect(strategyCode('rs_line_high')).toBe('RSHI')
    const codes = Object.values(STRATEGY_CODES)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes.every((c) => c.length === 4)).toBe(true)
  })
})
