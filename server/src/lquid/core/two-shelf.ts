/**
 * Two-shelf pair (docs/TWO-SHELF-SPEC.md): two_shelf_short@1.0.0 and two_shelf_long@1.0.0. Pure, no I/O.
 *
 * Shelves, their order in time and whether they formed come ONLY from the 64 sessions i-67 .. i-4, which end the day
 * before the 3-session trigger window (i-3 .. i-1) opens; session i is the signal close. Same profile as value_return
 * (volumeProfile from core/range.ts: each day's volume spread over its range, 24 rows, 70% value area) and the pattern
 * scan's thresholds (shelf = local peak row >= 50% of the busiest, thin < 25%, a break needs >= 50% thin rows). The only
 * new number is "formed" = 5 of the 64 closes in or next to the shelf row (reasoned as one trading week; not from outcomes).
 */
import { volumeProfile, VolumeProfile } from './range';
import { Bar } from './types';

export const TWO_SHELF_PARAMS = Object.freeze({
  profileBars: 64,
  bins: 24,
  valueArea: 0.7,
  shelfMin: 0.5, // shelf: a local peak row with at least 50% of the busiest row's volume
  thinFrac: 0.25, // thin row: under 25% of the busiest row
  gapThinShare: 0.5, // at least half the rows in a gap (or on the way to the target) are thin
  formedCloses: 5, // NEW: formed = at least 5 of the 64 closes in or next to the shelf row
  triggerBars: 3, // the trigger window: sessions i-3 .. i-1
  stopAtr: 0.5,
  maxStopPct: 0.08,
  minRewardRisk: 1.0,
  minPrice: 5,
  earningsBlackoutSessions: 5,
  timeStopBars: 10,
});
export type TwoShelfParams = typeof TWO_SHELF_PARAMS;

export interface Shelf { row: number; low: number; high: number; mid: number; vol: number; closes: number; formed: boolean; timeCenter: number }
export interface ShelfPair { lower: Shelf; upper: Shelf; gapRows: number; gapThinShare: number }

const f2 = (x: number | null | undefined) => (x != null && isFinite(x) ? x.toFixed(2) : 'n/a');

/** The row a price falls in (clamped to the profile). */
export const rowOf = (vp: VolumeProfile, price: number) => Math.max(0, Math.min(vp.vol.length - 1, Math.floor((price - vp.lo) / vp.binWidth)));

/** Volume each bar puts into each row, spread exactly as volumeProfile spreads it. */
function rowContributions(bars: Bar[], vp: VolumeProfile): { idx: number; row: number; v: number }[] {
  const out: { idx: number; row: number; v: number }[] = [];
  const bins = vp.vol.length, lo = vp.lo, bw = vp.binWidth;
  bars.forEach((b, idx) => {
    if (!(b.v > 0)) return;
    if (b.h <= b.l) { out.push({ idx, row: Math.min(bins - 1, Math.floor((b.l - lo) / bw)), v: b.v }); return; }
    const per = b.v / (b.h - b.l);
    const first = Math.min(bins - 1, Math.floor((b.l - lo) / bw)), last = Math.min(bins - 1, Math.floor((b.h - lo) / bw));
    for (let k = first; k <= last; k++) {
      const a = Math.max(b.l, lo + k * bw), z = Math.min(b.h, lo + (k + 1) * bw);
      if (z > a) out.push({ idx, row: k, v: per * (z - a) });
    }
  });
  return out;
}

/** Share of thin rows strictly between two rows (1 when there are none, as in the pattern scan). */
export function thinShareBetween(vp: VolumeProfile, a: number, b: number, thinFrac: number): number {
  const [x, y] = a < b ? [a, b] : [b, a];
  const rows = vp.vol.slice(x + 1, y);
  if (!rows.length) return 1;
  const pk = vp.vol[vp.pocBin];
  return rows.filter((v) => v < thinFrac * pk).length / rows.length;
}

/** Shelves of the base profile: local peak rows >= shelfMin of the busiest, with closes, formed flag and time center. */
export function shelvesOf(base: Bar[], vp: VolumeProfile, P: TwoShelfParams = TWO_SHELF_PARAMS): Shelf[] {
  const v = vp.vol, B = v.length, pk = v[vp.pocBin];
  const contrib = rowContributions(base, vp);
  const closeRows = base.map((b) => rowOf(vp, b.c));
  const out: Shelf[] = [];
  for (let k = 0; k < B; k++) {
    const peak = (k === 0 || v[k] >= v[k - 1]) && (k === B - 1 || v[k] > v[k + 1]);
    if (!peak || v[k] < P.shelfMin * pk) continue;
    const closes = closeRows.filter((r) => Math.abs(r - k) <= 1).length;
    let sw = 0, s = 0;
    for (const c of contrib) if (c.row === k) { sw += c.v; s += c.idx * c.v; }
    out.push({ row: k, low: vp.lo + k * vp.binWidth, high: vp.lo + (k + 1) * vp.binWidth, mid: vp.lo + (k + 0.5) * vp.binWidth, vol: v[k], closes, formed: closes >= P.formedCloses, timeCenter: sw > 0 ? s / sw : NaN });
  }
  return out;
}

/**
 * Stacked pairs: two FORMED shelves next to each other by price (no formed shelf between), at least one row between
 * them with at least half of those rows thin, the lower formed first (earlier volume time center), and price went up
 * above the upper shelf after it formed (a close above its row after its time center).
 */
export function stackedPairs(base: Bar[], vp: VolumeProfile, P: TwoShelfParams = TWO_SHELF_PARAMS): ShelfPair[] {
  const formed = shelvesOf(base, vp, P).filter((s) => s.formed).sort((a, b) => a.row - b.row);
  const closeRows = base.map((b) => rowOf(vp, b.c));
  const out: ShelfPair[] = [];
  for (let n = 0; n + 1 < formed.length; n++) {
    const L = formed[n], U = formed[n + 1];
    const gapRows = U.row - L.row - 1;
    if (gapRows < 1) continue;
    const share = thinShareBetween(vp, L.row, U.row, P.thinFrac);
    if (share < P.gapThinShare) continue;
    if (!(L.timeCenter < U.timeCenter)) continue;
    if (!closeRows.some((r, idx) => idx > U.timeCenter && r > U.row)) continue;
    out.push({ lower: L, upper: U, gapRows, gapThinShare: share });
  }
  return out;
}

export interface TwoShelfRead {
  ready: boolean;
  checks: { label: string; pass: boolean; value: string }[];
  allPass: boolean;
  profile: Pick<VolumeProfile, 'lo' | 'hi' | 'poc' | 'val' | 'vah'> | null;
  pair: ShelfPair | null;
  trigIdx: number[];
  stop: number | null;
  stopPct: number | null;
  target: number | null;
  rewardRisk: number | null;
}

/** Read the two-shelf setup at session i for the short (punch down through the upper shelf) or the long (up out of the lower). */
export function readTwoShelf(bars: Bar[], atr14: number[], i: number, side: 'short' | 'long', P: TwoShelfParams = TWO_SHELF_PARAMS): TwoShelfRead {
  const empty: TwoShelfRead = { ready: false, checks: [], allPass: false, profile: null, pair: null, trigIdx: [], stop: null, stopPct: null, target: null, rewardRisk: null };
  const start = i - P.triggerBars - P.profileBars;
  if (start < 0) return { ...empty, checks: [{ label: `${P.profileBars} sessions of profile before a ${P.triggerBars}-session trigger window`, pass: false, value: `only ${i + 1} sessions` }] };
  const base = bars.slice(start, i - P.triggerBars); // sessions i-67 .. i-4
  const vp = volumeProfile(base, P.bins, P.valueArea);
  if (!vp) return { ...empty, checks: [{ label: 'Volume profile of the base window', pass: false, value: 'no volume' }] };
  const b = bars[i], c = b.c, atr = atr14[i];
  const pairs = stackedPairs(base, vp, P);
  const pair = pairs.find((p) => c > p.lower.high && c < p.upper.low) ?? null;
  const win = Array.from({ length: P.triggerBars }, (_, k) => i - P.triggerBars + k);
  let trigIdx: number[] = [], stop = NaN, target = NaN, rr = NaN, stopPct = NaN, room = false;
  if (pair) {
    if (side === 'short') {
      trigIdx = win.filter((k) => bars[k].c >= pair.upper.low);
      room = thinShareBetween(vp, rowOf(vp, c), pair.lower.row, P.thinFrac) >= P.gapThinShare;
      stop = trigIdx.length && isFinite(atr) ? Math.max(...trigIdx.map((k) => bars[k].h)) + P.stopAtr * atr : NaN;
      target = pair.lower.mid;
      stopPct = isFinite(stop) ? (stop - c) / c : NaN;
      rr = isFinite(stop) && stop > c ? (c - target) / (stop - c) : NaN;
    } else {
      trigIdx = win.filter((k) => bars[k].c <= pair.lower.high);
      room = thinShareBetween(vp, rowOf(vp, c), pair.upper.row, P.thinFrac) >= P.gapThinShare;
      stop = trigIdx.length && isFinite(atr) ? Math.min(...trigIdx.map((k) => bars[k].l)) - P.stopAtr * atr : NaN;
      target = pair.upper.mid;
      stopPct = isFinite(stop) ? (c - stop) / c : NaN;
      rr = isFinite(stop) && c > stop ? (target - c) / (c - stop) : NaN;
    }
  }
  const pd = pair ? `lower ${f2(pair.lower.low)}–${f2(pair.lower.high)} (${pair.lower.closes} closes), upper ${f2(pair.upper.low)}–${f2(pair.upper.high)} (${pair.upper.closes} closes), ${pair.gapRows} gap row(s), ${Math.round(pair.gapThinShare * 100)}% thin` : `${pairs.length} stacked pair(s), none around the close ${f2(c)}`;
  const checks = [
    { label: `A stacked pair around the close: two formed shelves (a peak row with at least ${P.shelfMin * 100}% of the busiest and ${P.formedCloses}+ of the ${P.profileBars} closes in or next to it), the lower formed first, price rose above the upper after it formed, and at least ${P.gapThinShare * 100}% of the rows between them thin`, pass: !!pair, value: pd },
    side === 'short'
      ? { label: `At the upper shelf: a close in the last ${P.triggerBars} sessions at or above its bottom edge`, pass: trigIdx.length > 0, value: pair ? `upper bottom ${f2(pair.upper.low)}; ${trigIdx.length} session(s)` : 'n/a' }
      : { label: `At the lower shelf: a close in the last ${P.triggerBars} sessions at or below its top edge`, pass: trigIdx.length > 0, value: pair ? `lower top ${f2(pair.lower.high)}; ${trigIdx.length} session(s)` : 'n/a' },
    side === 'short'
      ? { label: 'Punch-through: the signal close is below the upper shelf and above the lower shelf (in the gap)', pass: !!pair, value: f2(c) }
      : { label: 'Break up: the signal close is above the lower shelf and below the upper shelf (in the gap)', pass: !!pair, value: f2(c) },
    { label: `Room: at least ${P.gapThinShare * 100}% of the rows between the close and the ${side === 'short' ? 'lower' : 'upper'} shelf are thin`, pass: !!pair && room, value: pair ? (room ? 'yes' : 'no') : 'n/a' },
    { label: `Stop (${side === 'short' ? 'highest high + ' : 'lowest low - '}${P.stopAtr} x ATR of those sessions) no more than ${P.maxStopPct * 100}% ${side === 'short' ? 'above' : 'below'} the close`, pass: isFinite(stopPct) && stopPct > 0 && stopPct <= P.maxStopPct, value: isFinite(stop) ? `${f2(stop)} (${(stopPct * 100).toFixed(1)}%)` : 'n/a' },
    { label: `Reward to risk to the ${side === 'short' ? 'lower' : 'upper'} shelf at least ${P.minRewardRisk}:1`, pass: isFinite(rr) && rr >= P.minRewardRisk, value: isFinite(rr) ? `target ${f2(target)} · ${f2(rr)}:1` : 'n/a' },
    { label: `Price above $${P.minPrice}`, pass: c > P.minPrice, value: f2(c) },
  ];
  return {
    ready: true, checks, allPass: checks.every((x) => x.pass),
    profile: { lo: vp.lo, hi: vp.hi, poc: vp.poc, val: vp.val, vah: vp.vah },
    pair, trigIdx, stop: isFinite(stop) ? stop : null, stopPct: isFinite(stopPct) ? stopPct : null, target: isFinite(target) ? target : null, rewardRisk: isFinite(rr) ? rr : null,
  };
}
