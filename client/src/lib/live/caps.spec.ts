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
})
