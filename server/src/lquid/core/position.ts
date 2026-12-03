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
 * then the target; then close-based exits (strategy exit signal, time) are queued
 * for the next open. Stop beats target when both touch in one bar.
 */
export function stepPosition(st: PositionState, b: Bar, exitSignal: boolean, exit: ExitRules, isEntryBar = false): { price: number; reason: ExitReason } | null {
  if (st.pendingExit && !isEntryBar) return { price: b.o, reason: st.pendingExit };
  if (b.l <= st.stop) return { price: Math.min(st.stop, b.o), reason: 'stop' };
  if (st.target != null && b.h >= st.target) return { price: Math.max(st.target, b.o), reason: 'target' };
  st.barsHeld++;
  if (exitSignal) st.pendingExit = 'signal';
  else if (exit.timeStopBars != null && st.barsHeld >= exit.timeStopBars) st.pendingExit = 'time';
  return null;
}

/* ------------------------------------------------------------------------------------------------
 * Managed positions (range_reversion@1.0.0 and later versions). The locked v1.0.0 strategies keep
 * using openPosition / stepPosition above, unchanged (see golden/locked-golden.spec.ts).
 * ---------------------------------------------------------------------------------------------- */

export type ManagedExitReason = ExitReason | 'trail';

export interface ManagedPlan {
  stop: number; // per-trade stop price (from the signal)
  target: number | null; // partial-exit target price (null / NaN = none)
  atr: number; // ATR(14) frozen at the signal
  partialFrac: number; // share of the position sold at the target
  trailAtrMult: number; // trail = highest high since entry − mult × ATR (after the partial)
  timeStopBars: number; // sell all at the next open if the target was not hit after N sessions held
  maxBars: number; // hard cap on sessions held (remainder after the partial)
}

export interface ManagedState extends PositionState {
  managed: true;
  initialStop: number;
  sharesInitial: number;
  sharesOpen: number;
  partialDone: boolean;
  highSinceEntry: number;
  plan: ManagedPlan;
}

export type ManagedEvent = { kind: 'partial'; price: number; shares: number } | { kind: 'exit'; price: number; shares: number; reason: ManagedExitReason };

export function openManaged(entry: number, shares: number, plan: ManagedPlan): ManagedState {
  return { managed: true, entry, stop: plan.stop, initialStop: plan.stop, target: plan.target != null && isFinite(plan.target) ? plan.target : null, barsHeld: 0, pendingExit: null, sharesInitial: shares, sharesOpen: shares, partialDone: false, highSinceEntry: 0, plan: { ...plan } };
}

/** Shares sold at the target: the partial fraction rounded down, at least 1; a 1-share position sells everything. */
export const partialShares = (shares: number, frac: number) => (shares <= 1 ? shares : Math.min(shares, Math.max(1, Math.floor(shares * frac))));

/**
 * One completed daily bar for a managed position. Same conservative order as stepPosition:
 * 1. an exit decided at the last close fills at this open;
 * 2. the stop (initial, breakeven or trailing) — a gap through it fills at the open; stop beats target in one bar;
 * 3. the target (once): sell the partial at the target (or the open if it gapped above), move the stop to ≥ breakeven;
 *    the remainder is not re-tested against the new stop on the same bar (intrabar order unknown);
 * 4. at the close: update the highest high, raise the trailing stop (after the partial; only ever up) for the next
 *    session, and queue time exits (target not hit after timeStopBars, or maxBars held) for the next open.
 * `exitSignal` is a strategy close-based exit (none for range_reversion@1.0.0).
 */
export function stepManaged(st: ManagedState, b: Bar, exitSignal = false, isEntryBar = false): ManagedEvent[] {
  const ev: ManagedEvent[] = [];
  const exitAll = (price: number, reason: ManagedExitReason) => {
    ev.push({ kind: 'exit', price, shares: st.sharesOpen, reason });
    st.sharesOpen = 0;
    return ev;
  };
  if (st.pendingExit && !isEntryBar) return exitAll(b.o, st.pendingExit);
  if (b.l <= st.stop) return exitAll(Math.min(st.stop, b.o), st.partialDone && st.stop > st.initialStop ? 'trail' : 'stop');
  if (!st.partialDone && st.target != null && b.h >= st.target) {
    const price = Math.max(st.target, b.o);
    const n = partialShares(st.sharesOpen, st.plan.partialFrac);
    if (n >= st.sharesOpen) return exitAll(price, 'target');
    ev.push({ kind: 'partial', price, shares: n });
    st.sharesOpen -= n;
    st.partialDone = true;
    st.stop = Math.max(st.stop, st.entry); // breakeven on the remainder
  }
  st.barsHeld++;
  st.highSinceEntry = Math.max(st.highSinceEntry, b.h);
  if (st.partialDone) st.stop = Math.max(st.stop, st.highSinceEntry - st.plan.trailAtrMult * st.plan.atr);
  if (exitSignal) st.pendingExit = 'signal';
  else if ((!st.partialDone && st.barsHeld >= st.plan.timeStopBars) || st.barsHeld >= st.plan.maxBars) st.pendingExit = 'time';
  return ev;
}

/** Combined result of a managed trade: P&L over all fills and R against the initial risk. */
export function managedResult(entry: number, initialStop: number, sharesInitial: number, fills: { shares: number; price: number }[]) {
  const pnl = fills.reduce((a, f) => a + f.shares * (f.price - entry), 0);
  const risk = sharesInitial * (entry - initialStop);
  return { pnl, r: risk > 0 ? pnl / risk : 0 };
}
