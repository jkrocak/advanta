import { Bar } from './types';

/**
 * wolfe_wave@1.0.0 geometry (Bill Wolfe's five-point wedge, bullish side only; the paper portfolio is long-only).
 * Pure functions, no I/O. Every number lives in WOLFE_PARAMS and is frozen: a change is a new version, tested separately.
 * Nothing here was fitted to past data.
 */
export const WOLFE_PARAMS = Object.freeze({
  /** a swing point is the extreme of the 3 bars on each side */
  strength: 3,
  /** only swing points inside the last N sessions count */
  window: 120,
  /** point 1 to point 5 spans at least this many sessions */
  minSpan: 20,
  /** each leg (point to point) is at least this many sessions */
  minLeg: 3,
  /** stop = point 5 low minus this many ATR(14) */
  stopAtr: 0.25,
  /** the stop may be at most this far below the signal close (same 8% rail as the other daily strategies) */
  maxStopPct: 0.08,
  /** target (the 1–4 line) must be at least this many times the risk above the close */
  minRewardRisk: 1.5,
  minPrice: 5,
  /** sell at the next open after this many sessions held without the target */
  timeStopBars: 20,
});

export interface Pivot { i: number; p: number; kind: 'L' | 'H' }

/** Alternating swing points confirmed by bar `upTo` (a pivot at j needs bars j+1..j+strength), oldest first. */
export function swingPoints(bars: Bar[], upTo: number, from = 0, k = WOLFE_PARAMS.strength): Pivot[] {
  const raw: Pivot[] = [];
  for (let j = Math.max(k, from); j <= upTo - k; j++) {
    let isL = true, isH = true;
    for (let m = 1; m <= k; m++) {
      if (!(bars[j].l < bars[j - m].l) || !(bars[j].l <= bars[j + m].l)) isL = false;
      if (!(bars[j].h > bars[j - m].h) || !(bars[j].h >= bars[j + m].h)) isH = false;
    }
    if (isL === isH) continue; // neither, or an outside bar that is both (ambiguous: skipped)
    raw.push(isL ? { i: j, p: bars[j].l, kind: 'L' } : { i: j, p: bars[j].h, kind: 'H' });
  }
  const out: Pivot[] = [];
  for (const x of raw) {
    const last = out[out.length - 1];
    if (last && last.kind === x.kind) {
      if ((x.kind === 'L' && x.p < last.p) || (x.kind === 'H' && x.p > last.p)) out[out.length - 1] = x;
    } else out.push(x);
  }
  return out;
}

const lineAt = (a: Pivot, b: Pivot, x: number) => a.p + ((b.p - a.p) / (b.i - a.i)) * (x - a.i);

export interface WolfeRead {
  /** the last five alternating swing points were low, high, low, high, low */
  shape: boolean;
  /** point 5 was confirmed on the evaluated bar (it is the swing low exactly `strength` bars back) */
  fresh: boolean;
  pts: Pivot[] | null;
  order: boolean;       // point 3 < point 1, and point 1 < point 4 < point 2
  converging: boolean;  // the 2–4 line closes on the 1–3 line
  overshoot: boolean;   // point 5 below point 3 and below the 1–3 line
  spans: boolean;       // 20+ sessions overall, every leg 3+ sessions
  stop: number | null;
  target: number | null; // the 1–4 line at the next session
  line13AtP5: number | null;
  stopPct: number | null;
  rewardRisk: number | null;
}

/** Read the pattern at bar i. `atr` is ATR(14) at i. */
export function readWolfe(bars: Bar[], i: number, atr: number, P = WOLFE_PARAMS): WolfeRead {
  const none: WolfeRead = { shape: false, fresh: false, pts: null, order: false, converging: false, overshoot: false, spans: false, stop: null, target: null, line13AtP5: null, stopPct: null, rewardRisk: null };
  if (i < P.strength * 2 + 2) return none;
  const pv = swingPoints(bars, i, Math.max(0, i - P.window), P.strength);
  if (pv.length < 5) return none;
  const pts = pv.slice(-5);
  const shape = pts.map((x) => x.kind).join('') === 'LHLHL';
  if (!shape) return { ...none, pts };
  const [p1, p2, p3, p4, p5] = pts;
  const fresh = p5.i === i - P.strength;
  const order = p3.p < p1.p && p4.p < p2.p && p4.p > p1.p;
  // gap between the 2–4 line (through points 2 and 4) and the 1–3 line, at point 2 and at point 4
  const gap2 = p2.p - lineAt(p1, p3, p2.i);
  const gap4 = p4.p - lineAt(p1, p3, p4.i);
  const converging = gap2 > 0 && gap4 > 0 && gap4 < gap2;
  const l13 = lineAt(p1, p3, p5.i);
  const overshoot = p5.p < p3.p && p5.p < l13;
  const spans = p5.i - p1.i >= P.minSpan && p2.i - p1.i >= P.minLeg && p3.i - p2.i >= P.minLeg && p4.i - p3.i >= P.minLeg && p5.i - p4.i >= P.minLeg;
  const stop = isFinite(atr) ? p5.p - P.stopAtr * atr : null;
  const target = lineAt(p1, p4, i + 1);
  const c = bars[i].c;
  const stopPct = stop != null && c > 0 ? (c - stop) / c : null;
  const rewardRisk = stop != null && c > stop ? (target - c) / (c - stop) : null;
  return { shape, fresh, pts, order, converging, overshoot, spans, stop, target, line13AtP5: l13, stopPct, rewardRisk };
}
