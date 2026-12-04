import { describe, expect, it } from 'vitest'
import { WallRotation, wallSub, type WallView } from './wall'

const O = { indices: [{ symbol: 'QQQ', label: 'Nasdaq-100' }, { symbol: 'SPY', label: 'S&P 500' }], dwellStock: 5, dwellIndex: 10, dwellNews: 8, resumeMs: 100 }
const run = (w: WallRotation, v: WallView, from: number, to: number, step = 1) => { const out: string[] = []; const adv: string[] = []; let last = ''; for (let t = from; t <= to; t += step) { const s = w.step(t, v); const k = s.item.kind === 'news' ? `news:${s.item.id}` : `${s.item.kind}:${s.item.symbol}`; if (k !== last) out.push(k); last = k; if (s.advance) adv.push(`${t}:${s.advance}`) } return { out, adv } }

describe('market wall rotation', () => {
  it('starts each group with an index, then the visible stocks in order, alternating buys and trades', () => {
    const w = new WallRotation(O)
    const r = run(w, { buys: ['A', 'B'], trades: ['X'], news: null }, 0, 60)
    expect(r.out.slice(0, 7)).toEqual(['index:QQQ', 'stock:A', 'stock:B', 'index:SPY', 'stock:X', 'index:QQQ', 'stock:A'])
    expect(r.adv[0]).toMatch(/:buy$/)
    expect(r.adv[1]).toMatch(/:trade$/)
  })
  it('skips the trade sequence when there are no open trades', () => {
    const r = run(new WallRotation(O), { buys: ['A'], trades: [], news: null }, 0, 40)
    expect(r.out.slice(0, 4)).toEqual(['index:QQQ', 'stock:A', 'index:SPY', 'stock:A'])
  })
  it('rotates indices when both lists are empty', () => {
    const r = run(new WallRotation(O), { buys: [], trades: [], news: null }, 0, 35)
    expect(r.out.slice(0, 3)).toEqual(['index:QQQ', 'index:SPY', 'index:QQQ'])
  })
  it('skips a ticker that disappeared from the list', () => {
    const w = new WallRotation(O)
    w.step(0, { buys: ['A', 'B'], trades: [], news: null })
    const s = w.step(11, { buys: ['B'], trades: [], news: null })
    expect(s.item).toEqual({ kind: 'stock', symbol: 'B', side: 'buy' })
    expect(s.highlight).toEqual({ side: 'buy', symbol: 'B' })
  })
  it('holds while paused by a manual selection and resumes after the idle interval', () => {
    const w = new WallRotation(O), v = { buys: ['A', 'B'], trades: [], news: null }
    w.step(0, v); w.step(11, v) // on A
    w.pause(11)
    expect(w.step(50, v).item).toMatchObject({ symbol: 'A' })
    expect(w.step(50, v).paused).toBe(true)
    expect(w.step(112, v).item).toMatchObject({ symbol: 'B' })
  })
  it('shows one scored headline between sequences, and not the same one twice in a row', () => {
    const r = run(new WallRotation(O), { buys: ['A'], trades: ['X'], news: 'n1' }, 0, 90)
    expect(r.out).toContain('news:n1')
    expect(r.out.filter((x) => x === 'news:n1').length).toBe(1)
    const i = r.out.indexOf('news:n1')
    expect(r.out[i - 1]).toBe('stock:X')
  })
  it('restarts the sequence after a manual page change', () => {
    const w = new WallRotation(O)
    w.step(0, { buys: ['A', 'B'], trades: [], news: null }); w.step(11, { buys: ['A', 'B'], trades: [], news: null })
    w.restart('buy', { buys: ['C', 'D'], trades: [], news: null }, 12)
    expect(w.step(12, { buys: ['C', 'D'], trades: [], news: null }).item.kind).toBe('index')
    expect(w.step(23, { buys: ['C', 'D'], trades: [], news: null }).item).toMatchObject({ symbol: 'C' })
  })
})

describe('market wall: pending daily orders in the trade sequence', () => {
  it('pending orders are shown in the trade sequence, flagged pending, with their own subtitle', () => {
    const w = new WallRotation(O)
    const seen: any[] = []
    for (let t = 0; t <= 40; t++) { const s = w.step(t, { buys: [], trades: ['X', 'P'], pending: ['P'], news: null }); if (s.item.kind === 'stock' && !seen.some((x) => x.symbol === (s.item as any).symbol)) seen.push(s.item) }
    expect(seen).toEqual([{ kind: 'stock', symbol: 'X', side: 'trade' }, { kind: 'stock', symbol: 'P', side: 'trade', pending: true }])
    expect(seen.map(wallSub)).toEqual(['In trade', 'Pending - fills at the open'])
    expect(wallSub({ side: 'buy' })).toBe('Potential buy')
  })
})
