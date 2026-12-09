import { describe, expect, it } from 'vitest'
import { countByReason, daysBetween, exitLabel, gauge, isNewSleeve, notTakenRows, pnlHalf, reasonKey, sleeveChips } from './trades'

describe('reasonKey', () => {
  it('maps the app\'s real reason strings', () => {
    expect(reasonKey('sleeve full (20% of equity per strategy)')).toBe('sleeve')
    expect(reasonKey('open risk cap')).toBe('risk')
    expect(reasonKey('position cap (5% per trade) allows less than 1 share')).toBe('pos')
    expect(reasonKey('news veto: legal; offering')).toBe('news')
    expect(reasonKey('skeptic veto: x')).toBe('skeptic')
    expect(reasonKey('opened 293.23, above the buy zone 292.45')).toBe('zone')
    expect(reasonKey('stale: next bar too far after the signal')).toBe('zone')
    expect(reasonKey('low confidence: 1.2 years of history')).toBe('history')
    expect(reasonKey('portfolio paused (drawdown rule)')).toBe('paused')
    expect(reasonKey(undefined)).toBe('other')
  })
  it('sums counts per category', () => {
    expect(countByReason([{ reason: 'sleeve full (x)', n: 3 }, { reason: 'sleeve full (y)', n: 2 }, { reason: 'open risk cap', n: 1 }])).toEqual({ sleeve: 5, risk: 1 })
    expect(countByReason(undefined)).toEqual({})
  })
})
describe('gauge', () => {
  it('places entry and now between stop and target', () => {
    const g = gauge(100, 110, 90, 130)
    expect(g.e).toBeCloseTo(25); expect(g.n).toBeCloseTo(50); expect(g.hasTarget && g.hasStop).toBe(true)
  })
  it('uses a 2R display scale with no target and clamps', () => {
    const g = gauge(100, 80, 92, null)
    expect(g.hasTarget).toBe(false); expect(g.e).toBeCloseTo(33.33, 1); expect(g.n).toBe(1)
  })
  it('survives a missing stop', () => { expect(gauge(100, 101, undefined, undefined).hasStop).toBe(false) })
})
describe('closed + misc', () => {
  it('scales the pnl bar to the biggest result', () => {
    const rows = [{ pnl: -40 }, { pnl: -10 }]
    expect(pnlHalf(-40, rows, 5)).toBe(50); expect(pnlHalf(-10, rows, 5)).toBe(12.5); expect(pnlHalf(0, [], 0)).toBe(0)
  })
  it('labels exits and dates', () => { expect(exitLabel('stop')).toBe('Stop'); expect(exitLabel(null)).toBe('Closed'); expect(daysBetween('2026-12-04', '2026-12-08 10:30')).toBe(4); expect(daysBetween(null, 'x')).toBeNull() })
  it('merges not-taken orders newest first', () => {
    const pf = { skipped: [{ symbol: 'A', strategyId: 's', statusReason: 'open risk cap', updatedAt: '2026-12-08T10:00:00Z' }], vetoed: [{ symbol: 'B', strategyId: 's', statusReason: 'news veto: x', updatedAt: '2026-12-09T10:00:00Z' }], cancelled: [] }
    const r = notTakenRows(pf)
    expect(r.map((x) => [x.symbol, x.kind, x.key])).toEqual([['B', 'veto', 'news'], ['A', 'skip', 'risk']])
    expect(notTakenRows(null)).toEqual([])
  })
  it('chips include zero-open and retired sleeves', () => {
    const pf = { sleeves: [{ id: 'a', short: 'A' }, { id: 'wolfe_wave', short: 'Wolfe Wave' }] }
    const open = [{ strategyId: 'a' }, { strategyId: 'a' }, { strategyId: 'old', sleeveName: 'Old' }]
    expect(sleeveChips(pf, open)).toEqual([{ id: 'a', short: 'A', n: 2, retired: false }, { id: 'old', short: 'Old', n: 1, retired: true }, { id: 'wolfe_wave', short: 'Wolfe Wave', n: 0, retired: false }])
    expect(isNewSleeve('wolfe_wave', '2026-12-10')).toBe(true); expect(isNewSleeve('wolfe_wave', '2027-01-01')).toBe(false)
  })
})

import { weightLine } from './trades'
describe('weightLine', () => {
  it('neutral, off, and moved', () => {
    expect(weightLine(null)).toBeNull()
    const base = { on: true, trades: 5, config: { strategy: { minTrades: 20 } }, strategies: [{ family: 'pead', n: 3, meanR: 0.2, winRate: 0.66, weight: 1, effective: 1 }], sectors: [] }
    expect(weightLine(base)!.text).toBe('Strategy weights: all x1.00 · 5 closed trades so far; a strategy needs 20+ to move · entry selection neutral')
    expect(weightLine(base)!.title).toMatch(/pead: 3 closed, avg 0.20R, win 66% → x1.00/)
    expect(weightLine({ ...base, on: false })!.text).toMatch(/off/)
    const moved = { ...base, strategies: [{ family: 'pead', n: 60, meanR: 0.3, winRate: 0.6, weight: 1.3, effective: 1.3 }], sectors: [{ family: 'pead', sector: 'Energy', tilt: 0.9 }] }
    expect(weightLine(moved, (x) => x.toUpperCase())!.text).toBe('Strategy weights: PEAD x1.30 · 1 sector tilt · others x1.00 · entry selection neutral')
    const sel = { ...base, selection: { on: true, cells: [{ family: 'pead', level: 'sector', key: 'Energy', shift: 0.2, n: 12, meanR: -0.4 }, { family: 'pead', level: 'stock', key: 'NVDA', shift: -0.1, n: 30, meanR: 0.9 }] } }
    expect(weightLine(sel)!.text).toMatch(/entry selection: 1 stricter · 1 easier$/)
    expect(weightLine(sel)!.title).toMatch(/pead · Energy: \+0.20 \(12 closed, avg -0.40R\)/)
    expect(weightLine({ ...base, selection: { on: false, cells: [] } })!.text).toMatch(/entry selection off$/)
  })
})

import { benchLine } from './trades'
describe('benchLine', () => {
  it('is null without a bench, and one muted line with stats otherwise', () => {
    expect(benchLine(null)).toBeNull()
    expect(benchLine({ bench: [] })).toBeNull()
    const ov = { config: { promote: { minTrades: 30 } }, bench: [
      { family: 'ibs_reversion', name: 'IBS reversion', closed: 0, open: 0, pending: 2, avgR: 0, shrunkR: 0, winRate: 0, since: '2026-12-09' },
      { family: 'turtle_breakout', name: 'Turtle', closed: 12, open: 1, pending: 0, avgR: 0.25, shrunkR: 0.11, winRate: 0.58, since: '2026-12-09' },
    ] }
    const l = benchLine(ov, (f) => f.slice(0, 4).toUpperCase())!
    expect(l.text).toBe('Bench (paper, off the floor): IBS_ 0 closed · TURT 12 closed · avg +0.25R · win 58% · 1 open · a desk needs 30+ trades')
    expect(l.title).toMatch(/IBS reversion \(IBS_\): 0 closed, 0 open, 2 waiting to fill/)
    expect(l.title).toMatch(/hidden from the floor/)
  })
})
