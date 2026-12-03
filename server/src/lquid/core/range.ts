import { Bar } from './types';

/**
 * range_reversion@1.0.0 — DETECTOR ONLY (spec: docs/RANGE-REVERSION-SPEC.md).
 * Pure functions on completed daily bars. Not registered as a strategy and not paper-traded
 * until the rule spec has been reviewed. Parameters are fixed by the spec, not tuned on data.
 */
export const RANGE_PARAMS = Object.freeze({
  window: 20, // sessions in the consolidation window
  bins: 24, // price bins across the window range
  valueArea: 0.7, // share of window volume in the value area
  minWidthAtr: 3,
  maxWidthAtr: 8,
  minVisits: 2, // separate visits to each outer third
  priorBars: 60, // sessions before the window used to measure the prior decline
  minDecline: 0.15, // range midpoint at least this far below the prior-60 high close
  floorIntactBars: 5,
  stopBufferAtr: 0.5,
  maxStopPct: 0.12,
  minRewardRisk: 1.5,
  maxEntryAtr: 0.25, // skip if next open is above the entry-zone top by more than this × ATR
});
export type RangeParams = typeof RANGE_PARAMS;

export interface VolumeProfile {
  lo: number;
  hi: number;
  binWidth: number;
  vol: number[]; // volume per bin (low → high)
  total: number;
  pocBin: number;
  poc: number; // centre price of the POC bin
  val: number; // value-area low
  vah: number; // value-area high
}

/** Spread each bar's volume evenly over the price bins its high–low range overlaps. */
export function volumeProfile(bars: Bar[], bins: number, valueArea: number): VolumeProfile | null {
  if (!bars.length) return null;
  const lo = Math.min(...bars.map((b) => b.l));
  const hi = Math.max(...bars.map((b) => b.h));
  if (!(hi > lo)) return null;
  const bw = (hi - lo) / bins;
  const vol = new Array(bins).fill(0);
  for (const b of bars) {
    if (!(b.v > 0)) continue;
    if (b.h <= b.l) {
      vol[Math.min(bins - 1, Math.floor((b.l - lo) / bw))] += b.v;
      continue;
    }
    const per = b.v / (b.h - b.l);
    const first = Math.min(bins - 1, Math.floor((b.l - lo) / bw));
    const last = Math.min(bins - 1, Math.floor((b.h - lo) / bw));
    for (let k = first; k <= last; k++) {
      const a = Math.max(b.l, lo + k * bw);
      const z = Math.min(b.h, lo + (k + 1) * bw);
      if (z > a) vol[k] += per * (z - a);
    }
  }
  const total = vol.reduce((a, x) => a + x, 0);
  if (!(total > 0)) return null;
  let poc = 0;
  for (let k = 1; k < bins; k++) if (vol[k] > vol[poc]) poc = k; // first maximum wins ties
  // Market-profile value area: grow from the POC by whichever neighbouring pair (two bins) holds more volume.
  let l = poc, h = poc, acc = vol[poc];
  while (acc < valueArea * total && (l > 0 || h < bins - 1)) {
    const up = (h + 1 < bins ? vol[h + 1] : 0) + (h + 2 < bins ? vol[h + 2] : 0);
    const dn = (l - 1 >= 0 ? vol[l - 1] : 0) + (l - 2 >= 0 ? vol[l - 2] : 0);
    if (h < bins - 1 && (up >= dn || l === 0)) {
      acc += vol[h + 1];
      h++;
    } else if (l > 0) {
      acc += vol[l - 1];
      l--;
    }
  }
  return { lo, hi, binWidth: bw, vol, total, pocBin: poc, poc: lo + (poc + 0.5) * bw, val: lo + l * bw, vah: lo + (h + 1) * bw };
}

/** Number of separate runs of consecutive sessions satisfying `inZone`. */
export function visits(flags: boolean[]): number {
  let n = 0;
  for (let k = 0; k < flags.length; k++) if (flags[k] && (k === 0 || !flags[k - 1])) n++;
  return n;
}

export interface RangeRead {
  state: 'signal' | 'range' | 'none';
  /** Checklist in rule order; `value` is the measured number as text. */
  checks: { id: string; label: string; pass: boolean; value: string }[];
  range?: { lo: number; hi: number; third: number; widthAtr: number; start: string; end: string };
  profile?: { poc: number; val: number; vah: number; floorLow: number; floorHigh: number };
  position?: number; // 0 = range low, 1 = range high (close)
  entry?: number; stop?: number; target?: number; rewardRisk?: number; maxEntry?: number;
}

const f = (x: number, d = 2) => (isFinite(x) ? x.toFixed(d) : 'n/a');

/**
 * Evaluate the range-reversion setup at session i (after the close). `atr14` is Wilder ATR(14) per bar.
 * Rule order matches docs/RANGE-REVERSION-SPEC.md. News veto, earnings blackout and position sizing are applied by the caller.
 */
export function readRange(bars: Bar[], atr14: number[], i: number, P: RangeParams = RANGE_PARAMS): RangeRead {
  const checks: RangeRead['checks'] = [];
  const need = P.window + P.priorBars;
  if (i < need - 1 || !isFinite(atr14[i])) return { state: 'none', checks: [{ id: 'history', label: `At least ${need} sessions of history`, pass: false, value: `${i + 1}` }] };
  const win = bars.slice(i - P.window + 1, i + 1);
  const RL = Math.min(...win.map((b) => b.l));
  const RH = Math.max(...win.map((b) => b.h));
  const W = RH - RL;
  const A = atr14[i];
  const c = bars[i].c;
  const widthAtr = W / A;
  const third = W / 3;
  const lowZone = RL + third, highZone = RL + 2 * third;
  const pass = (id: string, label: string, ok: boolean, value: string) => checks.push({ id, label, pass: ok, value });

  const prior = bars.slice(i - P.window - P.priorBars + 1, i - P.window + 1);
  const ph = Math.max(...prior.map((b) => b.c));
  const decline = (ph - (RH + RL) / 2) / ph;
  pass('decline', `Prior decline: range midpoint ≥ ${P.minDecline * 100}% below the ${P.priorBars}-session high close before the window`, decline >= P.minDecline, `${f(decline * 100, 0)}%`);
  pass('width', `Range width ${P.minWidthAtr}–${P.maxWidthAtr}× ATR(14)`, widthAtr >= P.minWidthAtr && widthAtr <= P.maxWidthAtr, `${f(widthAtr, 1)}× ATR`);
  const lowV = visits(win.map((b) => b.c <= lowZone));
  const highV = visits(win.map((b) => b.c >= highZone));
  pass('visits', `Oscillation: ≥ ${P.minVisits} separate closes-runs in the lower third and in the upper third`, lowV >= P.minVisits && highV >= P.minVisits, `low ${lowV} · high ${highV}`);

  const vp = volumeProfile(win, P.bins, P.valueArea);
  if (!vp) return { state: 'none', checks };
  // floor = highest-volume bin in the lower third (support node); must be at least average
  const lowBins = Math.max(1, Math.floor(P.bins / 3));
  let fb = 0;
  for (let k = 1; k < lowBins; k++) if (vp.vol[k] > vp.vol[fb]) fb = k;
  const floorLow = vp.lo + fb * vp.binWidth, floorHigh = floorLow + vp.binWidth;
  pass('floor', 'Floor node: highest-volume bin in the lower third holds at least the average bin volume', vp.vol[fb] >= vp.total / P.bins, `${f((vp.vol[fb] / (vp.total / P.bins)), 1)}× avg bin`);
  const recentMin = Math.min(...bars.slice(i - P.floorIntactBars + 1, i + 1).map((b) => b.c));
  pass('intact', `Floor intact: no close in the last ${P.floorIntactBars} sessions below the floor node (${f(floorLow)})`, recentMin >= floorLow, `min close ${f(recentMin)}`);

  const rangeOk = checks.every((x) => ['decline', 'width', 'visits', 'floor', 'intact'].includes(x.id) ? x.pass : true);
  const stop = floorLow - P.stopBufferAtr * A;
  const risk = c - stop;
  const target = vp.vah;
  const rr = risk > 0 ? (target - c) / risk : NaN;
  pass('zone', 'Entry zone: signal close in the lower third of the range', c <= lowZone && c >= floorLow, `position ${f((c - RL) / W, 2)} of range`);
  pass('stop', `Stop (floor − ${P.stopBufferAtr}×ATR) no more than ${P.maxStopPct * 100}% below the entry`, risk > 0 && risk / c <= P.maxStopPct, `${f((risk / c) * 100, 1)}% (stop ${f(stop)})`);
  pass('rr', `Reward:risk to the value-area high ≥ ${P.minRewardRisk}`, rr >= P.minRewardRisk, `${f(rr, 2)}:1 (target ${f(target)})`);

  const range = { lo: RL, hi: RH, third, widthAtr, start: win[0].d, end: win[win.length - 1].d };
  const profile = { poc: vp.poc, val: vp.val, vah: vp.vah, floorLow, floorHigh };
  const all = checks.every((x) => x.pass);
  return { state: all ? 'signal' : rangeOk ? 'range' : 'none', checks, range, profile, position: (c - RL) / W, entry: c, stop, target, rewardRisk: rr, maxEntry: lowZone + P.maxEntryAtr * A };
}
