import { describe, expect, it } from 'vitest'
import { capLine } from './caps'

describe('capLine (Caps bound, display only)', () => {
  const cb = {
    sessions: 3, from: '2026-12-03', to: '2026-12-07',
    rows: [
      { cap: 'open risk cap', blocked: 2, trimmed: 1, names: ['AAPL skipped', 'AON skipped', 'DOCU trimmed'] },
      { cap: 'sleeve full', blocked: 8, trimmed: 2, names: ['ICE skipped'] },
      { cap: 'position cap', blocked: 1, trimmed: 11, names: ['REGN skipped'] },
      { cap: 'stock cap', blocked: 0, trimmed: 1 },
    ],
  }
  it('keeps open risk and sleeve full plus caps that blocked in the short text', () => {
    const l = capLine(cb)
    expect(l.has).toBe(true)
    expect(l.label).toBe('Caps bound · last 3 sessions')
    expect(l.text).toBe('open risk cap 2 skipped, 1 trimmed · sleeve full 8 skipped, 2 trimmed · position cap 1 skipped, 11 trimmed')
  })
  it('names every trade on hover, including trim-only caps', () => {
    const t = capLine(cb).title
    expect(t).toContain('(2026-12-03 to 2026-12-07)')
    expect(t).toContain('open risk cap: 2 skipped, 1 trimmed · AAPL skipped, AON skipped, DOCU trimmed')
    expect(t).toContain('stock cap: 1 trimmed')
  })
  it('a trim-only position cap does not make the line show', () => {
    expect(capLine({ sessions: 5, from: 'a', to: 'b', rows: [{ cap: 'position cap', blocked: 0, trimmed: 4 }] }).has).toBe(false)
  })
  it('is quiet with no data', () => {
    expect(capLine(null)).toMatchObject({ has: false, text: 'none', label: 'Caps bound · last 0 sessions' })
  })
  it('adds what the skipped signals did since (short text and hover)', () => {
    const l = capLine({ ...cb, trail: { n: 2, up: 1, down: 1, avgPct: 0.005, rows: [
      { symbol: 'AAPL', cap: 'open risk cap', day: '2026-12-07', pct: 0.021, lastDay: '2026-12-08' },
      { symbol: 'AON', cap: 'open risk cap', day: '2026-12-07', pct: -0.011, lastDay: '2026-12-08' },
    ] } })
    expect(l.since).toBe('skipped since avg +0.5% (1 up, 1 down)')
    expect(l.title).toContain('skip day open to 2026-12-08 close')
    expect(l.title).toContain('AON \u22121.1% · open risk cap on 2026-12-07')
    expect(capLine(cb).since).toBe('')
  })
})
