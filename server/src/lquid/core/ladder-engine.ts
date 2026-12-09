import { ladderShares, IBar, hash01 } from './intraday';
import { managedResult, ManagedPlan, ManagedState, openManaged, stepManaged } from './position';

/**
 * Intraday paper engine for the timeframe ladder (1h / 4h rungs). Pure and in-memory: the service loads the
 * account, feeds it completed bars in time order, and persists what changed.
 *
 * Fill model (docs/LQUID-TIMEFRAME-LADDER.md §3):
 * - signals are decided on a COMPLETED bar; the order fills at that symbol's NEXT bar open ± cost per side;
 * - stops/targets are tested on bar high/low; when one bar touches both the stop wins; a gap through the stop fills
 *   at the open (stepManaged, same code as the daily range_reversion account);
 * - no fill on a stale bar (next bar more than `staleMs` after the signal bar) or on a missing bar;
 * - nothing ever reads a bar after the one being processed (bars are fed one timestamp at a time).
 */
export interface LadderRules {
  startingEquity: number;
  riskPerTrade: number; // tier budget (B = 0.25%)
  maxPositionPct: number; // 15% per stock
  minCashReserve: number; // 20%
  maxOpenRisk: number; // 4% total open risk to stops
  maxEntriesPerDay: number; // 10
  maxEntriesPerStockPerDay: number; // 2
  drawdownPause: number; // 10%
  costPerSide: number; // 5 bp
  staleMs: number;
}
export interface LPos {
  _id?: any;
  symbol: string;
  signalDate: string;
  entryDate: string;
  entry: number;
  shares: number;
  state: ManagedState;
  partials: { date: string; shares: number; price: number; reason: string }[];
  lastClose: number;
  status: 'open' | 'closed';
  exitDate?: string;
  exit?: number;
  finalExit?: number;
  exitReason?: string;
  pnl?: number;
  r?: number;
  notes?: string[];
  context?: any;
  news?: any;
  dirty?: boolean;
}
export interface LOrder {
  _id?: any;
  symbol: string;
  signalDate: string;
  signalT: number;
  refPrice: number;
  maxEntry: number | null;
  score: number;
  plan: { stop: number; target: number | null; atr: number; rewardRisk: number };
  notes: string[];
  status: 'pending' | 'filled' | 'cancelled' | 'vetoed' | 'skipped';
  statusReason?: string;
  fillDate?: string;
  fillPrice?: number;
  shares?: number;
  context?: any;
  news?: any;
  /** skeptic_v1 verdict (docs/SKEPTIC.md): only ever shrinks the size or blocks the order */
  skeptic?: any;
  /** strategy_weighting 1.1.0 entry-selection record (adjusted = the ranking score); absent = raw score */
  selection?: any;
  dirty?: boolean;
}
export interface LLedger { date: string; kind: 'buy' | 'sell' | 'note'; symbol?: string; shares?: number; price?: number; amount?: number; cashAfter: number; memo: string }
export interface LAccount {
  name: string;
  cash: number;
  hwm: number;
  paused: boolean;
  pauseReason?: string | null;
  lastT: number;
  lastDate: string;
  positions: LPos[]; // open (and closed during this pass)
  orders: LOrder[]; // pending (and changed during this pass)
  entries: Record<string, { total: number; bySym: Record<string, number> }>; // per session date
  ledger: LLedger[]; // new rows this pass
  equity: Record<string, { equity: number; cash: number; positionsValue: number; hwm: number }>; // per session date
  log: string[];
}
/**
 * Shared-portfolio hook (portfolio_alloc@1.0.0): when given, sizing and room come from the portfolio (all sleeves,
 * one cash), the account's own cash/caps/drawdown rule are not used, and an entry with no room is recorded as
 * 'skipped' with the portfolio's reason. The service keeps `a.cash` equal to the portfolio cash.
 */
export interface PortfolioHook {
  size: (o: LOrder, entry: number) => { shares: number; binding: string; skip?: string };
  onFill?: (o: LOrder, p: LPos) => void;
}
export type SignalFn = (symbol: string, bar: IBar, i: number) => Omit<LOrder, 'status'> | null;

const openRisk = (a: LAccount) => a.positions.filter((p) => p.status === 'open').reduce((s, p) => s + p.shares * Math.max(0, p.entry - p.state.stop), 0);
const value = (a: LAccount) => a.positions.filter((p) => p.status === 'open').reduce((s, p) => s + p.shares * p.lastClose, 0);

/**
 * Advance one account by one bar timestamp T. `bars` maps symbol → { bar at T, index in its series }.
 * Order: (1) open positions vs this bar, (2) pending orders fill at this bar's open, (3) mark to market and the
 * drawdown pause, (4) new signals at this bar's close (filled at the symbol's next bar).
 */
export function stepAccount(a: LAccount, T: number, bars: Map<string, { bar: IBar; i: number }>, R: LadderRules, plan: Omit<ManagedPlan, 'stop' | 'target' | 'atr'>, signal: SignalFn | null, pf?: PortfolioHook): Omit<LOrder, 'status'>[] {
  const cost = R.costPerSide;
  const sess = [...bars.values()][0]?.bar.s;
  // 1) open positions
  for (const p of a.positions) {
    if (p.status !== 'open') continue;
    const x = bars.get(p.symbol);
    if (!x) continue;
    const st = p.state;
    for (const e of stepManaged(st, x.bar, false, false)) {
      const px = e.price * (1 - cost);
      a.cash += e.shares * px;
      if (e.kind === 'partial') {
        p.partials.push({ date: x.bar.d, shares: e.shares, price: px, reason: 'target (partial)' });
        p.shares = st.sharesOpen;
        a.ledger.push({ date: x.bar.d, kind: 'sell', symbol: p.symbol, shares: e.shares, price: px, amount: e.shares * px, cashAfter: a.cash, memo: 'target (partial)' });
      } else {
        const fills = [...p.partials, { shares: e.shares, price: px }];
        const res = managedResult(st.entry, st.initialStop, st.sharesInitial, fills);
        Object.assign(p, { status: 'closed', exitDate: x.bar.d, exit: fills.reduce((s, f) => s + f.shares * f.price, 0) / st.sharesInitial, finalExit: px, exitReason: e.reason, pnl: res.pnl, r: res.r, lastClose: px, shares: st.sharesInitial });
        a.ledger.push({ date: x.bar.d, kind: 'sell', symbol: p.symbol, shares: e.shares, price: px, amount: e.shares * px, cashAfter: a.cash, memo: e.reason });
        a.log.push(`${a.name} ${x.bar.d} SELL ${e.shares} ${p.symbol} @ ${px.toFixed(2)} (${e.reason}; trade ${res.r.toFixed(2)}R)`);
      }
    }
    if (p.status === 'open') p.lastClose = x.bar.c;
    p.dirty = true;
  }
  // 2) pending entries fill at this bar's open (highest score first)
  const eqStart = R.startingEquity;
  for (const o of a.orders.filter((o) => o.status === 'pending').sort((x, y) => (y.selection?.adjusted ?? y.score) - (x.selection?.adjusted ?? x.score))) {
    const x = bars.get(o.symbol);
    if (!x || !(x.bar.t > o.signalT)) continue;
    const cancel = (why: string) => { Object.assign(o, { status: 'cancelled', statusReason: why, dirty: true }); a.log.push(`${a.name} ${x.bar.d} skip ${o.symbol}: ${why}`); };
    if (x.bar.t - o.signalT > R.staleMs) { cancel('stale: next bar too far after the signal'); continue; }
    if (a.paused) { if (pf) { Object.assign(o, { status: 'skipped', statusReason: 'portfolio paused (drawdown rule)', dirty: true }); a.log.push(`${a.name} ${x.bar.d} skip ${o.symbol}: portfolio paused`); } else cancel('account paused (drawdown rule)'); continue; }
    if (a.positions.some((p) => p.status === 'open' && p.symbol === o.symbol)) { cancel('already holding'); continue; }
    const day = (a.entries[x.bar.s] ??= { total: 0, bySym: {} });
    if (day.total >= R.maxEntriesPerDay) { cancel(`daily entry cap (${R.maxEntriesPerDay}) reached`); continue; }
    if ((day.bySym[o.symbol] ?? 0) >= R.maxEntriesPerStockPerDay) { cancel(`per-stock daily cap (${R.maxEntriesPerStockPerDay}) reached`); continue; }
    if (o.maxEntry != null && x.bar.o > o.maxEntry) { cancel(`opened ${x.bar.o.toFixed(2)}, above the buy zone ${o.maxEntry.toFixed(2)}`); continue; }
    if (x.bar.o <= o.plan.stop) { cancel(`opened ${x.bar.o.toFixed(2)}, at or below the stop ${o.plan.stop.toFixed(2)}`); continue; }
    const entry = x.bar.o * (1 + cost);
    const sz = pf ? pf.size(o, entry) : ladderShares({ equity: eqStart, cash: a.cash, entry, stop: o.plan.stop, riskPerTrade: R.riskPerTrade, maxPositionPct: R.maxPositionPct, minCashReserve: R.minCashReserve, openRisk: openRisk(a), maxOpenRisk: R.maxOpenRisk });
    if (sz.shares < 1) {
      if (pf) { Object.assign(o, { status: 'skipped', statusReason: (sz as any).skip ?? sz.binding, dirty: true }); a.log.push(`${a.name} ${x.bar.d} skip ${o.symbol}: ${(sz as any).skip ?? sz.binding}`); } else cancel(`no capacity (${sz.binding})`);
      continue;
    }
    a.cash -= sz.shares * entry;
    day.total++;
    day.bySym[o.symbol] = (day.bySym[o.symbol] ?? 0) + 1;
    Object.assign(o, { status: 'filled', fillDate: x.bar.d, fillPrice: entry, shares: sz.shares, dirty: true });
    a.ledger.push({ date: x.bar.d, kind: 'buy', symbol: o.symbol, shares: sz.shares, price: entry, amount: -sz.shares * entry, cashAfter: a.cash, memo: `${a.name} entry (size limited by ${sz.binding})` });
    a.log.push(`${a.name} ${x.bar.d} BUY ${sz.shares} ${o.symbol} @ ${entry.toFixed(2)} stop ${o.plan.stop.toFixed(2)}`);
    const st = openManaged(entry, sz.shares, { stop: o.plan.stop, target: o.plan.target, atr: o.plan.atr, ...plan });
    const p: LPos = { symbol: o.symbol, signalDate: o.signalDate, entryDate: x.bar.d, entry, shares: sz.shares, state: st, partials: [], lastClose: x.bar.c, status: 'open', notes: o.notes, context: o.context, news: o.news, dirty: true };
    a.positions.push(p);
    pf?.onFill?.(o, p);
    // the entry bar itself: stop / target can trigger intrabar
    for (const e of stepManaged(st, x.bar, false, true)) {
      const px = e.price * (1 - cost);
      a.cash += e.shares * px;
      if (e.kind === 'partial') {
        p.partials.push({ date: x.bar.d, shares: e.shares, price: px, reason: 'target (partial)' });
        p.shares = st.sharesOpen;
        a.ledger.push({ date: x.bar.d, kind: 'sell', symbol: p.symbol, shares: e.shares, price: px, amount: e.shares * px, cashAfter: a.cash, memo: 'target (partial)' });
      } else {
        const fills = [...p.partials, { shares: e.shares, price: px }];
        const res = managedResult(st.entry, st.initialStop, st.sharesInitial, fills);
        Object.assign(p, { status: 'closed', exitDate: x.bar.d, exit: fills.reduce((s, f) => s + f.shares * f.price, 0) / st.sharesInitial, finalExit: px, exitReason: e.reason, pnl: res.pnl, r: res.r, lastClose: px, shares: st.sharesInitial });
        a.ledger.push({ date: x.bar.d, kind: 'sell', symbol: p.symbol, shares: e.shares, price: px, amount: e.shares * px, cashAfter: a.cash, memo: e.reason });
      }
    }
  }
  // 3) mark to market + drawdown pause (shared portfolio: done once for the whole portfolio by the service)
  if (pf) {
    a.lastT = T;
    const any0 = [...bars.values()][0];
    if (any0) a.lastDate = any0.bar.d;
    return signalsAt(a, bars, signal);
  }
  const eq = a.cash + value(a);
  a.hwm = Math.max(a.hwm, eq);
  if (sess) a.equity[sess] = { equity: eq, cash: a.cash, positionsValue: eq - a.cash, hwm: a.hwm };
  if (!a.paused && eq < a.hwm * (1 - R.drawdownPause)) {
    a.paused = true;
    a.pauseReason = `equity ${eq.toFixed(0)} is more than ${(R.drawdownPause * 100).toFixed(0)}% below the high-water mark ${a.hwm.toFixed(0)}; new entries paused until reviewed`;
    a.ledger.push({ date: [...bars.values()][0]?.bar.d ?? '', kind: 'note', cashAfter: a.cash, memo: a.pauseReason });
  }
  a.lastT = T;
  const any = [...bars.values()][0];
  if (any) a.lastDate = any.bar.d;
  return signalsAt(a, bars, signal);
}

/** 4) signals at this close */
function signalsAt(a: LAccount, bars: Map<string, { bar: IBar; i: number }>, signal: SignalFn | null): Omit<LOrder, 'status'>[] {
  const out: Omit<LOrder, 'status'>[] = [];
  if (a.paused || !signal) return out;
  for (const [s, x] of bars) {
    if (a.positions.some((p) => p.status === 'open' && p.symbol === s) || a.orders.some((o) => o.status === 'pending' && o.symbol === s)) continue;
    const sig = signal(s, x.bar, x.i);
    if (sig) out.push(sig);
  }
  return out;
}

/**
 * Random-entry control (matched): for every signal the strategy account produced at bar T, pick one stock at
 * random (deterministic hash of T, the strategy's symbol and the account name) among the stocks with a bar at T,
 * and give it the same geometry: stop and target at the same % distance from its close (the trail uses that stock's
 * own ATR(14), as the strategy does). Same sizing, costs, caps and exits. Only the stock choice is random, so the control answers "does
 * the setup pick better stocks than chance at the same moments?".
 */
export function controlOrders(name: string, T: number, leader: Omit<LOrder, 'status'>[], bars: Map<string, { bar: IBar; i: number }>, atrOf: (s: string, i: number) => number): Omit<LOrder, 'status'>[] {
  const syms = [...bars.keys()].sort();
  const out: Omit<LOrder, 'status'>[] = [];
  const taken = new Set<string>();
  for (const o of leader) {
    const pool = syms.filter((s) => !taken.has(s));
    if (!pool.length) break;
    const s = pool[Math.floor(hash01(`${name}|${T}|${o.symbol}`) * pool.length)];
    taken.add(s);
    const x = bars.get(s)!;
    const c = x.bar.c;
    const stopPct = (o.refPrice - o.plan.stop) / o.refPrice;
    const tgtPct = o.plan.target != null ? (o.plan.target - o.refPrice) / o.refPrice : null;
    const atr = atrOf(s, x.i);
    out.push({
      symbol: s,
      signalDate: x.bar.d,
      signalT: x.bar.t,
      refPrice: c,
      maxEntry: o.maxEntry != null ? c * (o.maxEntry / o.refPrice) : null,
      score: o.score,
      plan: { stop: c * (1 - stopPct), target: tgtPct != null ? c * (1 + tgtPct) : null, atr: isFinite(atr) ? atr : (o.plan.atr / o.refPrice) * c, rewardRisk: o.plan.rewardRisk },
      notes: [`random control for ${o.symbol} (${o.signalDate})`, `stop −${(stopPct * 100).toFixed(1)}%${tgtPct != null ? `, target +${(tgtPct * 100).toFixed(1)}%` : ''}`],
    });
  }
  return out;
}
