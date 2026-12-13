/**
 * value_return@1.0.0 (docs/VALUE-RETURN-SPEC.md): back to value after a failed push low. Pure, no I/O.
 *
 * The profile is the 64 sessions that END THE DAY BEFORE the push window opens (sessions i-67 .. i-4 for a 3-session
 * push window i-3 .. i-1): value is where trading was accepted before the test, so the push must not shape its own
 * value-area low or point of control (spec rule A). Same profile helper as range_reversion (each day's volume spread
 * over its high-low range), 24 rows, 70% value area. Everything is read from completed bars up to session i.
 */
import { volumeProfile, VolumeProfile } from './range';
import { Bar } from './types';

export const VALUE_RETURN_PARAMS = Object.freeze({
  profileBars: 64, // sessions in the profile
  bins: 24, // price rows
  valueArea: 0.7, // share of volume in the value area
  thinFrac: 0.25, // a row is thin below 25% of the busiest row
  pushBars: 3, // the push window: sessions i-3 .. i-1
  stopAtr: 0.5, // stop = lowest low of the push sessions - 0.5 x ATR(14)
  maxStopPct: 0.08, // at most 8% below the signal close
  minRewardRisk: 1.0, // (POC - close) / (close - stop)
  minPrice: 5,
  earningsBlackoutSessions: 5,
  timeStopBars: 10, // sell at the next open after 10 sessions held
});
export type ValueReturnParams = typeof VALUE_RETURN_PARAMS;

export interface ValueReturnCheck { label: string; pass: boolean; value: string }
export interface ValueReturnRead {
  ready: boolean;
  checks: ValueReturnCheck[];
  allPass: boolean;
  profile: Pick<VolumeProfile, 'lo' | 'hi' | 'poc' | 'val' | 'vah'> | null;
  pushIdx: number[]; // sessions in the push window that closed below the value-area low
  stop: number | null;
  stopPct: number | null;
  target: number | null; // the POC at the signal
  rewardRisk: number | null;
}

const f2 = (x: number | null | undefined) => (x != null && isFinite(x) ? x.toFixed(2) : 'n/a');

/** Is the price row thin in this profile? A price outside the profile's range had no volume at all, so it is thin. */
export function thinAt(vp: VolumeProfile, price: number, frac: number): boolean {
  if (price < vp.lo || price > vp.hi) return true;
  const k = Math.min(vp.vol.length - 1, Math.max(0, Math.floor((price - vp.lo) / vp.binWidth)));
  return vp.vol[k] < frac * vp.vol[vp.pocBin];
}

export function readValueReturn(bars: Bar[], atr14: number[], i: number, P: ValueReturnParams = VALUE_RETURN_PARAMS): ValueReturnRead {
  const empty: ValueReturnRead = { ready: false, checks: [], allPass: false, profile: null, pushIdx: [], stop: null, stopPct: null, target: null, rewardRisk: null };
  const start = i - P.pushBars - P.profileBars;
  if (start < 0) return { ...empty, checks: [{ label: `${P.profileBars} sessions of profile before a ${P.pushBars}-session push window`, pass: false, value: `only ${i + 1} sessions` }] };
  const base = bars.slice(start, i - P.pushBars); // sessions i-67 .. i-4
  const vp = volumeProfile(base, P.bins, P.valueArea);
  if (!vp) return { ...empty, checks: [{ label: 'Volume profile of the base window', pass: false, value: 'no volume' }] };
  const b = bars[i];
  const atr = atr14[i];
  const win = Array.from({ length: P.pushBars }, (_, k) => i - P.pushBars + k);
  const pushIdx = win.filter((k) => bars[k].c < vp.val);
  const thinPush = pushIdx.some((k) => thinAt(vp, bars[k].c, P.thinFrac));
  const back = b.c >= vp.val;
  const room = vp.poc > b.c;
  const pushLow = pushIdx.length ? Math.min(...pushIdx.map((k) => bars[k].l)) : NaN;
  const stop = pushIdx.length && isFinite(atr) ? pushLow - P.stopAtr * atr : NaN;
  const stopPct = isFinite(stop) ? (b.c - stop) / b.c : NaN;
  const rr = isFinite(stop) && b.c > stop ? (vp.poc - b.c) / (b.c - stop) : NaN;
  const checks: ValueReturnCheck[] = [
    { label: `The push: a close in the last ${P.pushBars} sessions below the value-area low, on a thin row (under ${P.thinFrac * 100}% of the busiest row) of the ${P.profileBars} sessions before it`, pass: pushIdx.length > 0 && thinPush, value: pushIdx.length ? `${pushIdx.map((k) => `${bars[k].d.slice(5)} ${f2(bars[k].c)}`).join(', ')} vs VAL ${f2(vp.val)}${thinPush ? ' (thin)' : ' (not thin)'}` : `no close below VAL ${f2(vp.val)}` },
    { label: 'The failure: the signal close is back inside the value area (at or above the value-area low)', pass: back, value: `${f2(b.c)} vs VAL ${f2(vp.val)}` },
    { label: 'Room to the target: the busiest price (POC) is above the close', pass: room, value: `POC ${f2(vp.poc)}` },
    { label: `Stop (push low - ${P.stopAtr} x ATR) no more than ${P.maxStopPct * 100}% below the close`, pass: isFinite(stopPct) && stopPct > 0 && stopPct <= P.maxStopPct, value: isFinite(stop) ? `${f2(stop)} (${(stopPct * 100).toFixed(1)}% below)` : 'n/a' },
    { label: `Reward to risk to the POC at least ${P.minRewardRisk}:1`, pass: isFinite(rr) && rr >= P.minRewardRisk, value: isFinite(rr) ? `${f2(rr)}:1` : 'n/a' },
    { label: `Price above $${P.minPrice}`, pass: b.c > P.minPrice, value: f2(b.c) },
  ];
  return {
    ready: true,
    checks,
    allPass: checks.every((c) => c.pass),
    profile: { lo: vp.lo, hi: vp.hi, poc: vp.poc, val: vp.val, vah: vp.vah },
    pushIdx,
    stop: isFinite(stop) ? stop : null,
    stopPct: isFinite(stopPct) ? stopPct : null,
    target: vp.poc,
    rewardRisk: isFinite(rr) ? rr : null,
  };
}

/**
 * value_return_short@1.0.0 (docs/VALUE-RETURN-SHORT-SPEC.md): the exact mirror. Same profile (the 64 sessions ending the
 * day before the push window), same thresholds. A thin push ABOVE the value-area high that closes back inside; target
 * the POC below; stop = highest high of the push sessions + 0.5 x ATR(14), at most 8% above the close. Session i's own
 * high is ignored (mirror of the long ignoring session i's low).
 */
export function readValueReturnShort(bars: Bar[], atr14: number[], i: number, P: ValueReturnParams = VALUE_RETURN_PARAMS): ValueReturnRead {
  const empty: ValueReturnRead = { ready: false, checks: [], allPass: false, profile: null, pushIdx: [], stop: null, stopPct: null, target: null, rewardRisk: null };
  const start = i - P.pushBars - P.profileBars;
  if (start < 0) return { ...empty, checks: [{ label: `${P.profileBars} sessions of profile before a ${P.pushBars}-session push window`, pass: false, value: `only ${i + 1} sessions` }] };
  const base = bars.slice(start, i - P.pushBars);
  const vp = volumeProfile(base, P.bins, P.valueArea);
  if (!vp) return { ...empty, checks: [{ label: 'Volume profile of the base window', pass: false, value: 'no volume' }] };
  const b = bars[i];
  const atr = atr14[i];
  const win = Array.from({ length: P.pushBars }, (_, k) => i - P.pushBars + k);
  const pushIdx = win.filter((k) => bars[k].c > vp.vah);
  const thinPush = pushIdx.some((k) => thinAt(vp, bars[k].c, P.thinFrac));
  const back = b.c <= vp.vah;
  const room = vp.poc < b.c;
  const pushHigh = pushIdx.length ? Math.max(...pushIdx.map((k) => bars[k].h)) : NaN;
  const stop = pushIdx.length && isFinite(atr) ? pushHigh + P.stopAtr * atr : NaN;
  const stopPct = isFinite(stop) ? (stop - b.c) / b.c : NaN;
  const rr = isFinite(stop) && stop > b.c ? (b.c - vp.poc) / (stop - b.c) : NaN;
  const checks: ValueReturnCheck[] = [
    { label: `The push: a close in the last ${P.pushBars} sessions above the value-area high, on a thin row (under ${P.thinFrac * 100}% of the busiest row) of the ${P.profileBars} sessions before it`, pass: pushIdx.length > 0 && thinPush, value: pushIdx.length ? `${pushIdx.map((k) => `${bars[k].d.slice(5)} ${f2(bars[k].c)}`).join(', ')} vs VAH ${f2(vp.vah)}${thinPush ? ' (thin)' : ' (not thin)'}` : `no close above VAH ${f2(vp.vah)}` },
    { label: 'The failure: the signal close is back inside the value area (at or below the value-area high)', pass: back, value: `${f2(b.c)} vs VAH ${f2(vp.vah)}` },
    { label: 'Room to the target: the busiest price (POC) is below the close', pass: room, value: `POC ${f2(vp.poc)}` },
    { label: `Stop (push high + ${P.stopAtr} x ATR) no more than ${P.maxStopPct * 100}% above the close`, pass: isFinite(stopPct) && stopPct > 0 && stopPct <= P.maxStopPct, value: isFinite(stop) ? `${f2(stop)} (${(stopPct * 100).toFixed(1)}% above)` : 'n/a' },
    { label: `Reward to risk to the POC at least ${P.minRewardRisk}:1`, pass: isFinite(rr) && rr >= P.minRewardRisk, value: isFinite(rr) ? `${f2(rr)}:1` : 'n/a' },
    { label: `Price above $${P.minPrice}`, pass: b.c > P.minPrice, value: f2(b.c) },
  ];
  return {
    ready: true, checks, allPass: checks.every((c) => c.pass),
    profile: { lo: vp.lo, hi: vp.hi, poc: vp.poc, val: vp.val, vah: vp.vah },
    pushIdx, stop: isFinite(stop) ? stop : null, stopPct: isFinite(stopPct) ? stopPct : null, target: vp.poc, rewardRisk: isFinite(rr) ? rr : null,
  };
}
