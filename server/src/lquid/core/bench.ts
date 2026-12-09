/**
 * Bench ledger mechanics (docs/strategy-lifecycle.md): a bench strategy is paper traded with the SAME signals, fills and
 * exits as an active sleeve (it calls the same decideDailyFill, stepPosition and stepManaged), but against its own
 * virtual $10,000 book with nothing else in it. So each trade is sized by the strategy's own risk rule (0.5% of
 * $10,000 to the stop, at most 5% of it in one stock) and never uses, or is limited by, the shared portfolio's cash,
 * sleeve or total caps. Bench trades are never written to the portfolio account, the ledger, the floor or the walls.
 *
 * Differences from an active sleeve (documented, deliberate): no news veto, no skeptic check, no entry-selection tilt,
 * no strategy weight, and no cap skips. The comparison number is R, which does not depend on size.
 * Pure functions, no I/O.
 */
import { StrategyConfig } from './strategies';
import { decideDailyFill, FillDecision } from './open-fill';
import { PORTFOLIO_ALLOC_V1 } from './portfolio';
import { ManagedState, managedResult, PositionState, stepManaged, stepPosition } from './position';
import { Bar } from './types';

export const BENCH_EQUITY = 10_000;

export interface BenchTrade {
  status: 'pending' | 'open' | 'closed' | 'cancelled';
  strategyId: string;
  entry?: number;
  shares?: number;
  state?: PositionState | ManagedState;
  partials?: { date: string; shares: number; price: number; reason: string }[];
  entryDate?: string;
  exitDate?: string;
  exit?: number;
  exitReason?: string;
  pnl?: number;
  r?: number;
  lastClose?: number;
  mark?: number;
}

/** Fill a pending bench signal at the session open: same rules as the portfolio, on an empty $10,000 book. */
export function fillBench(o: { symbol: string; maxEntry?: number | null; plan?: any }, cfg: StrategyConfig, open: number | null, costPerSide: number): FillDecision {
  return decideDailyFill(o, cfg, open, { equity: BENCH_EQUITY, cash: BENCH_EQUITY, holdings: [], paused: false, held: () => false }, PORTFOLIO_ALLOC_V1, costPerSide, 'cancel', null);
}

/**
 * One completed daily bar for an open bench trade (isEntryBar: the session it was filled at the open). Mutates `t`.
 * `sig` is the strategy's close-based exit signal on this bar. Returns true when the trade closed on this bar.
 */
export function stepBench(t: BenchTrade, bar: Bar, sig: boolean, cfg: StrategyConfig, d: string, costPerSide: number, isEntryBar = false): boolean {
  const px = (raw: number) => raw * (1 - costPerSide);
  const st = t.state as PositionState;
  if ((st as ManagedState).managed) {
    const ms: ManagedState = { ...(t.state as ManagedState), plan: { ...(t.state as ManagedState).plan } };
    const evs = stepManaged(ms, bar, sig, isEntryBar);
    t.state = ms;
    for (const e of evs) {
      if (e.kind === 'partial') {
        t.partials = [...(t.partials ?? []), { date: d, shares: e.shares, price: px(e.price), reason: 'target (partial)' }];
        t.shares = ms.sharesOpen;
      } else {
        const last = px(e.price);
        const fills = [...(t.partials ?? []).map((p) => ({ shares: p.shares, price: p.price })), { shares: e.shares, price: last }];
        const res = managedResult(ms.entry, ms.initialStop, ms.sharesInitial, fills);
        const avg = fills.reduce((a, f) => a + f.shares * f.price, 0) / ms.sharesInitial;
        Object.assign(t, { status: 'closed', exitDate: d, exit: avg, exitReason: e.reason, pnl: res.pnl, r: res.r, lastClose: last, mark: last, shares: ms.sharesInitial });
        return true;
      }
    }
    if (t.status === 'open') Object.assign(t, { lastClose: bar.c, mark: bar.c });
    return false;
  }
  const next: PositionState = { ...st };
  const ex = stepPosition(next, bar, sig, cfg.exit, isEntryBar);
  t.state = next;
  if (ex) {
    const p = px(ex.price);
    Object.assign(t, { status: 'closed', exitDate: d, exit: p, exitReason: ex.reason, pnl: (t.shares ?? 0) * (p - next.entry), r: (p - next.entry) / (next.entry * cfg.exit.stopLossPct), lastClose: p, mark: p });
    return true;
  }
  Object.assign(t, { lastClose: bar.c, mark: bar.c });
  return false;
}
