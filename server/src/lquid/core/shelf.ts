import { Bar } from './types';
import { volumeProfile } from './range';

/**
 * "Volume shelf": is the close sitting on a price band where a lot of volume has traded since an anchor?
 * Same daily-bar volume profile as range.ts (each bar's volume spread over its high–low range), so it is an
 * approximation of a real anchored volume profile. Display / research only; not part of any locked rule set.
 */
export const SHELF_PARAMS = Object.freeze({ bins: 40, valueArea: 0.7, peakLookback: 250, recentBars: 60, minBars: 20, shelfRelVolume: 1.25, nodeMinOfPoc: 0.5 });

export interface ShelfProfile {
  label: string;
  anchorDate: string;
  bars: number;
  poc: number;
  val: number;
  vah: number;
  lo: number;
  hi: number;
  /** bin volume at the close ÷ mean bin volume (1 = average) */
  closeRelVolume: number;
  /** bin volume at the close ÷ POC bin volume */
  closePctOfPoc: number;
  closeRank: number; // 1 = busiest bin
  inValueArea: boolean;
  onShelf: boolean; // closeRelVolume ≥ shelfRelVolume
  /** busiest local-maximum nodes (≥ half the POC volume), most volume first */
  nodes: { price: number; pctOfPoc: number; fromClosePct: number }[];
}

export function shelfProfile(bars: Bar[], i: number, from: number, label: string, P = SHELF_PARAMS): ShelfProfile | null {
  if (from < 0 || i - from + 1 < P.minBars) return null;
  const vp = volumeProfile(bars.slice(from, i + 1), P.bins, P.valueArea);
  if (!vp) return null;
  const c = bars[i].c;
  const bin = Math.min(P.bins - 1, Math.max(0, Math.floor((c - vp.lo) / vp.binWidth)));
  const mean = vp.total / P.bins;
  const max = vp.vol[vp.pocBin];
  const nodes: ShelfProfile['nodes'] = [];
  for (let k = 0; k < P.bins; k++) {
    const l = k > 0 ? vp.vol[k - 1] : -1, r = k < P.bins - 1 ? vp.vol[k + 1] : -1;
    if (vp.vol[k] >= l && vp.vol[k] > r && vp.vol[k] >= P.nodeMinOfPoc * max) {
      const price = vp.lo + (k + 0.5) * vp.binWidth;
      nodes.push({ price, pctOfPoc: vp.vol[k] / max, fromClosePct: price / c - 1 });
    }
  }
  nodes.sort((a, b) => b.pctOfPoc - a.pctOfPoc);
  return {
    label, anchorDate: bars[from].d, bars: i - from + 1,
    poc: vp.poc, val: vp.val, vah: vp.vah, lo: vp.lo, hi: vp.hi,
    closeRelVolume: vp.vol[bin] / mean, closePctOfPoc: vp.vol[bin] / max,
    closeRank: vp.vol.filter((x) => x > vp.vol[bin]).length + 1,
    inValueArea: c >= vp.val && c <= vp.vah,
    onShelf: vp.vol[bin] / mean >= P.shelfRelVolume,
    nodes: nodes.slice(0, 4),
  };
}

/**
 * Heavy-zone ("shelf edge") rules. Fixed in advance; nothing here was tuned on past results.
 * The profile is rebuilt with 80 price bins over the anchored range, and a bin is "heavy" when its volume is at least
 * `heavyRel` × the mean bin volume. Contiguous heavy bins form a zone; a gap of at most `mergeGapBins` bins whose own volume is
 * still at least `gapMinRel` × mean does not break a zone. Zones narrower than `minBins` bins are dropped.
 */
export const ZONE_PARAMS = Object.freeze({ bins: 80, heavyRel: 1.25, mergeGapBins: 2, gapMinRel: 0.75, minBins: 2, lookbackYears: 3, minYearsConfident: 2, edgeAtr: 0.5, fromAboveLookback: 120, fromAboveAtr: 1, thinRel: 0.75 });

export type ZonePosition = 'above' | 'at_top_edge' | 'inside' | 'at_bottom_edge' | 'below' | 'no_zone';
export interface HeavyZone { bottom: number; top: number; bins: number; shareOfVolume: number; poc: number; meanRel: number; touchesProfileLow: boolean }
export interface ZoneRead {
  label: string;
  /** years of daily history we hold up to bar i */
  historyYears: number;
  /** years actually covered by this profile */
  lookbackYears: number;
  /** true when the profile was cut to `lookbackYears` (an established stock with more history than that) */
  truncated: boolean;
  /** false (low confidence) when the stock has under `minYearsConfident` years of history */
  confident: boolean;
  anchorDate: string;
  bars: number;
  binWidth: number;
  profileLo: number;
  profileHi: number;
  zones: HeavyZone[];
  /** the zone nearest the close (containing it if any) */
  ref: HeavyZone | null;
  position: ZonePosition;
  /** close ≤ top edge + edgeAtr × ATR and a close in the last `fromAboveLookback` sessions was more than `fromAboveAtr` × ATR above the top edge */
  cameFromAbove: boolean;
  /** at the top edge after coming down from above: "resistance on the way down" */
  resistanceFromAbove: boolean;
  /** close is inside the zone or within edgeAtr × ATR of its top edge */
  onZone: boolean;
  /** region above the ref zone's top edge up to the next heavy zone (or profile high) */
  thinAbove: { from: number; to: number; meanRel: number; shareOfVolume: number; thin: boolean } | null;
  distTopPct: number | null; // close vs top edge, % of the edge
}

function zonesFromVolumes(vol: number[], lo: number, bw: number, P = ZONE_PARAMS): HeavyZone[] {
  const n = vol.length, total = vol.reduce((a, x) => a + x, 0), mean = total / n;
  const heavy = vol.map((v) => v >= P.heavyRel * mean);
  const out: HeavyZone[] = [];
  let k = 0;
  while (k < n) {
    if (!heavy[k]) { k++; continue; }
    let a = k, b = k;
    for (;;) {
      let j = b + 1;
      while (j < n && !heavy[j] && j - b <= P.mergeGapBins && vol[j] >= P.gapMinRel * mean) j++;
      if (j < n && heavy[j] && j - b - 1 <= P.mergeGapBins) b = j; else break;
    }
    k = b + 1;
    if (b - a + 1 < P.minBins) continue;
    let poc = a, sum = 0;
    for (let q = a; q <= b; q++) { sum += vol[q]; if (vol[q] > vol[poc]) poc = q; }
    out.push({ bottom: lo + a * bw, top: lo + (b + 1) * bw, bins: b - a + 1, shareOfVolume: sum / total, poc: lo + (poc + 0.5) * bw, meanRel: sum / (b - a + 1) / mean, touchesProfileLow: a === 0 });
  }
  return out;
}

/** Heavy zone(s) of the profile anchored at bar `from`, and where the close sits relative to the nearest zone's edges. */
export function zoneRead(bars: Bar[], i: number, from: number, label: string, atr: number, P = ZONE_PARAMS): ZoneRead | null {
  if (from < 0 || i - from + 1 < SHELF_PARAMS.minBars) return null;
  const vp = volumeProfile(bars.slice(from, i + 1), P.bins, SHELF_PARAMS.valueArea);
  if (!vp) return null;
  const mean = vp.total / P.bins;
  const zones = zonesFromVolumes(vp.vol, vp.lo, vp.binWidth, P);
  const c = bars[i].c;
  const yrs = (a: string, z: string) => (Date.parse(z) - Date.parse(a)) / (365.25 * 864e5);
  const base = { label, historyYears: yrs(bars[0].d, bars[i].d), lookbackYears: yrs(bars[from].d, bars[i].d), truncated: from > 0, confident: yrs(bars[0].d, bars[i].d) >= P.minYearsConfident, anchorDate: bars[from].d, bars: i - from + 1, binWidth: vp.binWidth, profileLo: vp.lo, profileHi: vp.hi, zones };
  if (!zones.length) return { ...base, ref: null, position: 'no_zone', cameFromAbove: false, resistanceFromAbove: false, onZone: false, thinAbove: null, distTopPct: null };
  const dist = (z: HeavyZone) => (c >= z.bottom && c <= z.top ? 0 : Math.min(Math.abs(c - z.bottom), Math.abs(c - z.top)));
  const ref = zones.reduce((a, z) => (dist(z) < dist(a) ? z : a));
  const e = P.edgeAtr * (atr || 0);
  let position: ZonePosition;
  if (c > ref.top + e) position = 'above';
  else if (c >= ref.top - e) position = 'at_top_edge';
  else if (c < ref.bottom - e) position = 'below';
  else if (c <= ref.bottom + e && !ref.touchesProfileLow) position = 'at_bottom_edge';
  else position = 'inside';
  let hiClose = -Infinity;
  for (let k = Math.max(from, i - P.fromAboveLookback + 1); k <= i; k++) hiClose = Math.max(hiClose, bars[k].c);
  const cameFromAbove = c <= ref.top + e && hiClose > ref.top + P.fromAboveAtr * (atr || 0);
  const next = zones.filter((z) => z.bottom > ref.top).sort((a, b) => a.bottom - b.bottom)[0];
  const tFrom = ref.top, tTo = next ? next.bottom : vp.hi;
  let thinAbove: ZoneRead['thinAbove'] = null;
  if (tTo > tFrom) {
    const k0 = Math.round((tFrom - vp.lo) / vp.binWidth), k1 = Math.round((tTo - vp.lo) / vp.binWidth);
    let sum = 0;
    for (let q = k0; q < k1 && q < P.bins; q++) sum += vp.vol[q];
    const nb = Math.max(1, Math.min(k1, P.bins) - k0), meanRel = sum / nb / mean;
    thinAbove = { from: tFrom, to: tTo, meanRel, shareOfVolume: sum / vp.total, thin: meanRel <= P.thinRel };
  }
  return { ...base, ref, position, cameFromAbove, resistanceFromAbove: position === 'at_top_edge' && cameFromAbove, onZone: position === 'inside' || position === 'at_top_edge' || position === 'at_bottom_edge', thinAbove, distTopPct: c / ref.top - 1 };
}

/** First bar of the default shelf window: min(full history, `lookbackYears`) back from bar i (date arithmetic, 365.25-day years). */
export function lookbackStart(bars: Bar[], i: number, years = ZONE_PARAMS.lookbackYears): number {
  const cutoff = Date.parse(bars[i].d) - years * 365.25 * 864e5;
  let k = 0;
  while (k < i && Date.parse(bars[k].d) < cutoff) k++;
  return k;
}

/** Three anchors: the lookback window (default: min(full history, 3 years)), the highest high of the last 250 sessions ("since the peak"), and the last 60 sessions. */
export function volumeShelf(bars: Bar[], i: number, atr = NaN, P = SHELF_PARAMS) {
  let pk = Math.max(0, i - P.peakLookback + 1);
  for (let k = pk; k <= i; k++) if (bars[k].h > bars[pk].h) pk = k;
  const a = isFinite(atr) ? atr : 0;
  const rf = Math.max(0, i - P.recentBars + 1);
  const lb = lookbackStart(bars, i);
  const LB_LABEL = `lookback: ${lb > 0 ? ZONE_PARAMS.lookbackYears + ' years' : 'full history'}`;
  return {
    params: P,
    zoneParams: ZONE_PARAMS,
    /** default anchor: min(full history, 3 years) — the IPO bar for young stocks, the last 3 years for established ones */
    lookback: shelfProfile(bars, i, lb, LB_LABEL, P),
    zones: {
      lookback: zoneRead(bars, i, lb, LB_LABEL, a),
      peak: zoneRead(bars, i, pk, 'since the peak (250-session high)', a),
      recent: zoneRead(bars, i, rf, `last ${P.recentBars} sessions`, a),
    },
    peak: shelfProfile(bars, i, pk, 'since the peak (250-session high)', P),
    recent: shelfProfile(bars, i, rf, `last ${P.recentBars} sessions`, P),
  };
}
