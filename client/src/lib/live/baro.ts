/**
 * Market barometer for the Live wall (display only). Built from the market journal (`GET /api/lquid/journal`), which
 * is record only: nothing here feeds a strategy, an order or an account. Values are the stored journal numbers; a
 * metric the journal does not have is left out, never filled in.
 */
type M = { v: number | null; chg?: number | null; prev?: number | null; asOf?: string | null }
export interface BaroDay { date: string; m?: Record<string, M | undefined>; fng?: { v: number; label: string; asOf?: string } | null; halving?: { daysToNext?: number; daysToEntry?: number; phase?: string } | null }
export interface BaroList { days?: BaroDay[]; extremes?: { id: string; v: number; d: string }[] }
export interface BaroStat { v: number; chg: number | null; prev: number | null; asOf: string | null }
export interface Baro {
  key: string
  vix: (BaroStat & { zone: string }) | null
  fng: { v: number; label: string; asOf: string | null } | null
  spx: BaroStat | null
  ndx: BaroStat | null
  tnx: BaroStat | null
  btc: (BaroStat & { fromHigh: number | null }) | null
  halving: { daysToNext: number; daysToEntry: number | null } | null
  stocksAsOf: string | null
  cryptoAsOf: string | null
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
    spx, ndx: pick(days, 'NDX'), tnx: pick(days, 'TNX'),
    btc: btc ? { ...btc, fromHigh: typeof hi === 'number' && hi > 0 ? btc.v / hi - 1 : null } : null,
    halving: h ? { daysToNext: h.daysToNext!, daysToEntry: typeof h.daysToEntry === 'number' && h.daysToEntry >= 0 ? h.daysToEntry : null } : null,
    stocksAsOf: spx?.asOf ?? vix?.asOf ?? null,
    cryptoAsOf: btc?.asOf ?? f?.date ?? null,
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
