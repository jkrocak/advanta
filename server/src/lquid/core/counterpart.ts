import { IBar, hash01 } from './intraday';
import { computeIndicators } from './indicators';
import { managedResult, ManagedState, openManaged, stepManaged } from './position';

/**
 * Counterpart metric (Jeremy, Dec 4 2026). Each REAL range_reversion trade carries a logged comparison: a seeded random
 * stock bought at the same bar open as the real trade, with the same stop / target geometry (the same % distances from
 * its own entry), the same management and the same costs, and the same dollars at work. Its hypothetical result (exit,
 * P&L, R) is stored on the real position's record (`counterpart`). It is NOT an account: no cash, no orders, no
 * positions of its own, nothing on the floor. It replaces the retired random_1h / random_4h shadow accounts as the
 * "does the setup beat chance?" test. Pure functions, no I/O.
 */
export const COUNTERPART_VERSION = 'counterpart_v1';
/** Real trades that entered before this instant (the metric went live ~10 PM CT, Dec 4 2026) are flagged `backfilled`. */
export const COUNTERPART_LIVE_FROM = Date.parse('2026-12-05T04:00:00Z');

export interface CounterpartRecord {
  v: string;
  symbol: string;
  seed: string; // the string hashed (hash01) to pick the stock
  poolSize: number; // stocks the pick was made from (a bar at the entry time, minus the real stock and other counterparts at that time)
  entryDate: string; // same bar as the real entry
  entryT: number;
  entry: number; // that stock's open of the entry bar + cost per side
  shares: number; // same dollars as the real trade
  stopPct: number; // the real trade's stop distance from its entry (fraction of entry)
  targetPct: number | null; // the real trade's target distance from its entry
  stop0: number;
  target0: number | null;
  atr: number; // the counterpart stock's own ATR(14) at the signal bar (trail uses it)
  state: ManagedState;
  partials: { date: string; shares: number; price: number; reason: string }[];
  lastT: number;
  lastClose: number;
  status: 'open' | 'closed';
  exitDate?: string;
  exit?: number; // average over all exit fills
  exitReason?: string;
  pnl: number | null; // closed: realized $; open: unrealized $ at lastClose (partials included)
  r: number | null;
  pct: number | null; // pnl / dollars at work
  backfilled?: boolean; // computed after the fact from stored bars (the real trade pre-dates this metric)
}

/** The real trade, as much of it as the counterpart needs. */
export interface RealTrade { strategyId: string; symbol: string; entry: number; entryT: number; shares: number; state: { initialStop: number; target: number | null; sharesInitial: number; plan: { partialFrac: number; trailAtrMult: number; timeStopBars: number; maxBars: number } } }

export const counterpartSeed = (strategyId: string, entryT: number, symbol: string) => `${COUNTERPART_VERSION}|${strategyId}|${entryT}|${symbol}`;

/** Deterministic pick: sorted pool, hash01(seed). Same input, same stock. */
export function pickCounterpart(seed: string, pool: string[]): string | null {
  const p = [...pool].sort();
  return p.length ? p[Math.floor(hash01(seed) * p.length)] : null;
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Open the counterpart at its own bar `bar` (the entry bar) and run that bar's intrabar check, exactly as the engine does. */
export function openCounterpart(real: RealTrade, symbol: string, bar: IBar, atr: number, cost: number, meta: { seed: string; poolSize: number; backfilled?: boolean }): CounterpartRecord | null {
  const stopPct = (real.entry - real.state.initialStop) / real.entry;
  if (!(stopPct > 0) || !(bar.o > 0)) return null;
  const targetPct = fin(real.state.target) ? (real.state.target - real.entry) / real.entry : null;
  const entry = bar.o * (1 + cost);
  const shares = Math.max(1, Math.round((real.shares > 0 ? (real.state.sharesInitial * real.entry) / entry : 1)));
  const stop = entry * (1 - stopPct), target = targetPct != null ? entry * (1 + targetPct) : null;
  const plan = { stop, target, atr: fin(atr) && atr > 0 ? atr : entry * stopPct / 2, partialFrac: real.state.plan.partialFrac, trailAtrMult: real.state.plan.trailAtrMult, timeStopBars: real.state.plan.timeStopBars, maxBars: real.state.plan.maxBars };
  const rec: CounterpartRecord = {
    v: COUNTERPART_VERSION, symbol, seed: meta.seed, poolSize: meta.poolSize, entryDate: bar.d, entryT: bar.t, entry, shares, stopPct, targetPct, stop0: stop, target0: target, atr: plan.atr,
    state: openManaged(entry, shares, plan), partials: [], lastT: bar.t, lastClose: bar.c, status: 'open', pnl: null, r: null, pct: null, ...(meta.backfilled ? { backfilled: true } : {}),
  };
  step(rec, bar, cost, true);
  return rec;
}

function step(c: CounterpartRecord, bar: IBar, cost: number, isEntryBar: boolean) {
  const st = c.state;
  for (const e of stepManaged(st, bar, false, isEntryBar)) {
    const px = e.price * (1 - cost);
    if (e.kind === 'partial') c.partials.push({ date: bar.d, shares: e.shares, price: px, reason: 'target (partial)' });
    else {
      const fills = [...c.partials, { shares: e.shares, price: px }];
      const res = managedResult(st.entry, st.initialStop, st.sharesInitial, fills);
      Object.assign(c, { status: 'closed', exitDate: bar.d, exit: fills.reduce((s, f) => s + f.shares * f.price, 0) / st.sharesInitial, exitReason: e.reason, pnl: res.pnl, r: res.r, pct: res.pnl / (st.sharesInitial * st.entry), lastClose: px });
    }
  }
  c.lastT = bar.t;
  if (c.status === 'open') {
    c.lastClose = bar.c;
    const fills = [...c.partials, { shares: st.sharesOpen, price: bar.c }];
    const res = managedResult(st.entry, st.initialStop, st.sharesInitial, fills);
    c.pnl = res.pnl; c.r = res.r; c.pct = res.pnl / (st.sharesInitial * st.entry);
  }
}

/** Feed completed bars (ascending) with t > lastT and t <= cutoff. Returns how many were applied. Mutates `c`. */
export function advanceCounterpart(c: CounterpartRecord, bars: IBar[], cutoff: number, cost: number): number {
  let n = 0;
  if (c.status !== 'open') return 0;
  for (const b of bars) {
    if (b.t <= c.lastT || b.t > cutoff) continue;
    step(c, b, cost, false);
    n++;
    if (c.status !== 'open') break;
  }
  return n;
}

/**
 * Strategy versus counterpart over the CLOSED real trades whose counterpart is also closed (like for like): total $ and
 * average R of each, and how many pairs the strategy won. Open pairs are counted but not compared.
 */
export function compareCounterparts(rows: { r?: number | null; pnl?: number | null; counterpart?: Pick<CounterpartRecord, 'status' | 'r' | 'pnl'> | null }[]) {
  const withCp = rows.filter((x) => x.counterpart);
  const pairs = withCp.filter((x) => x.counterpart!.status === 'closed' && fin(x.r) && fin(x.counterpart!.r));
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
  const avg = (a: number[]) => (a.length ? sum(a) / a.length : null);
  return {
    trades: rows.length,
    withCounterpart: withCp.length,
    pairs: pairs.length,
    strategy: { pnl: pairs.length ? sum(pairs.map((x) => x.pnl ?? 0)) : null, avgR: avg(pairs.map((x) => x.r as number)) },
    counterpart: { pnl: pairs.length ? sum(pairs.map((x) => x.counterpart!.pnl ?? 0)) : null, avgR: avg(pairs.map((x) => x.counterpart!.r as number)) },
    strategyWins: pairs.filter((x) => (x.r as number) > (x.counterpart!.r as number)).length,
  };
}

/** Wilder ATR(14) of a stock at bar i (no bar after i is read). */
const atrAt = (bars: IBar[], i: number): number => computeIndicators(bars.slice(0, i + 1)).atr14[i];

/**
 * One pass over the real range_reversion positions (read from the portfolio account): open a counterpart for each real
 * trade that has none (a new trade, or an older one: `backfilled`), and advance every open counterpart through the
 * completed bars up to `cutoff`. Returns the changed records only; the caller stores them on the real positions
 * (`counterpart`) and nothing else. `series` = completed bars per symbol for the rung (ascending).
 * `taken` = counterpart symbols already used per entry time (so two trades at one bar never share a counterpart).
 */
export function computeCounterparts(
  rows: { _id: any; strategyId: string; symbol: string; entry: number; entryDate: string; state: any; counterpart?: CounterpartRecord | null; createdAtMs?: number }[],
  series: Map<string, IBar[]>,
  cutoff: number,
  cost: number,
  taken: Map<number, Set<string>> = new Map(),
  isBackfill: (row: { entryT: number }) => boolean = () => false,
): { _id: any; strategyId: string; symbol: string; counterpart: CounterpartRecord; created: boolean }[] {
  const idx = new Map<string, Map<number, number>>();
  const at = (sym: string) => { let m = idx.get(sym); if (!m) { m = new Map((series.get(sym) ?? []).map((b, i) => [b.t, i])); idx.set(sym, m); } return m; };
  const out: { _id: any; strategyId: string; symbol: string; counterpart: CounterpartRecord; created: boolean }[] = [];
  const todo = [...rows].sort((a, b) => a.entryDate.localeCompare(b.entryDate) || a.symbol.localeCompare(b.symbol));
  for (const row of todo) {
    let cp = row.counterpart && row.counterpart.v ? row.counterpart : null;
    if (cp && cp.status !== 'open') continue;
    if (!cp) {
      const rb = series.get(row.symbol) ?? [];
      const i = rb.findIndex((b) => b.d === row.entryDate);
      if (i < 0 || !row.state?.plan || !(row.state.initialStop > 0)) continue; // bar history no longer covers the entry: leave it unrecorded
      const entryT = rb[i].t;
      const tk = taken.get(entryT) ?? new Set<string>();
      const pool = [...series.keys()].filter((s) => s !== row.symbol && !tk.has(s) && at(s).has(entryT));
      const seed = counterpartSeed(row.strategyId, entryT, row.symbol);
      const sym = pickCounterpart(seed, pool);
      if (!sym) continue;
      const cb = series.get(sym)!, ci = at(sym).get(entryT)!;
      const real: RealTrade = { strategyId: row.strategyId, symbol: row.symbol, entry: row.entry, entryT, shares: row.state.sharesInitial, state: row.state };
      cp = openCounterpart(real, sym, cb[ci], atrAt(cb, Math.max(0, ci - 1)), cost, { seed, poolSize: pool.length, backfilled: isBackfill({ entryT }) });
      if (!cp) continue;
      tk.add(sym); taken.set(entryT, tk);
      advanceCounterpart(cp, cb, cutoff, cost);
      out.push({ _id: row._id, strategyId: row.strategyId, symbol: row.symbol, counterpart: cp, created: true });
    } else if (advanceCounterpart(cp, series.get(cp.symbol) ?? [], cutoff, cost) > 0) {
      out.push({ _id: row._id, strategyId: row.strategyId, symbol: row.symbol, counterpart: cp, created: false });
    }
  }
  return out;
}
