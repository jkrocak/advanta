import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  breadthBar, breadthText, breakdown, diverging, etWallSec, explain, loadingText, miniGeometry, pct, pollMs, rankSide, READ_ONLY_PILL,
  SCORE_TIP, sharedMax, sparkPoints, PRESSURE_NOTE, type Row, type SideScore,
} from './flow'
import { guideOf } from './pageGuides'

const score = (side: 'bull' | 'bear', total: number, checks = 0): SideScore => ({ side, checks, checkPts: checks * 25, obPts: 0, obExists: 0, proximity: 0, distancePct: null, zoneId: null, total })
const row = (symbol: string, side: 'bull' | 'bear' | null, bull: number, bear: number, movePct = 0, extra: Partial<Row> = {}): Row => ({
  symbol, kind: 'stock', etf: 'XLK', sector: 'Technology', status: 'ok', statusText: null, date: '2026-12-21', price: 100, rthOpen: 100, prevClose: 100, prevCloseSource: 'daily bar',
  movePct, gapPct: 0, sincePrevPct: 0, lastBarAt: '11:04', vwap: 100, poc: 100, vah: 101, val: 99, buyShare: 0.5, netDelta: 0,
  checks: [], bull: score('bull', bull), bear: score('bear', bear), side, ob: { held: 0, broken: 0 }, spark: [], zone: null, mini: null, ...extra,
})

describe('formatting and header strip', () => {
  it('percent with sign and a true minus; missing is a dash', () => {
    expect([pct(0.01234), pct(-0.005), pct(0), pct(null)]).toEqual(['+1.23%', '−0.50%', '0.00%', '—'])
  })
  it('breadth always prints the exact tracked size, and no-data when there is any', () => {
    expect(breadthText({ up: 28, flat: 4, down: 18, noData: 0, of: 50 })).toBe('28 up · 4 flat · 18 down (of 50 tracked)')
    expect(breadthText({ up: 27, flat: 4, down: 18, noData: 1, of: 50 })).toBe('27 up · 4 flat · 18 down (of 50 tracked) · 1 no data')
    expect(breadthBar({ up: 25, flat: 0, down: 25, noData: 0, of: 50 })).toEqual([{ k: 'up', w: 50 }, { k: 'down', w: 50 }])
  })
  it('the read-only pill and the score tooltip say exactly what the spec says', () => {
    expect(READ_ONLY_PILL).toBe('Read-only · watch & learn (no orders, no signals)')
    expect(SCORE_TIP).toBe('Descriptive score · not a signal')
    expect(PRESSURE_NOTE).toBe('(est. from 1m bars — not bid/ask tape)')
  })
  it('polls quickly only while a pass runs or nothing is loaded', () => {
    expect(pollMs(null)).toBe(60000) // a failed request: back off to once a minute
    expect(pollMs({ enabled: true, readOnly: true, refreshing: false, board: null })).toBe(8000)
    expect(pollMs({ enabled: true, readOnly: true, refreshing: false, board: {} as any })).toBe(60000)
    expect(pollMs({ enabled: true, readOnly: true, refreshing: true, board: {} as any })).toBe(8000)
    expect(pollMs({ enabled: false, readOnly: true })).toBe(60000)
    expect(loadingText({ enabled: true, readOnly: true, progress: { done: 12, of: 50 } })).toContain('12 of 50')
  })
})

describe('ranking (the same rule as the server) and guard 6', () => {
  it('score, then |RTH move|, then symbol; only strictly dominant stocks with fresh data', () => {
    const rows = [
      row('AAA', 'bull', 75, 0, 0.01), row('BBB', 'bull', 75, 0, -0.02), row('CCC', 'bull', 90, 25), row('DDD', 'bear', 0, 50),
      row('EEE', null, 25, 25), row('FFF', 'bull', 99, 0, 0, { status: 'halted' }), row('GGG', 'bull', 80, 0, 0, { kind: 'sector' }),
    ]
    expect(rankSide(rows, 'bull').map((r) => r.symbol)).toEqual(['CCC', 'BBB', 'AAA'])
    expect(rankSide(rows, 'bear').map((r) => r.symbol)).toEqual(['DDD'])
    const both = [...rankSide(rows, 'bull'), ...rankSide(rows, 'bear')].map((r) => r.symbol)
    expect(both).not.toContain('EEE')
    expect(new Set(both).size).toBe(both.length)
  })
  it('the breakdown adds up to the total, in formula order', () => {
    const s: SideScore = { side: 'bull', checks: 2, checkPts: 50, obExists: 15, proximity: 5, obPts: 20, distancePct: 0.75, zoneId: 'z', total: 70 }
    const b = breakdown(s)
    expect(b.map((x) => x.pts)).toEqual([50, 15, 5])
    expect(b.reduce((a, x) => a + x.pts, 0)).toBe(s.total)
    expect(b[2].label).toContain('0.75%')
  })
  it('explanations carry the live values; pressure is labelled as an estimate; no volume says so', () => {
    const r = row('AAA', 'bull', 75, 0, 0, { buyShare: 0.6123, netDelta: 125000, price: 101, vwap: 100 })
    expect(explain({ key: 'pressure', dir: 'bull', text: 'Buy volume heavier', value: 0.6123 }, r)).toContain('61.2%')
    expect(explain({ key: 'pressure', dir: 'bull', text: '', value: 0.6 }, r)).toContain(PRESSURE_NOTE)
    expect(explain({ key: 'vwap', dir: 'bull', text: '', value: 0.01 }, r)).toContain('VWAP 100.00')
    expect(explain({ key: 'vwap', dir: null, text: 'No volume', value: null }, r)).toContain('No volume')
  })
})

describe('geometry', () => {
  it('diverging bars from the middle on a shared scale', () => {
    expect(diverging(0.01, 0.02)).toEqual({ left: 50, width: 25 })
    expect(diverging(-0.02, 0.02)).toEqual({ left: 0, width: 50 })
    expect(diverging(null, 0.02)).toEqual({ left: 50, width: 0 })
    expect(sharedMax([0.001, -0.003])).toBe(0.005) // floor so a quiet day does not blow up tiny moves
  })
  it('sparklines: one point per real 5m close, nothing invented', () => {
    expect(sparkPoints([0, 0.01, -0.01], 0.02).split(' ')).toHaveLength(3)
    expect(sparkPoints([0.01], 0.02)).toBe('')
  })
  it('mini chart: candles only for real bars (a halted stock just stops), VWAP dashed, zone dashed when held', () => {
    const mini = { bars: [[100, 101, 99, 100.5], [100.5, 102, 100, 101.8]], vwap: [100.2, 100.9], va: [99.5, 101] as [number, number] }
    const g = miniGeometry(mini, { id: 'z', side: 'bull', low: 99, high: 100, state: 'held', confirmedAt: '10:05', prior: false })!
    expect(g.candles).toHaveLength(2)
    expect(g.vwap.split(' ')).toHaveLength(2)
    expect(g.zone!.dashed).toBe(true)
    expect(miniGeometry({ bars: [], vwap: [], va: null }, null)).toBeNull()
  })
  it('chart times read New York wall-clock (EST and EDT)', () => {
    expect(etWallSec(Date.UTC(2026, 11, 21, 14, 30))).toBe(Date.UTC(2026, 11, 21, 9, 30) / 1000)
    expect(etWallSec(Date.UTC(2026, 6, 1, 13, 30))).toBe(Date.UTC(2026, 6, 1, 9, 30) / 1000)
  })
})

describe('wording', () => {
  const files = ['../views/FlowView.vue', '../components/flow/FlowMini.vue', '../components/flow/FlowDetailChart.vue', './flow.ts'].map((f) => readFileSync(join(__dirname, f), 'utf8'))
  const guide = JSON.stringify(guideOf('flow'))
  it('no retail-hype words; "signal" only as "no signals" / "not a signal"', () => {
    for (const t of [...files, guide]) {
      expect(t).not.toMatch(/smart money|institutional|whale|guaranteed|can't lose|buy now|sell now/i)
      const uses = (t.replace(/no orders, no strategy signals|no strategy signals|strategy signal|no signals|not a signal/gi, '').match(/signal/gi) ?? []).length
      expect(uses).toBe(0)
    }
  })
  it('the How to read guide has both Round 2 notes: off-exchange volume and midday VWAP chop', () => {
    expect(guide).toMatch(/half of US stock volume prints off-exchange or hidden/)
    expect(guide).toMatch(/auctions/)
    expect(guide).toMatch(/Midday price action around VWAP tends to chop more than the open and close windows/)
  })
})
