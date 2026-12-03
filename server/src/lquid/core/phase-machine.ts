import { Bar } from './types';
import { computeIndicators, IndicatorSet, sma } from './indicators';
import { periodBars } from './cipher';
import { BasingMemo, PHASE_PARAMS, PhaseParams, phaseModel, StockPhase } from './phase-model';

/**
 * Phase state machine per timeframe (phase_sm@1.0.0, docs/LQUID-PHASE-MODEL-SPEC.md §6a/§6b). Record only.
 *
 * The stateless classifier (phaseModel) reads one bar at a time. The machine accepts a new phase only after the
 * classifier has returned it for `dwell` consecutive completed bars (hysteresis), and only along allowed transitions;
 * any other change goes through UNCLEAR first. Completed phases become blocks in the block ledger.
 *
 * Weekly and monthly use the same rules on completed weekly / monthly bars built from the daily bars. Their bar
 * counts are the daily counts converted (5 sessions = 1 week, 21 sessions = 1 month, rounded, minimum 2), except
 * the trend averages, which follow the spec: 10/40 weeks (= 50/200 days) and 10/20 months. Nothing was tuned.
 */
export const PHASE_SM_VERSION = 'phase_sm@1.0.0';
export type Timeframe = 'day' | 'week' | 'month';

export interface TfSpec { params: PhaseParams; maFast: number; maSlow: number; dwell: number; minBars: number }
const conv = (n: number, per: number) => Math.max(2, Math.round(n / per));
const scaled = (per: number): PhaseParams => ({
  ...PHASE_PARAMS,
  pivotSide: conv(PHASE_PARAMS.pivotSide, per),
  pivotLookback: conv(PHASE_PARAMS.pivotLookback, per),
  slopeBars: conv(PHASE_PARAMS.slopeBars, per),
  peakLookback: conv(PHASE_PARAMS.peakLookback, per),
  rangeBars: conv(PHASE_PARAMS.rangeBars, per),
  recoveryLookback: conv(PHASE_PARAMS.recoveryLookback, per),
  channelSide: conv(PHASE_PARAMS.channelSide, per),
  channelLookback: conv(PHASE_PARAMS.channelLookback, per),
  advanceLookback: conv(PHASE_PARAMS.advanceLookback, per),
});
export const TF_SPECS: Record<Timeframe, TfSpec> = {
  day: { params: PHASE_PARAMS, maFast: 50, maSlow: 200, dwell: 5, minBars: 250 },
  week: { params: scaled(5), maFast: 10, maSlow: 40, dwell: 3, minBars: 60 },
  month: { params: scaled(21), maFast: 10, maSlow: 20, dwell: 2, minBars: 36 },
};

/** Allowed direct transitions (spec §6a). Anything else goes through UNCLEAR; UNCLEAR may go anywhere. */
export const ALLOWED: Record<StockPhase, StockPhase[]> = {
  UPTREND: ['TOPPING', 'DOWNTREND', 'UNCLEAR'],
  TOPPING: ['UPTREND', 'DOWNTREND', 'UNCLEAR'],
  DOWNTREND: ['BASING_ON_SHELF', 'UNCLEAR'],
  BASING_ON_SHELF: ['EARLY_RECOVERY', 'DOWNTREND', 'UNCLEAR'],
  EARLY_RECOVERY: ['UPTREND', 'BASING_ON_SHELF', 'UNCLEAR'],
  UNCLEAR: ['UPTREND', 'TOPPING', 'DOWNTREND', 'BASING_ON_SHELF', 'EARLY_RECOVERY'],
};

/** Persistent per symbol + timeframe. Dates, not indices, so a moving history window cannot shift it. */
export interface MachineState { phase: StockPhase; since: string; candidate: StockPhase | null; count: number; lastDate: string | null; nRead: number; nShelf: number }
export interface Block {
  tf: Timeframe;
  phase: StockPhase;
  start: string;
  end: string;
  bars: number;
  startClose: number;
  endClose: number;
  changePct: number;
  high: number;
  low: number;
  rangeAtr: number | null; // (high − low) ÷ ATR at the end of the block
  relVolume: number | null; // mean volume in the block ÷ mean volume of the 50 bars before it
  shelfShare: number; // share of bars in the block whose shelf check passed
  next: StockPhase | null; // phase the machine moved to (null while open)
  completed: boolean;
}

export interface RawRead { d: string; phase: StockPhase; shelf: boolean }

/** Classifier reads on timeframe bars `tb` from index `from` (completed bars only; no look-ahead). */
export function rawReads(tb: Bar[], spec: TfSpec, from = 0): { reads: RawRead[]; ind: IndicatorSet } {
  const ind = tfIndicators(tb, spec);
  const memo: BasingMemo = new Map();
  const reads: RawRead[] = [];
  for (let i = Math.max(0, from); i < tb.length; i++) {
    if (i + 1 < spec.maSlow) { reads.push({ d: tb[i].d, phase: 'UNCLEAR', shelf: false }); continue; }
    const r = phaseModel(tb, ind, i, spec.params, memo);
    reads.push({ d: tb[i].d, phase: r.phase, shelf: r.checks.shelf.pass });
  }
  return { reads, ind };
}

/** Indicators with the timeframe's trend averages in the sma50 / sma200 slots (the classifier reads those names). */
export function tfIndicators(tb: Bar[], spec: TfSpec): IndicatorSet {
  const ind = computeIndicators(tb);
  if (spec.maFast === 50 && spec.maSlow === 200) return ind;
  return { ...ind, sma50: sma(ind.close, spec.maFast), sma200: sma(ind.close, spec.maSlow) };
}

export function initialState(): MachineState {
  return { phase: 'UNCLEAR', since: '', candidate: null, count: 0, lastDate: null, nRead: 0, nShelf: 0 };
}

/**
 * Step the machine through raw reads (aligned with bars tb[offset + k]). Returns the new state and the blocks that
 * were completed during this run plus the still-open block. Pure and incremental: feeding reads in two parts gives
 * the same result as feeding them at once.
 */
export function stepMachine(st0: MachineState, reads: RawRead[], tb: Bar[], offset: number, ind: IndicatorSet, tf: Timeframe, dwell: number) {
  const st: MachineState = { ...st0 };
  const completed: Block[] = [];
  const idxOf = (d: string) => { const k = tb.findIndex((x) => x.d >= d); return k < 0 ? tb.length - 1 : k; };
  let sinceIdx = st.since ? idxOf(st.since) : offset;
  const blockOf = (endIdx: number, next: StockPhase | null): Block => {
    const a = Math.max(0, sinceIdx), b = Math.max(a, endIdx);
    const seg = tb.slice(a, b + 1);
    const hi = Math.max(...seg.map((x) => x.h)), lo = Math.min(...seg.map((x) => x.l));
    const before = tb.slice(Math.max(0, a - 50), a);
    const vb = before.length ? before.reduce((s, x) => s + x.v, 0) / before.length : NaN;
    const vs = seg.reduce((s, x) => s + x.v, 0) / seg.length;
    const atr = ind.atr14[b];
    return {
      tf, phase: st.phase, start: tb[a].d, end: tb[b].d, bars: b - a + 1,
      startClose: tb[a].c, endClose: tb[b].c, changePct: tb[b].c / tb[a].c - 1, high: hi, low: lo,
      rangeAtr: isFinite(atr) && atr > 0 ? (hi - lo) / atr : null,
      relVolume: isFinite(vb) && vb > 0 ? vs / vb : null,
      shelfShare: st.nRead ? st.nShelf / st.nRead : 0,
      next, completed: next != null,
    };
  };
  reads.forEach((r, k) => {
    const idx = offset + k;
    if (st.lastDate && r.d <= st.lastDate) return; // already processed (idempotent re-runs)
    if (!st.lastDate) { st.since = r.d; sinceIdx = idx; }
    st.lastDate = r.d;
    st.nRead++;
    if (r.shelf) st.nShelf++;
    if (r.phase === st.phase) { st.candidate = null; st.count = 0; return; }
    if (r.phase === st.candidate) st.count++;
    else { st.candidate = r.phase; st.count = 1; }
    if (st.count < dwell) return;
    const target: StockPhase = ALLOWED[st.phase].includes(r.phase) ? r.phase : 'UNCLEAR';
    // the new phase starts where the confirming run began
    const startIdx = idx - (target === r.phase ? st.count - 1 : 0);
    const endIdx = Math.max(sinceIdx, startIdx - 1);
    completed.push(blockOf(endIdx, target));
    st.phase = target; sinceIdx = Math.min(idx, Math.max(endIdx + 1, startIdx)); st.since = tb[sinceIdx].d;
    st.nRead = 0; st.nShelf = 0;
    if (target === r.phase) { st.candidate = null; st.count = 0; }
  });
  const open = st.lastDate ? blockOf(offset + reads.length - 1, null) : null;
  return { state: st, completed, open };
}

/** Full pass for one symbol and timeframe from daily bars (used for seeding and in tests). */
export function runTimeframe(daily: Bar[], tf: Timeframe, maxBars?: number) {
  const spec = TF_SPECS[tf];
  const tb = tf === 'day' ? daily : periodBars(daily, tf);
  if (tb.length < spec.minBars) return { available: false as const, bars: tb.length, minBars: spec.minBars };
  const from = maxBars ? Math.max(0, tb.length - maxBars) : 0;
  const { reads, ind } = rawReads(tb, spec, from);
  const r = stepMachine(initialState(), reads, tb, from, ind, tf, spec.dwell);
  return { available: true as const, bars: tb.length, ...r };
}

/** Higher-timeframe label for a lower-timeframe phase (record only; spec §6a). */
export function htfLabel(lower: StockPhase, higher: StockPhase | null): string | null {
  if (!higher) return null;
  if ((lower === 'UPTREND' || lower === 'EARLY_RECOVERY') && (higher === 'DOWNTREND' || higher === 'TOPPING')) return 'counter-trend rally';
  if (lower === 'DOWNTREND' && (higher === 'UPTREND' || higher === 'EARLY_RECOVERY')) return 'pullback inside a higher-timeframe uptrend';
  if (higher === 'BASING_ON_SHELF') return 'inside a higher-timeframe base';
  if (lower === higher) return 'aligned with the higher timeframe';
  return null;
}
