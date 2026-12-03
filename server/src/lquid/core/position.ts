import { Bar } from './types';

export type ExitReason = 'stop' | 'target';

export interface PositionState {
  entry: number; // fill incl. costs
  stop: number;
  target: number;
}

export function openPosition(entry: number, stopLossPct: number, profitTargetPct: number): PositionState {
  return { entry, stop: entry * (1 - stopLossPct), target: entry * (1 + profitTargetPct) };
}

/**
 * One completed daily bar against fixed stop/target orders. Conservative:
 * a gap through the stop fills at the open; if stop and target are both
 * touched in the same bar, the stop is assumed to have filled first.
 */
export function stepPosition(st: PositionState, b: Bar): { price: number; reason: ExitReason } | null {
  if (b.l <= st.stop) return { price: Math.min(st.stop, b.o), reason: 'stop' };
  if (b.h >= st.target) return { price: Math.max(st.target, b.o), reason: 'target' };
  return null;
}
