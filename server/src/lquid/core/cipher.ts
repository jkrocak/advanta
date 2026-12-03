import { Bar } from './types';

/**
 * Open-source equivalents of Market Cipher B's pieces (Market Cipher itself is closed source):
 *  - WaveTrend oscillator: LazyBear, "WaveTrend Oscillator [WT]" (TradingView open source).
 *    ap = hlc3; esa = EMA(ap, 10); d = EMA(|ap - esa|, 10); ci = (ap - esa) / (0.015 * d);
 *    wt1 = EMA(ci, 21); wt2 = SMA(wt1, 4). Overbought 53 / 60, oversold -53 / -60.
 *  - Money flow wave: "RSI+MFI Area" from VuManChu Cipher B + Divergences (TradingView open source):
 *    mf = SMA(((close - open) / (high - low)) * 150, 60) - 2.5  (bar with high == low counts as 0).
 *    Green wave = mf > 0, red wave = mf < 0.
 *  - Cipher "VWAP" = wt1 - wt2. Green dot = wt1 crosses above wt2; red dot = wt1 crosses below wt2.
 * EMAs are seeded with the SMA of their first N valid values (Pine's ta.ema convention).
 */
export const CIPHER_PARAMS = Object.freeze({ n1: 10, n2: 21, sig: 4, ob: 53, obExtreme: 60, os: -53, osExtreme: -60, mfPeriod: 60, mfMult: 150, mfPosY: 2.5 });

function emaN(v: number[], n: number): number[] {
  const out = new Array(v.length).fill(NaN);
  const k = 2 / (n + 1);
  let prev = NaN, run = 0, sum = 0;
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (!isFinite(prev)) {
      if (!isFinite(x)) { run = 0; sum = 0; continue; }
      run++; sum += x;
      if (run > n) sum -= v[i - n];
      if (run >= n) { prev = sum / n; out[i] = prev; }
    } else {
      prev = isFinite(x) ? x * k + prev * (1 - k) : prev;
      out[i] = prev;
    }
  }
  return out;
}

function smaN(v: number[], n: number): number[] {
  const out = new Array(v.length).fill(NaN);
  for (let i = n - 1; i < v.length; i++) {
    let s = 0, ok = true;
    for (let j = i - n + 1; j <= i; j++) { if (!isFinite(v[j])) { ok = false; break; } s += v[j]; }
    if (ok) out[i] = s / n;
  }
  return out;
}

export interface Wave { wt1: number[]; wt2: number[]; vwap: number[]; mf: number[] }

export function wave(bars: Bar[]): Wave {
  const P = CIPHER_PARAMS;
  const ap = bars.map((b) => (b.h + b.l + b.c) / 3);
  const esa = emaN(ap, P.n1);
  const d = emaN(ap.map((x, i) => Math.abs(x - esa[i])), P.n1);
  const ci = ap.map((x, i) => (d[i] > 0 ? (x - esa[i]) / (0.015 * d[i]) : NaN));
  const wt1 = emaN(ci, P.n2);
  const wt2 = smaN(wt1, P.sig);
  const raw = bars.map((b) => (b.h > b.l ? ((b.c - b.o) / (b.h - b.l)) * P.mfMult : 0));
  const mf = smaN(raw, P.mfPeriod).map((x) => x - P.mfPosY);
  return { wt1, wt2, vwap: wt1.map((x, i) => x - wt2[i]), mf };
}

export const greenDot = (w: Wave, i: number) => i > 0 && w.wt1[i] > w.wt2[i] && w.wt1[i - 1] <= w.wt2[i - 1];
export const redDot = (w: Wave, i: number) => i > 0 && w.wt1[i] < w.wt2[i] && w.wt1[i - 1] >= w.wt2[i - 1];

// ---------- higher timeframes (resampled from daily bars, no look-ahead) ----------
export type Tf = 'week' | 'month';
const keyOf = (d: string, tf: Tf) => {
  if (tf === 'month') return d.slice(0, 7);
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
};
const agg = (bs: Bar[]): Bar => ({ d: bs[bs.length - 1].d, o: bs[0].o, h: Math.max(...bs.map((b) => b.h)), l: Math.min(...bs.map((b) => b.l)), c: bs[bs.length - 1].c, v: bs.reduce((a, b) => a + b.v, 0) });

interface Groups { start: number[]; groupOf: number[]; full: Bar[] }
const cache = new WeakMap<Bar[], Record<Tf, Groups>>();
function groups(bars: Bar[], tf: Tf): Groups {
  let c = cache.get(bars);
  if (!c) { c = {} as Record<Tf, Groups>; cache.set(bars, c); }
  if (c[tf]) return c[tf];
  const start: number[] = [], groupOf: number[] = [];
  let last = '';
  bars.forEach((b, i) => { const k = keyOf(b.d, tf); if (k !== last) { start.push(i); last = k; } groupOf.push(start.length - 1); });
  const full = start.map((s, g) => agg(bars.slice(s, g + 1 < start.length ? start[g + 1] : bars.length)));
  return (c[tf] = { start, groupOf, full });
}

/** Completed weekly/monthly bars only (the current, possibly unfinished period is dropped). Each bar is dated by its last session. */
export function periodBars(bars: Bar[], tf: Tf): Bar[] {
  if (!bars.length) return [];
  return groups(bars, tf).full.slice(0, -1);
}

/** Weekly/monthly bars as they looked at the close of daily bar i (current period partial). */
export function resampleAt(bars: Bar[], i: number, tf: Tf): Bar[] {
  const G = groups(bars, tf);
  const g = G.groupOf[i];
  return G.full.slice(0, g).concat([agg(bars.slice(G.start[g], i + 1))]);
}

export interface TfState { bars: number; wt1: number; wt2: number; wt1Prev: number; mf: number; mfPrev: number; available: boolean; notBearish: boolean; mfUp: boolean }
export function tfState(bs: Bar[]): TfState {
  const w = wave(bs);
  const L = bs.length - 1;
  const s = { bars: bs.length, wt1: w.wt1[L], wt2: w.wt2[L], wt1Prev: w.wt1[L - 1], mf: w.mf[L], mfPrev: w.mf[L - 1] };
  const available = [s.wt1, s.wt2, s.wt1Prev].every(isFinite);
  // not bearish: wt1 above wt2, or wt1 turning up from oversold (previous wt1 <= -53)
  const notBearish = available && (s.wt1 > s.wt2 || (s.wt1 > s.wt1Prev && s.wt1Prev <= CIPHER_PARAMS.os));
  const mfUp = isFinite(s.mf) && isFinite(s.mfPrev) && (s.mf > 0 || s.mf > s.mfPrev);
  return { ...s, available, notBearish, mfUp };
}

export interface CipherSetup { a: number; dipLowA: number; dipLowB: number; wtLowA: number; wtLowB: number }

const minOf = (v: number[], from: number, to: number) => { let m = Infinity; for (let k = Math.max(0, from); k <= to; k++) if (isFinite(v[k])) m = Math.min(m, v[k]); return m; };
const maxOf = (v: number[], from: number, to: number) => { let m = -Infinity; for (let k = Math.max(0, from); k <= to; k++) if (isFinite(v[k])) m = Math.max(m, v[k]); return m; };

/**
 * Daily pieces at bar i for an earlier green dot A in [i - window, i - 1] that printed under a red
 * wave (mf < 0) in the lower half (wt1 < 0). Leg of A = [A - 10, A]; after A = (A, i].
 */
export function dailyPieces(lows: number[], w: Wave, i: number, window: number, leg: number, firstDipMax?: number) {
  const cands: { a: number; furtherDip: boolean; higherWtLow: boolean; mfTurningUp: boolean; dipLowA: number; dipLowB: number; wtLowA: number; wtLowB: number }[] = [];
  for (let a = i - 1; a >= Math.max(1, i - window); a--) {
    if (!greenDot(w, a) || !(w.mf[a] < 0) || !(w.wt1[a] < 0)) continue;
    const dipLowA = minOf(lows, a - leg, a), dipLowB = minOf(lows, a + 1, i);
    const wtLowA = minOf(w.wt1, a - leg, a), wtLowB = minOf(w.wt1, a + 1, i);
    // v1.1.0: the first leg's WaveTrend dip must have reached the extreme oversold line (e.g. ≤ −60)
    if (firstDipMax != null && !(wtLowA <= firstDipMax)) continue;
    cands.push({ a, dipLowA, dipLowB, wtLowA, wtLowB, furtherDip: dipLowB < dipLowA, higherWtLow: wtLowB > wtLowA, mfTurningUp: w.mf[i] > w.mf[i - 1] && w.mf[i] > w.mf[a] });
  }
  const score = (c: (typeof cands)[0]) => +c.furtherDip + +c.higherWtLow + +c.mfTurningUp;
  // best candidate: most pieces passing, most recent first
  const best = cands.reduce<(typeof cands)[0] | null>((m, c) => (m == null || score(c) > score(m) ? c : m), null);
  return { best, greenToday: greenDot(w, i), mfTurningUp: i > 0 && w.mf[i] > w.mf[i - 1] };
}

/** Exit pieces at bar i: red dot with wt2 >= 53, or bearish divergence (price higher high, WaveTrend lower high). */
export function exitPieces(highs: number[], w: Wave, i: number, window: number, leg: number) {
  const red = redDot(w, i);
  const redOb = red && w.wt2[i] >= CIPHER_PARAMS.ob;
  let bearDiv = false;
  if (red) {
    for (let r = i - 1; r >= Math.max(1, i - window) && !bearDiv; r--) {
      if (!redDot(w, r) || !(w.wt1[r] > 0)) continue;
      bearDiv = maxOf(highs, r + 1, i) > maxOf(highs, r - leg, r) && maxOf(w.wt1, r + 1, i) < maxOf(w.wt1, r - leg, r);
    }
  }
  return { red, redOb, bearDiv };
}

const dcache = new WeakMap<Bar[], { w: Wave; lows: number[]; highs: number[] }>();
/** Daily wave + lows/highs for a bar series, computed once. */
export function dailyOf(bars: Bar[]) {
  let c = dcache.get(bars);
  if (!c) { c = { w: wave(bars), lows: bars.map((b) => b.l), highs: bars.map((b) => b.h) }; dcache.set(bars, c); }
  return c;
}

/**
 * cipher_confluence@1.1.0 exit: the WaveTrend (wt1) closed at/above `level` at some bar from the entry bar through
 * bar i − 1, and closes back under it at bar i (sell at the next open). Completed bars only.
 */
export function waveExitAt(w: Wave, entryIdx: number, i: number, level: number): boolean {
  if (!(i > entryIdx) || !isFinite(w.wt1[i])) return false;
  return w.wt1[i] < level && maxOf(w.wt1, entryIdx, i - 1) >= level;
}
