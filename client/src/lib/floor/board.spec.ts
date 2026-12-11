import { describe, expect, it } from 'vitest'
import { deskBoards, boardKey } from './board'
import type { DeskState } from './desks'

const desk = (id: string, over: Partial<DeskState> = {}): DeskState => ({ strategyId: id, name: id.toUpperCase(), long: `Long ${id}`, tf: 'daily', status: 'idle', opportunityCount: 0, candidates: [], open: 0, lastUpdatedAt: null, ...over })
const same = (id: string) => id.replace(/_v\d+$/, '')

describe('deskBoards', () => {
  const pf = {
    open: [{ strategyId: 'rsi', symbol: 'NVDA', unrealized: 12.5 }, { strategyId: 'rsi', symbol: 'AMD', unrealized: -2.5 }],
    closed: [
      { strategyId: 'rsi', symbol: 'TGT', pnl: -12.73, exitDate: '2026-12-09', exitReason: 'signal' },
      { strategyId: 'rsi_v2', symbol: 'ABT', pnl: 16.34, exitDate: '2026-12-10', exitReason: 'target' },
      { strategyId: 'brk', symbol: 'X', pnl: -5, exitDate: '2026-12-08' },
    ],
    events: [
      { kind: 'skip', sleeve: 'rsi', symbol: 'CRWV', memo: 'open risk cap', at: '2026-12-11T14:31:00Z' },
      { kind: 'entry', sleeve: 'rsi', symbol: 'NVDA', price: 130.03, at: '2026-12-11T14:32:00Z' },
      { kind: 'veto', sleeve: 'pead', symbol: 'ACME', memo: 'offering', at: '2026-12-11T01:00:00Z' },
    ],
  }
  const b = deskBoards([desk('rsi'), desk('brk', { candidates: [{ symbol: 'Q', status: 'likely' } as any] }), desk('pead', { status: 'error' }), desk('none')], pf, same)

  it('sums open P&L and closed trades per desk, families folded in', () => {
    expect(b.rsi.open).toEqual({ n: 2, pnl: 10 })
    expect(b.rsi.closed).toMatchObject({ n: 2, won: 1, lost: 1 })
    expect(b.rsi.closed.net).toBeCloseTo(3.61)
    expect(b.rsi.state).toBe('In 2 trades')
  })
  it('draws the cumulative line oldest first, ending at the open P&L', () => {
    expect(b.rsi.curve.map((v) => +v.toFixed(2))).toEqual([0, -12.73, 3.61, 13.61])
  })
  it('names the latest action', () => {
    expect(b.rsi.last?.text).toBe('Bought NVDA @ 130.03')
    expect(b.pead.last).toMatchObject({ text: 'News veto ACME · offering', tone: 'warn' })
    expect(b.brk.last?.text).toMatch(/^Closed X −\$5\.00/)
  })
  it('states hunting, failed and quiet desks plainly', () => {
    expect(b.brk.state).toBe('Hunting · 1 setup')
    expect(b.pead).toMatchObject({ state: 'Check failed', stateTone: 'warn' })
    expect(b.none).toMatchObject({ state: 'Watching', curve: [], last: null })
    expect(boardKey(b.none)).not.toBe(boardKey(b.rsi))
  })
})
