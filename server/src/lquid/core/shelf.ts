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

/** Two anchors: the highest high of the last 250 sessions ("since the peak"), and the last 60 sessions. */
export function volumeShelf(bars: Bar[], i: number, P = SHELF_PARAMS) {
  let pk = Math.max(0, i - P.peakLookback + 1);
  for (let k = pk; k <= i; k++) if (bars[k].h > bars[pk].h) pk = k;
  return {
    params: P,
    peak: shelfProfile(bars, i, pk, 'since the peak (250-session high)', P),
    recent: shelfProfile(bars, i, Math.max(0, i - P.recentBars + 1), `last ${P.recentBars} sessions`, P),
  };
}
