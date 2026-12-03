import { Bar } from './types';
import { ExitRules } from './strategies';

export type ExitReason = 'stop' | 'target' | 'signal' | 'time';

export interface PositionState {
  entry: number; // fill incl. costs
  stop: number;
  target: number | null;
  barsHeld: number;
  pendingExit: ExitReason | null; // decided at a close, filled next open
}

export function openPosition(entry: number, exit: ExitRules): PositionState {
  return { entry, stop: entry * (1 - exit.stopLossPct), target: exit.profitTargetPct != null ? entry * (1 + exit.profitTargetPct) : null, barsHeld: 0, pendingExit: null };
}

/**
 * One completed daily bar. Conservative order: an exit decided at the last
 * close fills at this open; then the stop (gap through fills at the open);
 * then the target; then close-based exits (5-day-average, time) are queued
 * for the next open. Stop beats target when both touch in one bar.
 */
export function stepPosition(st: PositionState, b: Bar, sma5: number, exit: ExitRules, isEntryBar = false): { price: number; reason: ExitReason } | null {
  if (st.pendingExit && !isEntryBar) return { price: b.o, reason: st.pendingExit };
  if (b.l <= st.stop) return { price: Math.min(st.stop, b.o), reason: 'stop' };
  if (st.target != null && b.h >= st.target) return { price: Math.max(st.target, b.o), reason: 'target' };
  st.barsHeld++;
  if (exit.exitOnCloseAboveSma5 && isFinite(sma5) && b.c > sma5) st.pendingExit = 'signal';
  else if (exit.timeStopBars != null && st.barsHeld >= exit.timeStopBars) st.pendingExit = 'time';
  return null;
}
