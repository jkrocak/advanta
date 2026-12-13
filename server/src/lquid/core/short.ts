/**
 * Short side on the bench (docs/SHORT-SIDE-SPEC.md, short_side@1.0.0). Pure functions, no I/O.
 *
 * Mirrored, SEPARATE functions: nothing here is called for a long strategy, and the long code paths (decideDailyFill,
 * stepPosition, stepManaged, sizeEntry, fillBench, stepBench) are untouched. Bench only: a short trade lives in the bench
 * ledger on its own virtual $10,000 and never touches the portfolio account, its cash, caps or the floor.
 */
import { StrategyConfig } from './strategies';
import { PORTFOLIO_ALLOC_V1 } from './portfolio';
import { BENCH_EQUITY } from './bench';
import { Bar } from './types';

export const SHORT_SIDE_VERSION = 'short_side@1.0.0';
/** Estimated borrow fee: 1% a year of the entry value, per calendar day held. An estimate, not a quote (spec). */
export const BORROW_FEE_ANNUAL = 0.01;

export type ShortExitReason = 'stop' | 'target' | 'time';
export interface ShortState {
  side: 'short';
  entry: number; // fill price received (after cost)
  stop: number; // above the entry
  initialStop: number;
  target: number | null; // below the entry
  barsHeld: number;
  pendingExit: ShortExitReason | null;
  timeStopBars: number;
}

export type ShortFill =
  | { kind: 'fill'; open: number; entry: number; shares: number; st: ShortState }
  | { kind: 'drop'; reason: string };

export const isShort = (cfg: Pick<StrategyConfig, 'side'>) => cfg.side === 'short';

/**
 * Sell short at the session open. Cancel when the open is at or above the stop (a gap up through it) or at or below the
 * target. Size: risk 0.5% of $10,000 to the stop, at most 5% of $10,000 in the stock; fewer than 1 share = skip.
 */
export function fillShort(o: { plan?: any }, cfg: StrategyConfig, open: number | null, costPerSide: number): ShortFill {
  if (open == null || !(open > 0)) return { kind: 'drop', reason: 'no bar for this session (stale data)' };
  const stop = o.plan?.stop, target = o.plan?.target;
  if (!(stop > 0) || !(target > 0)) return { kind: 'drop', reason: 'signal has no stop or target plan' };
  if (open >= stop) return { kind: 'drop', reason: `opened ${open.toFixed(2)}, at or above the stop ${stop.toFixed(2)}` };
  if (open <= target) return { kind: 'drop', reason: `opened ${open.toFixed(2)}, at or below the target ${target.toFixed(2)}` };
  const entry = open * (1 - costPerSide);
  const risk = stop - entry;
  if (!(risk > 0)) return { kind: 'drop', reason: 'no risk room after costs' };
  const shares = Math.min(Math.floor((BENCH_EQUITY * cfg.risk.riskPerTrade) / risk), Math.floor((BENCH_EQUITY * PORTFOLIO_ALLOC_V1.maxPositionPct) / entry));
  if (shares < 1) return { kind: 'drop', reason: 'less than one share at the risk and position limits' };
  const timeStopBars = cfg.exit.timeStopBars ?? Infinity;
  return { kind: 'fill', open, entry, shares, st: { side: 'short', entry, stop, initialStop: stop, target, barsHeld: 0, pendingExit: null, timeStopBars } };
}

/**
 * One completed daily bar for an open short. Same conservative order as the long side:
 * 1. an exit queued at the last close covers at this open;
 * 2. the stop: if the high reaches it, cover at max(stop, open) (a gap up through it fills at the open); the stop wins
 *    when the bar also touches the target;
 * 3. the target: if the low reaches it, cover at min(target, open) (a gap down past it fills at the open);
 * 4. at the close: count the session; after timeStopBars sessions held, cover at the next open.
 * Returns the raw cover price and reason, or null.
 */
export function stepShort(st: ShortState, b: Bar, isEntryBar = false): { price: number; reason: ShortExitReason } | null {
  if (st.pendingExit && !isEntryBar) return { price: b.o, reason: st.pendingExit };
  if (b.h >= st.stop) return { price: Math.max(st.stop, b.o), reason: 'stop' };
  if (st.target != null && b.l <= st.target) return { price: Math.min(st.target, b.o), reason: 'target' };
  st.barsHeld++;
  if (st.barsHeld >= st.timeStopBars) st.pendingExit = 'time';
  return null;
}

/** Calendar days between two YYYY-MM-DD dates (0 for the same day). */
export const calendarDays = (from: string, to: string) => Math.max(0, Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - Date.parse(`${from.slice(0, 10)}T12:00:00Z`)) / 864e5));

/** Result of a closed short: cover price after cost, borrow fee, P&L and R against the initial risk (side-aware). */
export function shortResult(st: ShortState, shares: number, rawCover: number, costPerSide: number, entryDate: string, exitDate: string) {
  const cover = rawCover * (1 + costPerSide);
  const borrowFee = st.entry * shares * BORROW_FEE_ANNUAL * calendarDays(entryDate, exitDate) / 365;
  const pnl = shares * (st.entry - cover) - borrowFee;
  const risk = shares * (st.initialStop - st.entry);
  return { cover, borrowFee, pnl, r: risk > 0 ? pnl / risk : 0 };
}

/** A bench short trade record (the same document shape as a long bench trade, plus side and borrowFee). */
export interface BenchShortTrade {
  status: 'pending' | 'open' | 'closed' | 'cancelled';
  side?: 'short';
  entry?: number;
  shares?: number;
  state?: ShortState;
  entryDate?: string;
  exitDate?: string;
  exit?: number;
  exitReason?: string;
  pnl?: number;
  r?: number;
  borrowFee?: number;
  lastClose?: number;
  mark?: number;
}

/** Step an open bench short on one bar; mutates `t`. Returns true when it closed on this bar. */
export function stepBenchShort(t: BenchShortTrade, bar: Bar, d: string, costPerSide: number, isEntryBar = false): boolean {
  const st: ShortState = { ...(t.state as ShortState) };
  const x = stepShort(st, bar, isEntryBar);
  t.state = st;
  if (x) {
    const res = shortResult(st, t.shares ?? 0, x.price, costPerSide, t.entryDate ?? d, d);
    Object.assign(t, { status: 'closed', exitDate: d, exit: res.cover, exitReason: x.reason, pnl: res.pnl, r: res.r, borrowFee: res.borrowFee, lastClose: res.cover, mark: res.cover });
    return true;
  }
  Object.assign(t, { lastClose: bar.c, mark: bar.c });
  return false;
}
