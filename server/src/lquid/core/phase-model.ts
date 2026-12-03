import { Bar } from './types';
import { IndicatorSet, sma } from './indicators';
import { resampleAt, tfState, dailyOf } from './cipher';
import { visits } from './range';
import { volumeShelf } from './shelf';

/**
 * DRAFT phase model (docs/LQUID-PHASE-MODEL-SPEC.md). Display / record-only context: no strategy reads it.
 * Fixed rules on completed daily bars (weekly = resampled from daily, current week partial). Not tuned.
 */
export const PHASE_PARAMS = Object.freeze({
  pivotSide: 5, // a swing high/low needs 5 lower highs / higher lows on each side (confirmed 5 sessions later)
  pivotLookback: 120,
  slopeBars: 20,
  peakLookback: 250,
  /** volume-profile anchor for the shelf check: 'lookback' (min(full history, 3 years), default), 'peak' (250-session high) or 'recent' (last 60 sessions) */
  shelfAnchor: 'lookback',
  topZone: 0.2, // TOPPING only within 20% of the 250-session high
  declineMin: 0.2, // BASING / RECOVERY need the close ≥ 20% below the 250-session high
  priorAdvance: 0.3, // "big uptrend": the peak was ≥ 30% above the lowest low of the 120 sessions before it
  rangeBars: 20,
  maxRangeAtr: 8,
  minVisits: 2,
  recoveryLookback: 30, // EARLY_RECOVERY needs a BASING_ON_SHELF read within the previous 30 sessions
  channelSide: 3, // short-term channel pivots: 3 bars each side
  channelLookback: 40,
  advanceLookback: 120, // "big uptrend" measured from the lowest low of this many bars before the peak
});
export type PhaseParams = { [K in keyof typeof PHASE_PARAMS]: (typeof PHASE_PARAMS)[K] extends string ? string : number };
export type StockPhase = 'UPTREND' | 'TOPPING' | 'DOWNTREND' | 'BASING_ON_SHELF' | 'EARLY_RECOVERY' | 'UNCLEAR';
export interface PhaseCheck { id: string; label: string; pass: boolean; value: string }
export interface PhaseModelRead { phase: StockPhase; date: string; checks: Record<string, PhaseCheck>; why: string[]; pivots: Pivots; channel: Channel | null }
export interface Pivot { i: number; d: string; price: number }
export interface Pivots { highs: Pivot[]; lows: Pivot[] }

const f = (x: number, d = 2) => (isFinite(x) ? x.toFixed(d) : 'n/a');
const p = (x: number) => (isFinite(x) ? `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%` : 'n/a');

/** Confirmed swing pivots up to bar i (a pivot at k needs k + side ≤ i). Ties: the first bar wins. */
export function swingPivots(bars: Bar[], i: number, side: number = PHASE_PARAMS.pivotSide, lookback: number = PHASE_PARAMS.pivotLookback): Pivots {
  const highs: Pivot[] = [], lows: Pivot[] = [];
  for (let k = Math.max(side, i - lookback); k <= i - side; k++) {
    let hi = true, lo = true;
    for (let j = k - side; j <= k + side; j++) {
      if (j === k) continue;
      if (j < k ? bars[j].h >= bars[k].h : bars[j].h > bars[k].h) hi = false;
      if (j < k ? bars[j].l <= bars[k].l : bars[j].l < bars[k].l) lo = false;
    }
    if (hi) highs.push({ i: k, d: bars[k].d, price: bars[k].h });
    if (lo) lows.push({ i: k, d: bars[k].d, price: bars[k].l });
  }
  return { highs, lows };
}

export interface Channel { upper: { from: Pivot; to: Pivot; atI: number; perDay: number }; lower: { from: Pivot; to: Pivot; atI: number; perDay: number }; slope: 'rising' | 'falling' | 'flat' | 'converging' | 'diverging'; date: string }
/** Trend channel from the last two confirmed swing highs (upper line) and last two swing lows (lower line), extended to bar i. Display only. */
export function trendChannel(bars: Bar[], i: number, pv: Pivots, atr: number): Channel | null {
  const H = pv.highs.slice(-2), L = pv.lows.slice(-2);
  if (H.length < 2 || L.length < 2) return null;
  const line = (a: Pivot, b: Pivot) => { const perDay = (b.price - a.price) / (b.i - a.i); return { from: a, to: b, perDay, atI: b.price + perDay * (i - b.i) }; };
  const upper = line(H[0], H[1]), lower = line(L[0], L[1]);
  if (!(upper.atI > lower.atI)) return null; // crossed lines are not a channel
  const flat = 0.1 * atr; // less than 0.1 ATR per day counts as flat
  const dir = (x: number) => (Math.abs(x) < flat ? 0 : Math.sign(x));
  const u = dir(upper.perDay), l = dir(lower.perDay);
  const slope = u === l ? (u > 0 ? 'rising' : u < 0 ? 'falling' : 'flat') : u < l ? 'converging' : 'diverging';
  return { upper, lower, slope, date: bars[i].d };
}

const POS_TEXT: Record<string, string> = { above: 'above the zone', at_top_edge: 'at the top edge', inside: 'inside the zone', at_bottom_edge: 'at the bottom edge', below: 'below the zone', no_zone: 'no heavy zone' };
function shelfText(shelf: ReturnType<typeof volumeShelf>): string {
  const z = shelf.zones.lookback, f = (x: number) => x.toFixed(2);
  if (!z) return 'n/a (too little history)';
  const alt = (k: 'peak' | 'recent') => (shelf[k] ? `${f(shelf[k]!.closeRelVolume)}×` : 'n/a');
  if (!z.ref) return `${z.position} · alt: since peak ${alt('peak')}, last 60 ${alt('recent')}`;
  return `${z.ref.bottom.toFixed(0)}–${z.ref.top.toFixed(0)} zone (${z.lookbackYears.toFixed(1)}y${z.confident ? '' : ', low confidence'}), ${POS_TEXT[z.position]}${z.resistanceFromAbove ? ' from above (resistance on the way down)' : ''} · alt: since peak ${alt('peak')}, last 60 ${alt('recent')}`;
}

/** The three BASING_ON_SHELF facts at bar i (used for the phase and for the "based recently" test). */
function basingAt(bars: Bar[], ind: IndicatorSet, i: number, P: PhaseParams) {
  let pk = Math.max(0, i - P.peakLookback + 1);
  for (let k = pk; k <= i; k++) if (bars[k].h > bars[pk].h) pk = k;
  const dd = bars[i].c / bars[pk].h - 1;
  const win = bars.slice(Math.max(0, i - P.rangeBars + 1), i + 1);
  const RL = Math.min(...win.map((x) => x.l)), RH = Math.max(...win.map((x) => x.h)), W = RH - RL;
  const widthAtr = W / ind.atr14[i];
  const lowV = visits(win.map((x) => x.c <= RL + W / 3)), highV = visits(win.map((x) => x.c >= RL + (2 * W) / 3));
  const sideways = widthAtr <= P.maxRangeAtr && lowV >= P.minVisits && highV >= P.minVisits;
  const slope50 = i >= P.slopeBars ? ind.sma50[i] / ind.sma50[i - P.slopeBars] - 1 : NaN;
  const afterDecline = !(slope50 > 0) || bars[i].c < ind.sma200[i];
  const shelf = volumeShelf(bars, i, ind.atr14[i]);
  const zr = shelf.zones[P.shelfAnchor as 'lookback' | 'peak' | 'recent'];
  const onShelf = !!zr?.onZone;
  return { pk, dd, RL, RH, widthAtr, lowV, highV, sideways, afterDecline, shelf, onShelf, basing: dd <= -P.declineMin && afterDecline && sideways && onShelf };
}

/** Phase at bar i. `ind` = computeIndicators(bars). */
export type BasingMemo = Map<number, ReturnType<typeof basingAt>>;
export function phaseModel(bars: Bar[], ind: IndicatorSet, i = bars.length - 1, P: PhaseParams = PHASE_PARAMS, memo?: BasingMemo): PhaseModelRead {
  const basing = (k: number) => {
    if (!memo) return basingAt(bars, ind, k, P);
    let v = memo.get(k);
    if (!v) memo.set(k, (v = basingAt(bars, ind, k, P)));
    return v;
  };
  const b = bars[i];
  const c = b.c, s50 = ind.sma50[i], s200 = ind.sma200[i];
  const slope50 = i >= P.slopeBars ? s50 / ind.sma50[i - P.slopeBars] - 1 : NaN;
  const pv = swingPivots(bars, i, P.pivotSide, P.pivotLookback);
  const [h1, h2] = pv.highs.slice(-2), [l1, l2] = pv.lows.slice(-2);
  const higherHigh = !!(h1 && h2 && h2.price > h1.price), lowerHigh = !!(h1 && h2 && h2.price < h1.price);
  const higherLow = !!(l1 && l2 && l2.price > l1.price), lowerLow = !!(l1 && l2 && l2.price < l1.price);
  const B = basing(i);
  const { pk, dd, RL, RH, widthAtr, lowV, highV, sideways, shelf, onShelf } = B;
  const peak = bars[pk].h;
  let lowBefore = Infinity;
  for (let k = Math.max(0, pk - P.advanceLookback); k < pk; k++) lowBefore = Math.min(lowBefore, bars[k].l);
  const advance = isFinite(lowBefore) ? peak / lowBefore - 1 : NaN;
  let basedRecently = '';
  for (let k = i - 1; k >= Math.max(P.peakLookback > i ? 0 : 1, i - P.recoveryLookback) && !basedRecently; k--) if (basing(k).basing) basedRecently = bars[k].d;
  // cipher state
  const wk = tfState(resampleAt(bars, i, 'week'));
  const D = dailyOf(bars).w;
  const dailyUp = D.wt1[i] > D.wt2[i];
  const lastHigh = h2 ?? h1;
  const aboveLastSwingHigh = !!lastHigh && lastHigh.i > pk && c > lastHigh.price;

  const C = (id: string, label: string, pass: boolean, value: string): PhaseCheck => ({ id, label, pass, value });
  const checks: Record<string, PhaseCheck> = {
    stack: C('stack', 'Close > 50-day > 200-day', c > s50 && s50 > s200, `${f(c)} / ${f(s50)} / ${f(s200)}`),
    belowS50: C('belowS50', 'Close below the 50-day', c < s50, `${f(c)} vs ${f(s50)}`),
    belowS200: C('belowS200', 'Close below the 200-day', c < s200, `${f(c)} vs ${f(s200)}`),
    slope50: C('slope50', '50-day rising over 20 sessions', slope50 > 0, p(slope50)),
    structureUp: C('structureUp', 'Swing structure up (higher high or higher low)', higherHigh || higherLow, `highs ${pv.highs.slice(-2).map((x) => f(x.price)).join('→') || 'n/a'} · lows ${pv.lows.slice(-2).map((x) => f(x.price)).join('→') || 'n/a'}`),
    structureDown: C('structureDown', 'Swing structure down (lower high and lower low)', lowerHigh && lowerLow, `${lowerHigh ? 'lower high' : 'no lower high'} · ${lowerLow ? 'lower low' : 'no lower low'}`),
    nearPeak: C('nearPeak', `Within ${P.topZone * 100}% of the 250-session high`, dd > -P.topZone, `${p(dd)} from ${f(peak)} (${bars[pk].d})`),
    declined: C('declined', `At least ${P.declineMin * 100}% below the 250-session high`, dd <= -P.declineMin, p(dd)),
    priorAdvance: C('priorAdvance', `Big uptrend before the peak (≥ ${P.priorAdvance * 100}% from the prior 120-session low)`, advance >= P.priorAdvance, p(advance)),
    afterDecline: C('afterDecline', 'After a decline: 50-day not rising, or close below the 200-day', B.afterDecline, `50-day ${p(slope50)} over 20 sessions`),
    sideways: C('sideways', `Sideways: 20-session range ≤ ${P.maxRangeAtr}× ATR with ≥ ${P.minVisits} visits to both outer thirds`, sideways, `${f(widthAtr, 1)}× ATR · low ${lowV} · high ${highV} · ${f(RL)}–${f(RH)}`),
    shelf: C('shelf', 'Close is inside the heavy volume zone or within 0.5 ATR of its top edge (lookback profile: min(full history, 3 years); bins ≥ 1.25× average)', onShelf, shelfText(shelf)),
    weeklyCipher: C('weeklyCipher', 'Weekly WaveTrend not bearish', wk.notBearish, `wt1 ${f(wk.wt1, 1)} / wt2 ${f(wk.wt2, 1)}`),
    dailyCipher: C('dailyCipher', 'Daily WaveTrend wt1 above wt2', dailyUp, `wt1 ${f(D.wt1[i], 1)} / wt2 ${f(D.wt2[i], 1)}`),
    basedRecently: C('basedRecently', `Was BASING_ON_SHELF within the previous ${P.recoveryLookback} sessions`, !!basedRecently, basedRecently || 'no'),
    breakout: C('breakout', 'Close above the last swing high made after the peak (confirmation)', aboveLastSwingHigh, lastHigh ? `${f(c)} vs ${f(lastHigh.price)} (${lastHigh.d})` : 'no swing high yet'),
  };
  const ok = (k: string) => checks[k].pass;
  let phase: StockPhase = 'UNCLEAR';
  const why: string[] = [];
  // order matters: the first matching phase wins
  if (ok('declined') && ok('priorAdvance') && ok('basedRecently') && ok('breakout') && ok('weeklyCipher') && ok('dailyCipher')) {
    phase = 'EARLY_RECOVERY'; why.push('based on a shelf after a big advance and decline, now closed above the last swing high with weekly and daily WaveTrend turned up');
  } else if (ok('declined') && ok('afterDecline') && ok('sideways') && ok('shelf')) {
    phase = 'BASING_ON_SHELF'; why.push('well below the high after a decline, trading sideways, on a volume shelf');
  } else if (ok('stack') && ok('slope50') && !ok('structureDown')) {
    phase = 'UPTREND'; why.push('close above a rising 50-day that is above the 200-day, no lower-high/lower-low structure');
  } else if (ok('nearPeak') && s50 > s200 && (ok('belowS50') || ok('structureDown') || !ok('weeklyCipher'))) {
    phase = 'TOPPING'; why.push('still near the high with the 50-day above the 200-day, but momentum or structure has turned');
  } else if (ok('belowS50') && !ok('slope50') && (ok('structureDown') || ok('belowS200') || ok('declined'))) {
    phase = 'DOWNTREND'; why.push('below a falling 50-day, with lower highs/lows or below the 200-day or well off the high');
  } else why.push('no phase rule matched cleanly');
  return { phase, date: b.d, checks, why, pivots: pv, channel: trendChannel(bars, i, swingPivots(bars, i, P.channelSide, P.channelLookback), ind.atr14[i]) };
}

// ---------------- market arrows ----------------
export type Arrow = 'up' | 'down' | 'neutral' | 'n/a';
export interface ArrowRead { id: string; label: string; arrow: Arrow; value: string; source: string }
export function trendArrow(bars: Bar[]): { arrow: Arrow; value: string } {
  if (bars.length < 200) return { arrow: 'n/a', value: `only ${bars.length} bars` };
  const c = bars.map((x) => x.c);
  const i = c.length - 1, s50 = sma(c, 50)[i], s200 = sma(c, 200)[i];
  const arrow: Arrow = c[i] > s50 && s50 > s200 ? 'up' : c[i] < s200 && s50 < s200 ? 'down' : 'neutral';
  return { arrow, value: `${c[i].toFixed(2)} · 50d ${s50.toFixed(2)} · 200d ${s200.toFixed(2)} (${bars[i].d})` };
}
export function vixArrow(bars: Bar[]): { arrow: Arrow; value: string } {
  if (bars.length < 50) return { arrow: 'n/a', value: 'no VIX data' };
  const c = bars.map((x) => x.c), i = c.length - 1, s50 = sma(c, 50)[i];
  const arrow: Arrow = c[i] < 20 && c[i] <= s50 ? 'up' : c[i] > 30 || c[i] > s50 * 1.2 ? 'down' : 'neutral';
  return { arrow, value: `${c[i].toFixed(2)} · 50d ${s50.toFixed(2)} (${bars[i].d})` };
}
export function breadthArrow(rows: any[]): { arrow: Arrow; value: string; above200: number | null } {
  const xs = rows.filter((r) => typeof r.aboveSma200 === 'boolean');
  if (!xs.length) return { arrow: 'n/a', value: 'no scan', above200: null };
  const share = xs.filter((r) => r.aboveSma200).length / xs.length;
  return { arrow: share >= 0.6 ? 'up' : share <= 0.4 ? 'down' : 'neutral', value: `${(share * 100).toFixed(0)}% of ${xs.length} above their 200-day`, above200: share };
}
export function phaseMixArrow(rows: any[]): { arrow: Arrow; value: string; mix: Record<string, number> } {
  const xs = rows.filter((r) => r.stage);
  const mix: Record<string, number> = {};
  for (const r of xs) mix[r.stage] = (mix[r.stage] || 0) + 1;
  if (!xs.length) return { arrow: 'n/a', value: 'no phase data in the scan yet', mix };
  const up = ((mix.UPTREND || 0) + (mix.EARLY_RECOVERY || 0)) / xs.length, dn = ((mix.DOWNTREND || 0) + (mix.TOPPING || 0)) / xs.length;
  return { arrow: up - dn >= 0.1 ? 'up' : dn - up >= 0.1 ? 'down' : 'neutral', value: `${(up * 100).toFixed(0)}% uptrend/recovery vs ${(dn * 100).toFixed(0)}% downtrend/topping`, mix };
}
/** steady = at least 4 of the available arrows point the same way; leaning = 3; else swirling. */
export function alignment(arrows: Arrow[]): { up: number; down: number; neutral: number; available: number; verdict: 'steady breeze up' | 'steady breeze down' | 'leaning up' | 'leaning down' | 'swirling' | 'n/a' } {
  const a = arrows.filter((x) => x !== 'n/a');
  const up = a.filter((x) => x === 'up').length, down = a.filter((x) => x === 'down').length;
  const verdict = !a.length ? 'n/a' : up >= 4 && down === 0 ? 'steady breeze up' : down >= 4 && up === 0 ? 'steady breeze down' : up >= 3 && up > down ? 'leaning up' : down >= 3 && down > up ? 'leaning down' : 'swirling';
  return { up, down, neutral: a.length - up - down, available: a.length, verdict };
}
