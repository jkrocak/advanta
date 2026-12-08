import { describe, expect, it } from 'vitest'
import { leaderOf } from './leader'

const desks = [
  { strategyId: 'double7_pullback', name: 'Double 7', open: 3 },
  { strategyId: 'range_reversion', name: 'Range', open: 2 },
  { strategyId: 'pullback_rsi2', name: 'RSI2', open: 1 },
  { strategyId: 'idle', name: 'Idle', open: 0 },
]

describe('leaderOf (Live desk crown, display only)', () => {
  it('is null without data', () => {
    expect(leaderOf(null, desks)).toBeNull()
    expect(leaderOf({}, desks)).toBeNull()
    expect(leaderOf({ double7_pullback: 0.02 }, null)).toBeNull()
  })
  it('crowns the best desk on open P&L and names the runner-up', () => {
    const l = leaderOf({ double7_pullback: 0.012, range_reversion: -0.01, pullback_rsi2: 0.004 }, desks)!
    expect(l.id).toBe('double7_pullback')
    expect(l.title).toBe('Desk leader (paper): Double 7 +1.2% on 3 open trades · next: RSI2 +0.4%')
  })
  it('gives no crown when every desk is flat or down', () => {
    expect(leaderOf({ double7_pullback: -0.002, range_reversion: 0.0002 }, desks)).toBeNull()
  })
  it('ignores desks with nothing open and breaks ties by id', () => {
    expect(leaderOf({ idle: 0.5, range_reversion: 0.01 }, desks)!.id).toBe('range_reversion')
    expect(leaderOf({ range_reversion: 0.01, double7_pullback: 0.01 }, desks)!.id).toBe('double7_pullback')
    expect(leaderOf({ pullback_rsi2: 0.01 }, desks)!.title).toBe('Desk leader (paper): RSI2 +1.0% on 1 open trade')
  })
})
