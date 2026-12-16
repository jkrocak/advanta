/**
 * Strategies dashboard illustrations (display only): a small, deterministic, made-up chart per strategy idea, with the
 * setup drawn on it (levels, zones, a volume profile, numbered steps). Clearly labelled as an illustration, never data.
 * Prices are arbitrary units around 100.
 */
import type { ArtKey } from './strategyGuide'

export interface ArtBar { o: number; h: number; l: number; c: number; v: number }
export type Tone = 'entry' | 'stop' | 'target' | 'level' | 'muted' | 'warn'
export interface ArtLine { y: number; label: string; tone: Tone; from?: number; to?: number; dashed?: boolean }
export interface ArtZone { y0: number; y1: number; label: string; tone: 'value' | 'thin' | 'shelf' | 'range'; from?: number; to?: number }
export interface ArtMark { i: number; y: number; n: number; tone: Tone }
export interface ArtSeg { pts: [number, number][]; label?: string; tone: Tone }
export interface ArtSub { label: string; values: number[]; lo: number; hi: number; level?: number; levelLabel?: string; dots?: { i: number; tone: Tone }[] }
export interface ArtSpec { key: ArtKey; side: 'long' | 'short'; bars: ArtBar[]; profile?: number[]; lines: ArtLine[]; zones: ArtZone[]; marks: ArtMark[]; segs: ArtSeg[]; steps: string[]; sub?: ArtSub; timeframe: string }

/** deterministic wiggle */
function rng(seed: number) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }

/** Closes along straight segments between control points [index, price], with a small deterministic wiggle. */
function path(points: [number, number][], seed = 7, wig = 0.35): number[] {
  const r = rng(seed)
  const out: number[] = []
  for (let k = 0; k < points.length - 1; k++) {
    const [i0, p0] = points[k], [i1, p1] = points[k + 1]
    for (let i = i0; i < i1; i++) out.push(p0 + ((p1 - p0) * (i - i0)) / (i1 - i0) + (r() - 0.5) * 2 * wig)
  }
  out.push(points[points.length - 1][1])
  return out
}

/** Candles from closes: open = prior close, a little range around; volume from a base with optional spikes. */
function candles(closes: number[], seed = 3, range = 0.6, vol: (i: number) => number = () => 1): ArtBar[] {
  const r = rng(seed)
  return closes.map((c, i) => {
    const o = i ? closes[i - 1] : c - 0.2
    const h = Math.max(o, c) + range * (0.3 + r())
    const l = Math.min(o, c) - range * (0.3 + r())
    return { o, h, l, c, v: vol(i) * (0.7 + r() * 0.6) }
  })
}

/** Volume profile of bars over `rows` rows between lo and hi (each bar's volume spread over its range). */
export function profileOf(bars: ArtBar[], lo: number, hi: number, rows = 24): number[] {
  const out = new Array(rows).fill(0)
  const step = (hi - lo) / rows
  for (const b of bars) {
    const a = Math.max(0, Math.min(rows - 1, Math.floor((b.l - lo) / step))), z = Math.max(0, Math.min(rows - 1, Math.floor((b.h - lo) / step)))
    for (let k = a; k <= z; k++) out[k] += b.v / (z - a + 1)
  }
  return out
}

const sma = (xs: number[], n: number) => xs.map((_, i) => (i + 1 < n ? NaN : xs.slice(i + 1 - n, i + 1).reduce((a, b) => a + b, 0) / n))

/** Not a strategy: how to read volume at price (Patterns and stock pages). A long busy range, a fast thin spike, a return. */
function profileExplainArt(): Omit<ArtSpec, 'key'> {
  const c = path([[0, 101], [6, 104.5], [11, 101.5], [17, 104.8], [23, 102], [29, 104.2], [33, 103.4], [36, 108.6], [38, 110.2], [41, 106.8], [44, 104.2], [52, 103.6]], 29, 0.3)
  const bars = candles(c, 31, 0.45, (i) => (i >= 34 && i <= 41 ? 0.45 : 1.25))
  const lo = Math.min(...bars.map((b) => b.l)), hi = Math.max(...bars.map((b) => b.h))
  const prof = profileOf(bars, lo, hi)
  const step = (hi - lo) / prof.length
  const poc = prof.indexOf(Math.max(...prof))
  // value area: grow from the busiest row toward the busier neighbour until 70% of the volume is inside
  const total = prof.reduce((a, v) => a + v, 0)
  let a = poc, z = poc, sum = prof[poc]
  while (sum < 0.7 * total && (a > 0 || z < prof.length - 1)) {
    const dn = a > 0 ? prof[a - 1] : -1, up = z < prof.length - 1 ? prof[z + 1] : -1
    if (up >= dn) sum += prof[++z]; else sum += prof[--a]
  }
  const val = lo + a * step, vah = lo + (z + 1) * step, pocY = lo + (poc + 0.5) * step
  return { side: 'long', timeframe: 'daily', bars, profile: prof,
    zones: [
      { y0: val, y1: vah, label: 'value area: 70% of all volume', tone: 'value' },
      { y0: vah + step, y1: hi, label: 'thin: little traded up here', tone: 'thin', from: 33, to: 43 },
    ],
    marks: [
      { i: 8, y: pocY, n: 1, tone: 'target' },
      { i: 38, y: bars[38].h + 0.7, n: 2, tone: 'warn' },
      { i: 47, y: bars[47].l - 0.7, n: 3, tone: 'level' },
    ],
    lines: [{ y: pocY, label: 'busiest price (POC)', tone: 'target', dashed: true }],
    segs: [],
    steps: [
      'The bars on the right add up the shares traded at each price. The longest bar is the busiest price, the POC.',
      'Thin zones traded little, so price tends to move through them fast, in both directions.',
      'The value area holds 70% of the volume. Price that leaves it often comes back; the edges act as floors and ceilings.',
    ] }
}

const ART: Record<ArtKey, () => Omit<ArtSpec, 'key'>> = {
  profile: profileExplainArt,
  rsi2: () => {
    const c = path([[0, 88], [30, 100], [34, 103], [37, 97.5], [38, 97], [44, 103], [48, 104]], 11)
    const bars = candles(c)
    const ma = sma(c, 20)
    const rsi = c.map((x, i) => (i < 2 ? 50 : Math.max(2, Math.min(98, 50 + (x - c[i - 2]) * 14))))
    rsi[37] = 3; rsi[38] = 2
    return { side: 'long', timeframe: 'daily', bars, profile: undefined, zones: [], marks: [{ i: 38, y: bars[38].l - 0.6, n: 1, tone: 'warn' }, { i: 39, y: bars[39].o, n: 2, tone: 'entry' }, { i: 43, y: bars[43].h + 0.6, n: 3, tone: 'target' }],
      lines: [{ y: bars[39].o, label: 'buy', tone: 'entry', from: 39 }, { y: bars[39].o * 0.92, label: 'stop −8%', tone: 'stop', from: 39, dashed: true }],
      segs: [{ pts: ma.map((v, i) => [i, v] as [number, number]).filter(([, v]) => isFinite(v)), label: 'long-term average', tone: 'level' }],
      sub: { label: '2-day RSI', values: rsi, lo: 0, hi: 100, level: 5, levelLabel: '5', dots: [{ i: 38, tone: 'warn' }] },
      steps: ['A sharp two-day dip: the 2-day RSI falls below 5 while the stock stays in its uptrend.', 'Buy at the next open.', 'Sell on the bounce: the first close back above the 5-day average (or after 7 days).'] }
  },
  breakout: () => {
    const c = path([[0, 84], [12, 95], [16, 99], [40, 99.6], [41, 101.5], [48, 108]], 5, 0.25)
    const vol = (i: number) => (i === 41 ? 3.4 : i > 41 ? 1.6 : 1)
    const bars = candles(c, 4, 0.5, vol)
    for (let i = 16; i <= 40; i++) { bars[i].c = Math.min(bars[i].c, 99.8); bars[i].h = Math.min(bars[i].h, 100.2); bars[i].l = Math.max(bars[i].l, 95.8) }
    return { side: 'long', timeframe: 'daily', bars, zones: [{ y0: 95.8, y1: 100.2, label: 'tight 5-week base', tone: 'range', from: 16, to: 40 }], marks: [{ i: 41, y: bars[41].h + 0.6, n: 1, tone: 'warn' }, { i: 42, y: bars[42].o, n: 2, tone: 'entry' }],
      lines: [{ y: 100.2, label: 'base high (pivot)', tone: 'level', to: 41, dashed: true }, { y: bars[42].o, label: 'buy', tone: 'entry', from: 42 }, { y: bars[42].o * 1.2, label: 'target +20%', tone: 'target', from: 42, dashed: true }, { y: bars[42].o * 0.92, label: 'stop −8%', tone: 'stop', from: 42, dashed: true }],
      segs: [], steps: ['A close above the base high on at least 1.4× normal volume (the tall volume bar).', 'Buy at the next open if it is not already 5% above the pivot.'] }
  },
  pead: () => {
    const c = path([[0, 96], [20, 99], [21, 106], [22, 107], [48, 114]], 9, 0.35)
    const bars = candles(c, 6, 0.6, (i) => (i === 21 ? 3.6 : i === 22 ? 2 : 1))
    bars[21].o = 103
    return { side: 'long', timeframe: 'daily', bars, zones: [], marks: [{ i: 21, y: bars[21].h + 0.8, n: 1, tone: 'warn' }, { i: 23, y: bars[23].o, n: 2, tone: 'entry' }, { i: 46, y: bars[46].h + 0.6, n: 3, tone: 'target' }],
      lines: [{ y: bars[23].o, label: 'buy', tone: 'entry', from: 23 }, { y: bars[23].o * 0.92, label: 'stop −8%', tone: 'stop', from: 23, dashed: true }],
      segs: [], steps: ['Earnings beat; the stock beats the market over two days on 1.5× volume.', 'Buy at the next open after the reaction.', 'Ride the drift for up to 60 sessions.'] }
  },
  cipher: () => {
    const c = path([[0, 104], [14, 96], [18, 98], [28, 94], [32, 96.5], [48, 102]], 13, 0.3)
    const bars = candles(c, 8)
    const wave = c.map((_, i) => 40 * Math.sin((i - 6) / 5.2) - (i < 20 ? 30 : 8) + (i > 30 ? 20 : 0))
    wave[15] = -72; wave[29] = -48
    return { side: 'long', timeframe: 'daily', bars, zones: [], marks: [{ i: 15, y: bars[15].l - 0.7, n: 1, tone: 'muted' }, { i: 29, y: bars[29].l - 0.7, n: 2, tone: 'warn' }, { i: 30, y: bars[30].o, n: 3, tone: 'entry' }],
      lines: [{ y: bars[30].o, label: 'buy', tone: 'entry', from: 30 }],
      segs: [{ pts: [[15, bars[15].l], [29, bars[29].l]], label: 'lower low in price', tone: 'warn' }],
      sub: { label: 'WaveTrend (daily)', values: wave, lo: -90, hi: 70, level: -53, levelLabel: 'oversold', dots: [{ i: 15, tone: 'target' }, { i: 29, tone: 'target' }] },
      steps: ['A first green dot deep in the oversold zone.', 'Price dips lower but the wave makes a higher low (bullish divergence), and a second green dot prints.', 'Buy at the next open (weekly and monthly waves must agree).'] }
  },
  range: () => {
    const c = path([[0, 118], [12, 100], [14, 96], [18, 103], [22, 96.5], [27, 103.5], [31, 96.8], [33, 97.2]], 17, 0.4)
    const bars = candles(c, 12, 0.6, (i) => (i > 12 && c[i] < 98.5 ? 2.2 : 1))
    const win = bars.slice(13)
    const lo = Math.min(...win.map((b) => b.l)), hi = Math.max(...win.map((b) => b.h))
    const third = (hi - lo) / 3
    return { side: 'long', timeframe: 'daily', bars, profile: profileOf(win, lo, hi), zones: [{ y0: lo, y1: lo + third, label: 'bottom third', tone: 'value', from: 13 }, { y0: hi - third, y1: hi, label: 'top third', tone: 'range', from: 13 }],
      marks: [{ i: 6, y: bars[6].h + 0.8, n: 1, tone: 'muted' }, { i: 33, y: bars[33].c, n: 2, tone: 'entry' }],
      lines: [{ y: lo + 0.5, label: 'volume floor', tone: 'level', from: 13, dashed: true }, { y: lo - 0.9, label: 'stop', tone: 'stop', from: 33, dashed: true }, { y: hi - 0.9, label: 'target: value-area high', tone: 'target', from: 33, dashed: true }],
      segs: [], steps: ['A drop of 15% or more, then a sideways range that bounces between its thirds.', 'A close in the bottom third, above the high-volume floor: buy at the next open. Sell half at the top of value, trail the rest.'] }
  },
  double7: () => {
    const c = path([[0, 90], [26, 103], [30, 104], [36, 99.5], [37, 99], [42, 104.5], [48, 105]], 19, 0.25)
    const bars = candles(c, 14)
    return { side: 'long', timeframe: 'daily', bars, zones: [{ y0: 99, y1: 104, label: 'last 7 sessions', tone: 'range', from: 30, to: 37 }],
      marks: [{ i: 37, y: bars[37].l - 0.6, n: 1, tone: 'warn' }, { i: 38, y: bars[38].o, n: 2, tone: 'entry' }, { i: 42, y: bars[42].h + 0.6, n: 3, tone: 'target' }],
      lines: [{ y: bars[38].o, label: 'buy', tone: 'entry', from: 38 }, { y: bars[38].o * 0.92, label: 'stop −8%', tone: 'stop', from: 38, dashed: true }],
      segs: [{ pts: sma(c, 20).map((v, i) => [i, v] as [number, number]).filter(([, v]) => isFinite(v)), label: 'long-term average', tone: 'level' }],
      steps: ['A 7-day closing low while the stock is above its 200-day average.', 'Buy at the next open.', 'Sell after a 7-day closing high (or after 7 days).'] }
  },
  high52: () => {
    const c = path([[0, 90], [12, 101], [20, 97], [30, 100.5], [38, 98], [42, 102.5], [48, 105]], 23, 0.3)
    const bars = candles(c, 15)
    const prior = Math.max(...c.slice(0, 41))
    return { side: 'long', timeframe: 'daily', bars, zones: [], marks: [{ i: 42, y: bars[42].h + 0.6, n: 1, tone: 'warn' }, { i: 43, y: bars[43].o, n: 2, tone: 'entry' }],
      lines: [{ y: prior, label: 'highest close of the prior year', tone: 'level', to: 42, dashed: true }, { y: bars[43].o, label: 'buy', tone: 'entry', from: 43 }, { y: bars[43].o * 0.92, label: 'stop −8%', tone: 'stop', from: 43, dashed: true }],
      segs: [], steps: ['A close above the highest close of the past year, with the market in an uptrend. (The intraday versions buy as soon as price trades above that line.)', 'Buy at the next open; hold up to about 6 months.'] }
  },
  wolfe: () => {
    const pts: [number, number][] = [[0, 104], [6, 96], [13, 102], [20, 94.5], [27, 99.5], [34, 92.5], [48, 101]]
    const c = path(pts, 29, 0.2)
    const bars = candles(c, 16, 0.4)
    const p = [[6, 96], [13, 102], [20, 94.5], [27, 99.5], [34, 92.5]]
    const line = (a: number[], b: number[], to: number): [number, number][] => [[a[0], a[1]], [to, a[1] + ((b[1] - a[1]) * (to - a[0])) / (b[0] - a[0])]]
    return { side: 'long', timeframe: 'daily', bars, zones: [], marks: p.map(([i, y], k) => ({ i, y: k % 2 ? y + 1.2 : y - 1.2, n: k + 1, tone: k === 4 ? 'entry' : 'muted' })) as ArtMark[],
      lines: [{ y: 92.5 - 0.6, label: 'stop', tone: 'stop', from: 34, dashed: true }],
      segs: [{ pts: line(p[0], p[2], 36), label: '1–3 line', tone: 'muted' }, { pts: line(p[1], p[3], 36), label: '2–4 line', tone: 'muted' }, { pts: line(p[0], p[3], 48), label: 'target: 1–4 line', tone: 'target' }],
      steps: ['Points 1 to 4 form a narrowing wedge.', 'Point 5 overshoots the 1–3 line: buy at the next open, aiming for the 1–4 line.'] }
  },
  ibs: () => {
    const c = path([[0, 92], [30, 102], [34, 101.4], [35, 100.6], [40, 103.5], [48, 104]], 31, 0.25)
    const bars = candles(c, 18)
    bars[35] = { o: 102.2, h: 102.6, l: 100.4, c: 100.6, v: 1.3 }
    bars[39] = { o: 102.4, h: 104, l: 102.2, c: 103.9, v: 1 }
    return { side: 'long', timeframe: 'daily', bars, zones: [], marks: [{ i: 35, y: bars[35].l - 0.6, n: 1, tone: 'warn' }, { i: 36, y: bars[36].o, n: 2, tone: 'entry' }, { i: 39, y: bars[39].h + 0.6, n: 3, tone: 'target' }],
      lines: [{ y: bars[36].o, label: 'buy', tone: 'entry', from: 36 }],
      segs: [], steps: ['A day that closes in the bottom fifth of its range (IBS under 0.2) in an uptrend.', 'Buy at the next open.', 'Sell after a day that closes in the top fifth (IBS above 0.8).'] }
  },
  turtle: () => {
    const c = path([[0, 100], [10, 106], [20, 99], [30, 105], [38, 101], [41, 107.5], [48, 112]], 37, 0.35)
    const bars = candles(c, 20)
    const hi55 = Math.max(...bars.slice(0, 41).map((b) => b.h)), lo20 = Math.min(...bars.slice(21, 44).map((b) => b.l))
    return { side: 'long', timeframe: 'daily', bars, zones: [], marks: [{ i: 41, y: bars[41].h + 0.6, n: 1, tone: 'warn' }, { i: 42, y: bars[42].o, n: 2, tone: 'entry' }],
      lines: [{ y: hi55, label: '55-day high', tone: 'level', to: 41, dashed: true }, { y: bars[42].o, label: 'buy', tone: 'entry', from: 42 }, { y: lo20, label: 'exit: 20-day low', tone: 'stop', from: 42, dashed: true }],
      segs: [], steps: ['A close above the highest high of the last 55 days (the live version buys during the day).', 'Buy, and hold until a close below the 20-day low.'] }
  },
  rsline: () => {
    const c = path([[0, 95], [20, 100], [34, 99], [44, 103], [48, 104]], 41, 0.3)
    const bars = candles(c, 21)
    const rs = c.map((x, i) => 50 + i * 0.6 + (x - 100) * 1.5)
    rs[44] = Math.max(...rs.slice(0, 44)) + 2
    return { side: 'long', timeframe: 'daily', bars, zones: [], marks: [{ i: 44, y: bars[44].h + 0.6, n: 1, tone: 'warn' }, { i: 45, y: bars[45].o, n: 2, tone: 'entry' }],
      lines: [{ y: bars[45].o, label: 'buy', tone: 'entry', from: 45 }],
      segs: [], sub: { label: 'RS line (stock ÷ S&P 500)', values: rs, lo: Math.min(...rs) - 2, hi: Math.max(...rs) + 2, level: Math.max(...rs.slice(0, 44)), levelLabel: '1-year high', dots: [{ i: 44, tone: 'target' }] },
      steps: ['The stock\'s strength against the S&P 500 reaches a one-year high.', 'Buy at the next open; sell after a close below the 50-day average.'] }
  },
  valueLong: () => valueArt('long'),
  valueShort: () => valueArt('short'),
  shelfShort: () => shelfArt('short'),
  shelfLong: () => shelfArt('long'),
  channel: () => {
    // ALAB's channel since Nov 5, 2026 (the real levels; the candles are an illustration): swings between ~175 and ~240
    const c = path([[0, 250], [4, 179], [9, 236], [15, 178], [20, 221], [25, 172], [30, 230], [36, 176], [41, 208], [44, 194], [49, 226]], 61, 1.6)
    const bars = candles(c, 37, 3.2)
    return { side: 'long', timeframe: 'daily', bars, zones: [{ y0: 175, y1: 240, label: 'channel 175–240 (since Nov 5)', tone: 'range', from: 3 }],
      marks: [{ i: 41, y: 205, n: 1, tone: 'entry' }, { i: 44, y: 195, n: 2, tone: 'entry' }, { i: 46, y: 212, n: 3, tone: 'target' }],
      lines: [
        { y: 250, label: 'S4 250: sell the rest', tone: 'target', from: 38, dashed: true }, { y: 240, label: 'S3 240', tone: 'target', from: 38, dashed: true },
        { y: 229, label: 'S2 229', tone: 'target', from: 38, dashed: true }, { y: 218, label: 'S1 218', tone: 'target', from: 38, dashed: true },
        { y: 207.5, label: 'midline 207.5', tone: 'level', from: 3, to: 37, dashed: true },
        { y: 205, label: 'B1 205', tone: 'entry', from: 38, dashed: true }, { y: 195, label: 'B2 195', tone: 'entry', from: 38, dashed: true },
        { y: 185, label: 'B3 185', tone: 'entry', from: 38, dashed: true }, { y: 175, label: 'B4 175 (a close under = stop adding, hold)', tone: 'entry', from: 38, dashed: true },
      ],
      segs: [], steps: ['ALAB swings between about 175 and 240 (lows Nov 5, Nov 20, Dec 11; highs Nov 11, Nov 19, Dec 1).', 'Daily layer: dips buy at 205, 195, 185 and 175. A close under 175 stops all buying; the shares are held (no stop).', 'Rallies sell in steps at 218, 229 and 240; 250 sells the rest. Then the ladder resets.', 'Inside each day, a second ladder of small 4-hour trades (buys at 210, 200, 190, 180; each sells about 4.5% higher).'] }
  },
  session: () => {
    const c = path([[0, 100], [12, 101.2], [16, 99.8], [28, 100.6], [34, 98.6], [38, 98.9], [40, 99.9], [48, 101.2]], 43, 0.15)
    const bars = candles(c, 22, 0.25)
    const aHi = Math.max(...bars.slice(0, 16).map((b) => b.h)), aLo = Math.min(...bars.slice(0, 16).map((b) => b.l)), lLo = Math.min(...bars.slice(16, 39).map((b) => b.l))
    return { side: 'long', timeframe: '15 min', bars, zones: [{ y0: aLo, y1: aHi, label: 'Asia range', tone: 'range', from: 0, to: 16 }],
      marks: [{ i: 34, y: bars[34].l - 0.25, n: 1, tone: 'warn' }, { i: 40, y: bars[40].c, n: 2, tone: 'entry' }],
      lines: [{ y: aHi, label: 'target: Asia high', tone: 'target', from: 40, dashed: true }, { y: lLo, label: 'stop: London low', tone: 'stop', from: 40, dashed: true }, { y: aLo, label: 'Asia low', tone: 'level', to: 48, dashed: true }],
      segs: [], steps: ['London sweeps below the Asia low (but not above the Asia high).', 'A New York bar closes back above the Asia low by 11:00 CT: buy, flat by the close.'] }
  },
}

function valueArt(side: 'long' | 'short'): Omit<ArtSpec, 'key'> {
  // long: value area 100..105 with the busiest price near 103; a thin dip under 100, then a close back inside at 99.6.
  // short: the mirror around 100. Entry to target is about 1.8x the entry to stop (the rule needs at least 1:1).
  const m = (p: number) => (side === 'long' ? p : 200 - p)
  const pts: [number, number][] = [[0, 101], [8, 104], [14, 102.6], [22, 104.2], [30, 102.8], [38, 103.4], [40, 101.2], [41, 98.6], [42, 98.2], [43, 98.5], [44, 99.6], [52, 103]]
  const c = path(pts.map(([i, p]) => [i, m(p)] as [number, number]), 47, 0.25)
  const bars = candles(c, 24, 0.45, (i) => (i >= 41 && i <= 43 ? 0.55 : i <= 40 && Math.abs(c[i] - m(103)) < 1 ? 1.6 : 1))
  const lo = Math.min(...bars.map((b) => b.l)), hi = Math.max(...bars.map((b) => b.h))
  const prof = profileOf(bars.slice(0, 41), lo, hi)
  const step = (hi - lo) / 24
  const pocY = lo + (prof.indexOf(Math.max(...prof)) + 0.5) * step
  const val = m(100)
  const push = side === 'long' ? Math.min(...bars.slice(41, 44).map((b) => b.l)) : Math.max(...bars.slice(41, 44).map((b) => b.h))
  const stop = side === 'long' ? push - 0.4 : push + 0.4
  const below = side === 'long' ? -1 : 1 // put the target mark on the far side of its line, away from the label
  return { side, timeframe: 'daily', bars, profile: prof,
    zones: [
      { y0: val, y1: m(105), label: 'value area (70% of volume)', tone: 'value', to: 40 },
      { y0: m(96.8), y1: val, label: 'thin: little ever traded here', tone: 'thin', from: 40, to: 46 },
    ],
    marks: [
      { i: 42, y: side === 'long' ? bars[42].l - 0.7 : bars[42].h + 0.7, n: 1, tone: 'warn' },
      { i: 44, y: side === 'long' ? bars[44].l - 0.7 : bars[44].h + 0.7, n: 2, tone: 'entry' },
      { i: 49, y: pocY + below * 0.9, n: 3, tone: 'target' },
    ],
    lines: [
      { y: pocY, label: 'target: busiest price (POC)', tone: 'target', from: 44, dashed: true },
      { y: bars[44].c, label: side === 'long' ? 'buy' : 'sell short', tone: 'entry', from: 44, to: 47 },
      { y: stop, label: 'stop', tone: 'stop', from: 44, dashed: true },
    ],
    segs: [],
    steps: side === 'long'
      ? ['Price dips below the value area on thin volume (little was ever traded down there).', 'The next close is back inside value: buy at the next open.', 'Target the busiest price; stop just under the dip\'s low; 10-day limit.']
      : ['Price pushes above the value area on thin volume.', 'The next close is back inside value: sell short at the next open.', 'Target the busiest price below; stop just above the push high; 10-day limit.'] }
}

function shelfArt(side: 'long' | 'short'): Omit<ArtSpec, 'key'> {
  const shortPath: [number, number][] = [[0, 96], [10, 96.4], [13, 101], [15, 104], [26, 104.3], [30, 108], [33, 105], [42, 104.4], [44, 101], [48, 98.5]]
  const longPath: [number, number][] = [[0, 96], [10, 96.4], [13, 101], [15, 104], [26, 104.3], [30, 108], [34, 99], [40, 96.2], [43, 97.8], [48, 101.8]]
  const c = path(side === 'short' ? shortPath : longPath, 53, 0.25)
  const bars = candles(c, 26, 0.45, (i) => ((i <= 10 || (i >= 15 && i <= 26)) ? 1.5 : 0.5))
  for (let i = 0; i <= 10; i++) { bars[i].c = 96 + (bars[i].c - 96) * 0.3; bars[i].h = Math.min(bars[i].h, 97); bars[i].l = Math.max(bars[i].l, 95.2) }
  for (let i = 15; i <= 26; i++) { bars[i].c = 104.2 + (bars[i].c - 104.2) * 0.3; bars[i].h = Math.min(bars[i].h, 105); bars[i].l = Math.max(bars[i].l, 103.4) }
  const lo = Math.min(...bars.map((b) => b.l)), hi = Math.max(...bars.map((b) => b.h))
  const prof = profileOf(bars.slice(0, 41), lo, hi)
  const trig = side === 'short' ? 44 : 43
  return { side, timeframe: 'daily', bars, profile: prof,
    zones: [{ y0: 95.2, y1: 97, label: 'lower shelf (formed first)', tone: 'shelf' }, { y0: 103.4, y1: 105, label: 'upper shelf', tone: 'shelf' }, { y0: 97, y1: 103.4, label: 'thin gap', tone: 'thin', from: 27 }],
    marks: side === 'short'
      ? [{ i: 13, y: bars[13].h + 0.6, n: 1, tone: 'muted' }, { i: 30, y: bars[30].h + 0.6, n: 2, tone: 'muted' }, { i: trig, y: bars[trig].c, n: 3, tone: 'entry' }]
      : [{ i: 13, y: bars[13].h + 0.6, n: 1, tone: 'muted' }, { i: 40, y: bars[40].l - 0.6, n: 2, tone: 'muted' }, { i: trig, y: bars[trig].c, n: 3, tone: 'entry' }],
    lines: side === 'short'
      ? [{ y: 96.1, label: 'target: lower shelf', tone: 'target', from: trig, dashed: true }, { y: Math.max(...bars.slice(trig - 3, trig).map((b) => b.h)) + 0.5, label: 'stop', tone: 'stop', from: trig, dashed: true }]
      : [{ y: 104.2, label: 'target: upper shelf', tone: 'target', from: trig, dashed: true }, { y: Math.min(...bars.slice(trig - 3, trig).map((b) => b.l)) - 0.5, label: 'stop', tone: 'stop', from: trig, dashed: true }],
    segs: [],
    steps: side === 'short'
      ? ['A lower shelf forms, price rises and an upper shelf forms.', 'Price goes higher, then comes back to the upper shelf.', 'A close below the upper shelf into the thin gap: sell short, aiming for the lower shelf.']
      : ['The same two shelves form.', 'Price falls back to the lower shelf.', 'A close back up out of the lower shelf into the gap: buy, aiming for the upper shelf.'] }
}

/** After a generator shapes its candles, keep each one valid: the high and low wrap the open and close. */
function tidy(bars: ArtBar[]): ArtBar[] {
  return bars.map((b) => ({ ...b, h: Math.max(b.h, b.o, b.c), l: Math.min(b.l, b.o, b.c) }))
}

export function artFor(key: ArtKey): ArtSpec {
  const a = ART[key]()
  return { key, ...a, bars: tidy(a.bars) }
}
export const ART_KEYS = Object.keys(ART) as ArtKey[]
