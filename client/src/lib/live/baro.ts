/**
 * Market barometer for the Live wall (display only). Built from the market journal (`GET /api/lquid/journal`), which
 * is record only: nothing here feeds a strategy, an order or an account. Values are the stored journal numbers; a
 * metric the journal does not have is left out, never filled in.
 */
type M = { v: number | null; chg?: number | null; prev?: number | null; asOf?: string | null }
export interface BaroDay { date: string; m?: Record<string, M | undefined>; fng?: { v: number; label: string; asOf?: string } | null; halving?: { daysToNext?: number; daysToEntry?: number; phase?: string } | null }
export interface BaroTrendPt { d: string; vix?: number | null; fng?: number | null }
export interface BaroList { days?: BaroDay[]; extremes?: { id: string; v: number; d: string }[]; trend?: BaroTrendPt[] }
export interface BaroStat { v: number; chg: number | null; prev: number | null; asOf: string | null }
export interface Baro {
  key: string
  vix: (BaroStat & { zone: string }) | null
  fng: { v: number; label: string; asOf: string | null } | null
  spx: BaroStat | null
  ndx: BaroStat | null
  tnx: BaroStat | null
  /** Dow, dollar index and ether (journal values; for the wall's market and crypto panels) */
  dji?: BaroStat | null
  dxy?: BaroStat | null
  eth?: BaroStat | null
  btc: (BaroStat & { fromHigh: number | null }) | null
  halving: { daysToNext: number; daysToEntry: number | null } | null
  stocksAsOf: string | null
  cryptoAsOf: string | null
  /** last stored values, oldest first (VIX: market days only; F&G: one per day), for the mini trails under the dials */
  vixTrail: number[]
  fngTrail: number[]
  /** days in a row (newest back) the crypto F&G has read 25 or below (Extreme Fear); 0 when not in it */
  fearStreak: number
}

/** The newest day that has the metric with a day change; else the newest day that has a value at all. */
export function pick(days: BaroDay[], key: string): BaroStat | null {
  const ok = (x?: M) => !!x && typeof x.v === 'number' && isFinite(x.v)
  const withChg = days.find((d) => ok(d.m?.[key]) && typeof d.m![key]!.chg === 'number')
  const any = withChg ?? days.find((d) => ok(d.m?.[key]))
  const x = any?.m?.[key]
  if (!any || !x) return null
  return { v: x.v as number, chg: typeof x.chg === 'number' ? x.chg : null, prev: typeof x.prev === 'number' ? x.prev : null, asOf: x.asOf ?? any.date }
}
/** VIX bands used for the gauge label (a common reading of the index; display only). */
export const vixZone = (v: number) => (v < 15 ? 'Calm' : v < 20 ? 'Normal' : v < 30 ? 'Elevated' : 'High stress')

const fin = (x: unknown): x is number => typeof x === 'number' && isFinite(x)
const weekday = (d: string) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6 }
/** Mini trails from the journal trend series (stored values only; gaps are skipped, never filled). */
export function trails(trend: BaroTrendPt[] | undefined, n = 14) {
  const t = (trend ?? []).filter((x) => x && typeof x.d === 'string')
  const vixTrail = t.filter((x) => weekday(x.d) && fin(x.vix)).map((x) => x.vix as number).slice(-n)
  const fngTrail = t.filter((x) => fin(x.fng)).map((x) => x.fng as number).slice(-n)
  let fearStreak = 0
  for (let i = t.length - 1; i >= 0; i--) { const f = t[i].fng; if (!fin(f)) continue; if (f <= 25) fearStreak++; else break }
  return { vixTrail, fngTrail, fearStreak }
}
/** SVG polyline points for a trail in a w x h box (min..max scaled; a flat trail sits in the middle). */
export function sparkPts(vals: number[], w = 100, h = 18, pad = 2) {
  if (vals.length < 2) return ''
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo
  return vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(span ? pad + (1 - (v - lo) / span) * (h - 2 * pad) : h / 2).toFixed(1)}`).join(' ')
}

export function buildBaro(list: BaroList | null | undefined): Baro | null {
  const days = (list?.days ?? []).filter((d) => d && typeof d.date === 'string')
  if (!days.length) return null
  const vix = pick(days, 'VIX'), btc = pick(days, 'BTC'), f = days.find((d) => d.fng && typeof d.fng.v === 'number')
  const hi = list?.extremes?.find((e) => e.id === 'btc_hi')?.v
  const h = days.find((d) => d.halving && typeof d.halving.daysToNext === 'number')?.halving
  const spx = pick(days, 'SPX')
  const b: Baro = {
    key: days[0].date,
    vix: vix ? { ...vix, zone: vixZone(vix.v) } : null,
    fng: f ? { v: f.fng!.v, label: f.fng!.label, asOf: f.fng!.asOf ?? f.date } : null,
    spx, ndx: pick(days, 'NDX'), tnx: pick(days, 'TNX'), dji: pick(days, 'DJI'), dxy: pick(days, 'DXY'), eth: pick(days, 'ETH'),
    btc: btc ? { ...btc, fromHigh: typeof hi === 'number' && hi > 0 ? btc.v / hi - 1 : null } : null,
    halving: h ? { daysToNext: h.daysToNext!, daysToEntry: typeof h.daysToEntry === 'number' && h.daysToEntry >= 0 ? h.daysToEntry : null } : null,
    stocksAsOf: spx?.asOf ?? vix?.asOf ?? null,
    cryptoAsOf: btc?.asOf ?? f?.date ?? null,
    ...trails(list?.trend),
  }
  return b.vix || b.fng || b.btc || b.spx ? b : null
}

/* ---- gauge geometry: a half dial, centre (60, 60), radius 48; t = 0 left, 1 right ---- */
const C = 60, R = 48
export const frac = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
const pt = (t: number) => { const a = Math.PI * (1 - t); return [C + R * Math.cos(a), C - R * Math.sin(a)] }
/** SVG path of the arc from t0 to t1 (clockwise over the top). */
export function arc(t0: number, t1: number) { const [x0, y0] = pt(t0), [x1, y1] = pt(t1); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}` }
/** Needle rotation in degrees (−90 = pointing left, 0 = up, 90 = right). */
export const needleDeg = (t: number) => -90 + 180 * Math.min(1, Math.max(0, t))
/** Gauge bands: VIX 10..45, crypto Fear & Greed 0..100 (alternative.me's own bands). */
export const VIX_RANGE = [10, 45] as const
export const VIX_BANDS = [{ to: 15, tone: 'calm' }, { to: 20, tone: 'mid' }, { to: 30, tone: 'warn' }, { to: 45, tone: 'hot' }]
export const FNG_BANDS = [{ to: 25, tone: 'hot' }, { to: 45, tone: 'warn' }, { to: 55, tone: 'mid' }, { to: 75, tone: 'calm' }, { to: 100, tone: 'calm2' }]
export function bands(list: { to: number; tone: string }[], lo: number, hi: number) {
  let from = lo
  return list.map((b) => { const d = { d: arc(frac(from, lo, hi) + 0.006, frac(b.to, lo, hi) - 0.006), tone: b.tone }; from = b.to; return d })
}
