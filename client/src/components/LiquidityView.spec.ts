import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const payload = {
  version: 'liquidity_read@1.0.0', mode: 'shadow', env: null, db: null,
  reads: { pass: 3, caution: 1, would_veto: 1, total: 5 },
  byVerdict: { pass: { n: 3, closed: 2, open: 1, winRate: 50, avgRetPct: 1.25 }, would_veto: { n: 1, closed: 1, open: 0, winRate: 0, avgRetPct: -2.1 } },
  byAlignment: { aligned_up: { n: 3, closed: 2, open: 1, winRate: 50, avgRetPct: 1.25 } },
  byStrategy: { trend_pullback: { pass: { n: 3, closed: 2, open: 1, winRate: 50, avgRetPct: 1.25 } } },
  byTimeframe: { month: { up: { n: 3, closed: 2, open: 1, winRate: 50, avgRetPct: 1.25 } }, week: {}, day: {}, '4h': { 'not read': { n: 3, closed: 2, open: 1, winRate: 50, avgRetPct: 1.25 } }, '1h': {} },
  trades: [{ symbol: 'AAPL', strategyId: 'trend_pullback', entryDate: '2026-12-29', exitDate: null, status: 'open', retPct: null, r: null, verdict: 'pass', alignment: 'aligned_up', higher: 'up', lower: 'up', dirs: { month: 'up', week: 'up', day: 'flat', '4h': null, '1h': null } }],
  recent: [],
}
const post = vi.fn(async () => ({ data: {} }))
vi.mock('../api', () => ({ lquidApi: { liquidity: vi.fn(async () => ({ data: payload })), liquidityMode: (m: string) => post(m) } }))
vi.mock('../stores/lquid', () => ({ useLquidStore: () => ({ portfolio: null, loadPortfolio: async () => {} }) }))

describe('LiquidityView (LQ-18)', () => {
  it('shows the verdicts, timeframes and trades, and flips the switch', async () => {
    setActivePinia(createPinia())
    const { default: LiquidityView } = await import('./LiquidityView.vue')
    const w = mount(LiquidityView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
    await flushPromises()
    expect(w.get('[data-testid="liq-mode"]').text()).toContain('shadow')
    expect(w.get('[data-testid="liq-verdicts"]').text()).toContain('5 readings')
    expect(w.get('[data-testid="liq-row-pass"]').text()).toContain('+1.25%')
    expect(w.get('[data-testid="liq-tf-month"]').text()).toContain('(3)')
    expect(w.get('[data-testid="liq-trades"]').text()).toContain('AAPL')
    await w.get('[data-testid="liq-mode-off"]').trigger('click')
    expect(post).toHaveBeenCalledWith('off')
  })
})
