import { describe, expect, it } from 'vitest'
import { openQueueOf, QUEUE_TICKETS } from './queue'

const t = (symbol: string, strategyId: string, short: string, pending = true) => ({ symbol, strategyId, short, pending })

describe('openQueueOf (Live "at the open" chip, display only)', () => {
  it('is empty with no pending orders', () => {
    expect(openQueueOf(null).has).toBe(false)
    expect(openQueueOf([t('AAPL', 'double7_pullback', 'Double 7', false)]).has).toBe(false)
  })
  it('counts pending orders and groups them by desk, largest first', () => {
    const q = openQueueOf([t('WMT', 'double7_pullback', 'Double 7'), t('TXN', 'double7_pullback', 'Double 7'), t('BLK', 'pullback_rsi2', 'RSI2'), t('MSFT', 'x', 'X', false)])
    expect(q.has).toBe(true)
    expect(q.n).toBe(3)
    expect(q.text).toBe('3 at the open')
    expect(q.desks.map((d) => d.id)).toEqual(['double7_pullback', 'pullback_rsi2'])
    expect(q.desks[0].symbols).toEqual(['TXN', 'WMT'])
    expect(q.title).toContain('Double 7: TXN, WMT')
    expect(q.title).toContain('RSI2: BLK')
    expect(q.tickets).toEqual(['double7_pullback', 'double7_pullback', 'pullback_rsi2'])
  })
  it('caps the drawn tickets and keys on the queue shape', () => {
    const many = Array.from({ length: 9 }, (_, i) => t(`S${i}`, 'd7', 'Double 7'))
    const q = openQueueOf(many)
    expect(q.n).toBe(9)
    expect(q.tickets.length).toBe(QUEUE_TICKETS)
    expect(q.key).toBe('9-d79')
  })
})
