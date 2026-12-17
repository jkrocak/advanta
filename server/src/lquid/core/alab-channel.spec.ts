import { describe, expect, it } from 'vitest'
import { ALAB_CHANNEL_V1 as C, ChannelState, initialState, sizeTranche, stepChannelDay, type Bar, type DayEnv } from './alab-channel'
import { Book, PORTFOLIO_ALLOC_V1 as A } from './portfolio'

const COST = 0.0005
const book = (equity = 10000, cash = equity, extra: Book['holdings'] = []): Book => ({ equity, cash, holdings: [...extra], paused: false })
const env = (b = book(), canBuy = true): DayEnv => ({ book: b, alloc: A, costPerSide: COST, canBuy })
const bar = (d: string, o: number, h: number, l: number, c: number): Bar => ({ d, o, h, l, c })
/** run several sessions, each with a fresh book that holds what the sleeve holds (as the nightly builds it) */
function run(bars: Bar[], s0: ChannelState = initialState(), mk: (s: ChannelState, b: Bar) => DayEnv = (s, b) => env(book(10000, 10000 - s.held * s.avgCost, s.held ? [{ sleeve: C.id, symbol: 'ALAB', cost: s.held * s.avgCost, value: s.held * b.c, risk: 0, intraday: false }] : []))) {
  let s = s0
  const all: any[] = []
  for (const b of bars) { const r = stepChannelDay(s, b, mk(s, b)); s = r.state; all.push(...r.events.map((e) => ({ ...e, d: b.d }))) }
  return { s, ev: all }
}
const kinds = (ev: any[]) => ev.map((e) => (e.kind === 'state' ? e.what : `${e.kind}:${e.tranche}`))

describe('alab_channel@1.0.0 config', () => {
  it('is locked, deep-frozen, ALAB only, with the spec levels', () => {
    expect(Object.isFrozen(C) && Object.isFrozen(C.buys) && Object.isFrozen(C.buys[0]) && Object.isFrozen(C.rulesText.entry)).toBe(true)
    expect(C.symbol).toBe('ALAB')
    expect(C.buys.map((t) => t.level)).toEqual([205, 195, 185, 175])
    expect(C.sells.map((t) => t.level)).toEqual([218, 229, 240, 250])
    expect(C.channel).toEqual({ low: 175, high: 240, mid: 207.5, since: '2026-11-05' })
    expect(C.allocPct).toBe(0.15)
    expect(C.trancheFrac).toBe(0.25)
  })
})

describe('buys', () => {
  it('starts flat and waits above 205; nothing before its first forward session', () => {
    expect(run([bar('2026-12-16', 209, 212, 200, 209)]).ev).toEqual([]) // before forwardFrom
    expect(run([bar('2026-12-17', 209, 214, 206, 210)]).ev).toEqual([])
  })
  it('B1 at 205: X = 15% of equity, tranche = 25% of X, whole shares at the level plus cost', () => {
    const { s, ev } = run([bar('2026-12-17', 209, 210, 204, 206)])
    const b = ev.find((e) => e.kind === 'buy')
    expect(b).toMatchObject({ tranche: 'B1', raw: 205, shares: 1, X: 1500, newCycle: true, cycle: 1, binding: 'tranche' })
    expect(b.price).toBeCloseTo(205 * 1.0005)
    expect(s).toMatchObject({ open: true, cycle: 1, X: 1500, held: 1, buysFilled: ['B1'] })
    expect(kinds(ev)).toEqual(['cycle-start', 'buy:B1'])
  })
  it('a session that trades through several levels fills each; a gap below a level fills at the open', () => {
    const { s, ev } = run([bar('2026-12-17', 190, 192, 183, 186)])
    expect(kinds(ev)).toEqual(['cycle-start', 'buy:B1', 'buy:B2', 'buy:B3'])
    const buys = ev.filter((e) => e.kind === 'buy')
    expect(buys.map((e) => e.raw)).toEqual([190, 190, 185]) // B1 and B2 open below their level: the open
    expect(buys.map((e) => e.shares)).toEqual([1, 1, 2]) // $375 / ~190 = 1; $375 / ~185 = 2
    expect(s.bought).toBe(4)
    expect(s.avgCost).toBeCloseTo((190 * 2 + 185 * 2) * 1.0005 / 4)
  })
  it('X stays fixed for the cycle even when equity moves', () => {
    const { ev } = run([bar('2026-12-17', 209, 210, 204, 206), bar('2026-12-18', 200, 200, 194, 196)], initialState(), (s, b) => env(book(b.d === '2026-12-18' ? 12000 : 10000)))
    expect(ev.filter((e) => e.kind === 'buy').map((e) => e.X)).toEqual([1500, 1500])
  })
})

describe('below the channel', () => {
  it('a close under 175 stops adding and holds; an intraday dip that closes at or above 175 does not count', () => {
    const wick = run([bar('2026-12-17', 190, 191, 167, 190)])
    expect(kinds(wick.ev)).not.toContain('below-entered')
    const r = run([bar('2026-12-17', 180, 181, 172, 173), bar('2026-12-18', 173, 176, 168, 170), bar('2026-12-21', 171, 178, 170, 176), bar('2026-12-22', 176, 177, 174, 175)])
    expect(kinds(r.ev)).toEqual(['cycle-start', 'buy:B1', 'buy:B2', 'buy:B3', 'buy:B4', 'below-entered', 'below-cleared'])
    expect(r.s.below).toBe(false)
  })
  it('while below: an unfilled buy level is skipped with the reason; after a close back at or above 175 it can fill', () => {
    const r = run([bar('2026-12-17', 190, 191, 183, 184), bar('2026-12-18', 184, 185, 170, 172), bar('2026-12-21', 172, 176, 171, 174), bar('2026-12-22', 174, 178, 173, 177), bar('2026-12-23', 177, 178, 174, 176)])
    // Dec 18: B4 touched intraday before the close set "below" -> fills; Dec 21: below, nothing to buy (all filled) ...
    expect(r.ev.filter((e) => e.kind === 'buy').map((e) => `${e.d} ${e.tranche}`)).toEqual(['2026-12-17 B1', '2026-12-17 B2', '2026-12-17 B3', '2026-12-18 B4'])
    const r2 = run([bar('2026-12-17', 200, 201, 199, 200), bar('2026-12-18', 199, 199, 170, 172), bar('2026-12-21', 172, 173, 168, 176), bar('2026-12-22', 176, 177, 174, 176)])
    // B1 Dec 17; Dec 18 B2-B4 fill on the way down (not below yet), close 172 -> below
    expect(r2.ev.filter((e) => e.kind === 'buy').map((e) => e.tranche)).toEqual(['B1', 'B2', 'B3', 'B4'])
    expect(kinds(r2.ev)).toContain('below-entered')
  })
  it('a level touched while below is skipped, not filled', () => {
    const s0: ChannelState = { ...initialState(), below: true, lastDate: '2026-12-16' }
    const { ev, s } = run([bar('2026-12-17', 172, 180, 170, 174)], s0)
    expect(ev.every((e) => e.kind === 'skip')).toBe(true)
    expect(ev[0].reason).toContain('below the channel')
    expect(s.open).toBe(false)
  })
  it('no selling while below the channel', () => {
    const s0: ChannelState = { ...initialState(), open: true, cycle: 1, X: 1500, buysFilled: ['B1'], bought: 1, held: 1, avgCost: 205, boughtCost: 205, below: true, lastDate: '2026-12-16' }
    // an impossible-looking but valid session: opens below 175 and spikes over 218
    const { ev } = run([bar('2026-12-17', 172, 219, 171, 173)], s0)
    expect(ev.some((e) => e.kind === 'sell')).toBe(false)
  })
})

describe('sells', () => {
  const four: ChannelState = { ...initialState(), open: true, cycle: 1, X: 1500, buysFilled: ['B1', 'B2', 'B3', 'B4'], bought: 6, held: 6, avgCost: 190, boughtCost: 1140, cycleStart: '2026-12-17', lastDate: '2026-12-20' }
  it('with 4 buys each sell is a quarter (whole shares) and S4 sells everything left', () => {
    const { ev, s } = run([bar('2026-12-21', 210, 219, 209, 215), bar('2026-12-22', 215, 230, 214, 228), bar('2026-12-23', 228, 241, 227, 238), bar('2026-12-24', 238, 251, 237, 249)], four)
    const sells = ev.filter((e) => e.kind === 'sell')
    expect(sells.map((e) => `${e.tranche}:${e.shares}`)).toEqual(['S1:1', 'S2:1', 'S3:1', 'S4:3'])
    expect(sells.map((e) => e.raw)).toEqual([218, 229, 240, 250])
    expect(kinds(ev)).toContain('cycle-complete')
    expect(s).toMatchObject({ open: false, held: 0, X: null, buysFilled: [], sellsFilled: [], cycle: 1 })
    const done = ev.find((e) => e.what === 'cycle-complete')
    expect(done.summary).toMatchObject({ bought: 6, sold: 6, start: '2026-12-17', end: '2026-12-24' })
    expect(done.summary.realized).toBeCloseTo(sells.reduce((a: number, e: any) => a + e.pnl, 0))
  })
  it('with 2 buys, S1 sells half and S2 the rest', () => {
    const two: ChannelState = { ...four, buysFilled: ['B1', 'B2'], bought: 2, held: 2, avgCost: 200, boughtCost: 400 }
    const { ev, s } = run([bar('2026-12-21', 210, 219, 209, 215), bar('2026-12-22', 215, 230, 214, 228)], two)
    expect(ev.filter((e) => e.kind === 'sell').map((e) => `${e.tranche}:${e.shares}`)).toEqual(['S1:1', 'S2:1'])
    expect(s.open).toBe(false)
  })
  it('a gap above a level fills at the open; an open above 250 sells everything left at the open', () => {
    const { ev } = run([bar('2026-12-21', 255, 260, 252, 258)], four)
    const sells = ev.filter((e) => e.kind === 'sell')
    expect(sells.every((e) => e.raw === 255)).toBe(true)
    expect(sells.reduce((a: number, e: any) => a + e.shares, 0)).toBe(6)
    expect(kinds(ev)).toEqual(['sell:S1', 'sell:S2', 'sell:S3', 'sell:S4', 'cycle-complete', 'above-entered'])
  })
  it('same-session rule: a session that touches an unfilled buy and an unfilled sell level fills the buy and sells nothing', () => {
    const one: ChannelState = { ...four, buysFilled: ['B1'], bought: 1, held: 1, avgCost: 205, boughtCost: 205 }
    const { ev, s } = run([bar('2026-12-21', 200, 219, 194, 210)], one)
    expect(kinds(ev)).toEqual(['buy:B2', 'skip:S1'])
    expect(ev[1].reason).toContain('same-session rule')
    expect(s.held).toBe(2)
    // the next session can sell
    const nx = run([bar('2026-12-22', 210, 219, 209, 215)], s)
    expect(kinds(nx.ev)).toEqual(['sell:S1'])
  })
})

describe('re-entry', () => {
  it('after a cycle sells out the ladders reset and the next touch of 205 starts a new cycle with a new X', () => {
    const one: ChannelState = { ...initialState(), open: true, cycle: 1, X: 1500, buysFilled: ['B1'], bought: 1, held: 1, avgCost: 205, boughtCost: 205, cycleStart: '2026-12-17', lastDate: '2026-12-20' }
    const { ev, s } = run([bar('2026-12-21', 210, 219, 209, 215), bar('2026-12-22', 212, 213, 207, 208), bar('2026-12-23', 206, 207, 204, 205)], one, (st, b) => env(book(b.d === '2026-12-23' ? 11000 : 10000)))
    expect(kinds(ev)).toEqual(['sell:S1', 'cycle-complete', 'cycle-start', 'buy:B1'])
    expect(s).toMatchObject({ cycle: 2, X: 1650, buysFilled: ['B1'] })
  })
})

describe('caps and the tier', () => {
  it('another sleeve holding ALAB can shrink or skip a tranche through the one-stock cap (logged)', () => {
    const other = [{ sleeve: 'pullback_rsi2', symbol: 'ALAB', cost: 1300, value: 1300, risk: 50, intraday: false }]
    const r = run([bar('2026-12-17', 209, 210, 190, 195)], initialState(), () => env(book(10000, 8700, other)))
    // stock cap room = 1500 - 1300 = 200: under 1 share at ~205 -> B1 skipped; 1 share at ~195 -> B2 fills, shrunk to what the cap allows
    expect(kinds(r.ev)).toEqual(['skip:B1', 'cycle-start', 'buy:B2'])
    expect(r.ev[0].reason).toContain('stock cap')
    expect(r.ev[2]).toMatchObject({ shares: 1 }) // the tranche ($375) buys 1 share at ~195 anyway; the cap leaves room for exactly that
    const tight = run([bar('2026-12-17', 209, 210, 184, 195)], initialState(), () => env(book(10000, 8700, other)))
    expect(tight.ev.find((e) => e.tranche === 'B3')).toMatchObject({ kind: 'skip' })
  })
  it('sizeTranche: the risk caps do not apply (no stop), the cash floor and the sleeve cap do', () => {
    const z = sizeTranche(book(10000, 2100), { sleeve: C.id, symbol: 'ALAB', price: 200, dollars: 375 }, A)
    expect(z).toMatchObject({ shares: 0, binding: 'cash floor' })
    const ok = sizeTranche(book(10000), { sleeve: C.id, symbol: 'ALAB', price: 185, dollars: 375 }, A)
    expect(ok).toMatchObject({ shares: 2, binding: 'tranche' })
    expect(ok.limits['open risk cap' as never]).toBeUndefined()
    expect(sizeTranche({ ...book(), paused: true }, { sleeve: C.id, symbol: 'ALAB', price: 185, dollars: 375 }, A).binding).toBe('portfolio paused')
  })
  it('retired: no new buys, held shares keep selling by the ladder', () => {
    const r = run([bar('2026-12-17', 209, 210, 204, 206)], initialState(), () => env(book(), false))
    expect(r.ev[0]).toMatchObject({ kind: 'skip', tranche: 'B1' })
    expect(r.ev[0].reason).toContain('retired')
    const one: ChannelState = { ...initialState(), open: true, cycle: 1, X: 1500, buysFilled: ['B1'], bought: 1, held: 1, avgCost: 205, boughtCost: 205, lastDate: '2026-12-16' }
    const sold = run([bar('2026-12-17', 210, 219, 209, 215)], one, () => env(book(), false))
    expect(kinds(sold.ev)).toEqual(['sell:S1', 'cycle-complete'])
  })
  it('a session is processed once', () => {
    const s0: ChannelState = { ...initialState(), lastDate: '2026-12-17' }
    expect(stepChannelDay(s0, bar('2026-12-17', 209, 210, 190, 195), env()).events).toEqual([])
  })
})
