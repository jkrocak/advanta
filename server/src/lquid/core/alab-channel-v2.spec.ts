import { describe, expect, it } from 'vitest'
import { ALAB_CHANNEL_V2 as C, EnvV2, heldOf, initialV2, loadV2, sizeSlice, StateV2, step4hV2, stepDailyV2 } from './alab-channel-v2'
import { Book, PORTFOLIO_ALLOC_V1 as A } from './portfolio'

const COST = 0.0005
const book = (equity = 10000, cash = equity, extra: Book['holdings'] = []): Book => ({ equity, cash, holdings: [...extra], paused: false })
const env = (b = book(), canBuy = true): EnvV2 => ({ book: b, alloc: A, costPerSide: COST, canBuy })
const day = (d: string, o: number, h: number, l: number, c: number) => ({ d, o, h, l, c })
let T = Date.UTC(2026, 11, 17, 14, 30)
const h4 = (s: string, c: number, half: 'A' | 'B' = 'A') => ({ t: (T += 4 * 3600e3), d: `${s} ${half === 'A' ? '09:30' : '13:30'}`, s, c })
const kinds = (ev: any[]) => ev.map((e) => (e.kind === 'state' ? e.what : `${e.kind}:${e.slice}`))

describe('alab_channel@2.0.0 config', () => {
  it('is locked and frozen; two layers of 4 slices at 12.5% of X; the same channel and forward start', () => {
    expect(Object.isFrozen(C) && Object.isFrozen(C.h4.buys[0]) && Object.isFrozen(C.daily.sells)).toBe(true)
    expect(C.version).toBe('2.0.0')
    expect(C.forwardFrom).toBe('2026-12-17')
    expect(C.layerFrac * C.sliceFrac).toBe(0.125)
    expect(C.daily.buys.map((t) => t.level)).toEqual([205, 195, 185, 175])
    expect(C.daily.sells.map((t) => t.level)).toEqual([218, 229, 240, 250])
    expect(C.h4.buys.map((t) => t.level)).toEqual([210, 200, 190, 180])
    expect([C.h4.takeProfitPct, C.h4.sellCap]).toEqual([0.045, 240])
  })
  it('a stored v1 state (or none) starts v2 fresh', () => {
    expect(loadV2({ version: '1.0.0', cycle: 3 })).toEqual(initialV2())
    expect(loadV2(undefined)).toEqual(initialV2())
  })
})

describe('sizing: fractional shares, $187.50 a slice at $10,000', () => {
  it('slice dollars at the fill price, 4 decimals', () => {
    const z = sizeSlice(book(), { price: 200, dollars: 187.5 }, A)
    expect(z).toEqual({ shares: 0.9375, binding: 'slice' })
  })
  it('caps cut it; under $10 of room it is skipped with the reason', () => {
    expect(sizeSlice(book(10000, 2100), { price: 200, dollars: 187.5 }, A)).toMatchObject({ shares: 0.5, binding: 'cash floor' })
    expect(sizeSlice(book(10000, 2005), { price: 200, dollars: 187.5 }, A)).toMatchObject({ shares: 0, binding: 'cash floor' })
    expect(sizeSlice({ ...book(), paused: true }, { price: 200, dollars: 187.5 }, A).binding).toBe('portfolio paused')
  })
})

describe('4-hour layer', () => {
  it('nothing before Dec 17; a 4h close at or below 210 buys H1 at that close and starts the cycle with X', () => {
    expect(step4hV2(initialV2(), { t: 1, d: '2026-12-16 13:30', s: '2026-12-16', c: 200 }, env()).events).toEqual([])
    const r = step4hV2(initialV2(), h4('2026-12-17', 209), env())
    expect(kinds(r.events)).toEqual(['cycle-start', 'buy:H1'])
    const b: any = r.events[1]
    expect(b).toMatchObject({ layer: '4h', raw: 209, X: 1500 })
    expect(b.shares).toBeCloseTo(187.5 / (209 * 1.0005), 3)
    expect(r.state.h4.H1).toMatchObject({ buyClose: 209 })
    expect(r.state.h4.H1!.target).toBeCloseTo(209 * 1.045)
  })
  it('each slice sells its own shares at buy close + 4.5% (or 240), then can buy again', () => {
    let s = step4hV2(initialV2(), h4('2026-12-17', 199), env()).state // H1 and H2 buy at 199
    expect(Object.entries(s.h4).filter(([, x]) => x).map(([k]) => k)).toEqual(['H1', 'H2'])
    let r = step4hV2(s, h4('2026-12-17', 207, 'B'), env()) // 199 * 1.045 = 207.96: not yet
    expect(r.events.filter((e) => e.kind === 'sell')).toEqual([])
    r = step4hV2(r.state, h4('2026-12-18', 208.5), env())
    expect(kinds(r.events)).toEqual(['sell:H1', 'sell:H2', 'cycle-complete']) // 208.5 is still under H1's 210, but a slice never re-buys on the bar it sold
    r = step4hV2(r.state, h4('2026-12-18', 208, 'B'), env())
    expect(kinds(r.events)).toEqual(['cycle-start', 'buy:H1']) // from the next bar it can
    expect(r.state.cycle).toBe(2)
    s = r.state
    expect(s.h4.H2).toBeNull()
  })
  it('the sell price caps at 240', () => {
    const s: StateV2 = { ...initialV2(), open: true, cycle: 1, X: 1500, h4: { H1: { held: 1, cost: 233, buyClose: 232.9, target: 240, at: 'x' }, H2: null, H3: null, H4: null }, lastT4h: 0 }
    const r = step4hV2(s, h4('2026-12-17', 241), env())
    expect(r.events.find((e) => e.kind === 'sell')).toMatchObject({ slice: 'H1', level: 240, raw: 241 })
  })
  it('a bar is processed once', () => {
    const s = { ...initialV2(), lastT4h: 9e15 }
    expect(step4hV2(s, h4('2026-12-17', 190), env()).events).toEqual([])
  })
})

describe('daily layer (v1 ladder on its own shares) and the shared below-the-channel pause', () => {
  it('D1 and D2 on the way down; sells by the selling unit; the 4h slices are untouched by daily sells', () => {
    let s = step4hV2(initialV2(), h4('2026-12-17', 209), env()).state // H1 holds
    const h1 = s.h4.H1!.held
    let r = stepDailyV2(s, day('2026-12-17', 207, 208, 194, 196), env())
    expect(kinds(r.events)).toEqual(['buy:D1', 'buy:D2'])
    expect(r.state.daily.buysFilled).toEqual(['D1', 'D2'])
    s = r.state
    r = stepDailyV2(s, day('2026-12-18', 210, 219, 209, 215), env())
    const sell: any = r.events.find((e) => e.kind === 'sell')
    expect(sell).toMatchObject({ layer: 'daily', slice: 'S1' })
    expect(sell.shares).toBeCloseTo(r.state.daily.held, 3) // 2 buys: S1 sells half (the unit rounds down to 4 decimals)
    expect(r.state.h4.H1!.held).toBe(h1)
  })
  it('a daily close under 175 pauses buys in both layers and holds; a close back at or above 175 resumes', () => {
    const s0 = stepDailyV2(initialV2(), day('2026-12-17', 180, 181, 172, 173), env()).state
    expect(s0.below).toBe(true)
    const r = step4hV2(s0, h4('2026-12-18', 176), env())
    expect(r.events.every((e) => e.kind === 'skip')).toBe(true)
    expect((r.events[0] as any).reason).toContain('below the channel')
    const back = stepDailyV2(r.state, day('2026-12-18', 174, 178, 173, 176), env()).state
    expect(back.below).toBe(false)
    expect(kinds(step4hV2(back, h4('2026-12-21', 189), env()).events)).toContain('buy:H3')
  })
  it('the cycle ends only when both layers are flat; X stays fixed until then', () => {
    let s = stepDailyV2(initialV2(), day('2026-12-17', 207, 208, 204, 206), env()).state // D1
    s = step4hV2(s, h4('2026-12-18', 199), env(book(12000))).state // H1, H2 with the cycle's X
    expect(s.X).toBe(1500)
    const r = stepDailyV2(s, day('2026-12-18', 210, 219, 209, 215), env()) // D1 sells (1 buy -> all): daily flat, 4h still holds
    expect(kinds(r.events)).toEqual(['sell:S1', 'daily-reset'])
    expect(r.state.open).toBe(true)
    expect(heldOf(r.state)).toBeGreaterThan(0)
  })
  it('retired: no new buys in either layer, held slices still sell', () => {
    expect((step4hV2(initialV2(), h4('2026-12-17', 205), env(book(), false)).events[0] as any).reason).toContain('retired')
    const s: StateV2 = { ...initialV2(), open: true, cycle: 1, X: 1500, h4: { H1: { held: 1, cost: 200, buyClose: 200, target: 209, at: 'x' }, H2: null, H3: null, H4: null } }
    expect(kinds(step4hV2(s, h4('2026-12-17', 212), env(book(), false)).events)).toEqual(['sell:H1', 'cycle-complete'])
  })
})
