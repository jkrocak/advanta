/**
 * Morning open-fill (paper only; approved by Jeremy 2026-12-04, docs/openfill/open-fill-spec.md).
 *
 * Daily signals are decided at the close and fill at the next open (PORTFOLIO-ALLOC.md "Timing"). The fill used to be
 * recorded only by the nightly run; the morning job now records it shortly after 09:30 ET at the REAL open (the first
 * 1-minute bar at or after 09:30 ET). Both paths use the same decision below, so ranking, sizing and caps are identical.
 * Pure functions, no I/O.
 */
import { Book, Holding, PortfolioAlloc, sizeEntry, skipText } from './portfolio';
import { openManaged, openPosition, ManagedState, PositionState } from './position';
import { StrategyConfig } from './strategies';
import { Quote, quoteIsToday } from './provisional';
import { capShares } from './skeptic';

/** Where a daily fill's price came from. */
export type FillSource = 'open-live' | 'nightly-bar';

/** Room and state the decision needs (the caller keeps cash and holdings current as fills happen). */
export interface FillBook {
  /** portfolio equity at the start of the pass (sizing basis, as the nightly has always used) */
  equity: number;
  cash: number;
  holdings: Holding[];
  /** the portfolio drawdown pause */
  paused: boolean;
  /** an open position in this sleeve already holds the stock */
  held: (symbol: string, sleeve: string) => boolean;
  /** strategy_weighting@1.0.0 multiplier for this order (core/weighting.ts); missing = no weighting (exactly the old sizing) */
  weight?: number;
}

export interface FillSizing { equity: number; binding: string; limits: Record<string, number>; reserved: number; weight?: number }
export type FillDecision =
  | { kind: 'fill'; open: number; entry: number; shares: number; binding: string; sizing: FillSizing; st: PositionState }
  | { kind: 'drop'; status: 'cancelled' | 'skipped'; reason: string; sizing?: FillSizing }
  /** morning only: no live open for this stock yet; the order stays pending (the nightly is the fallback) */
  | { kind: 'wait'; reason: string };

/**
 * One pending daily order at a given open: the exact rules of the nightly step 2 (unchanged): stale bar, paused,
 * already holding, above the buy zone, managed stop plan, gap at/below the stop, then sizeEntry and min(reserved, allowed).
 */
export function decideDailyFill(o: any, cfg: StrategyConfig, open: number | null, book: FillBook, A: PortfolioAlloc, costPerSide: number, missing: 'cancel' | 'wait', skeptic?: { mult: number } | null): FillDecision {
  if (open == null || !(open > 0)) return missing === 'wait' ? { kind: 'wait', reason: 'no live open yet (stale, holiday or fetch failed); stays pending for the nightly' } : { kind: 'drop', status: 'cancelled', reason: 'no bar for this session (stale data)' };
  if (book.paused) return { kind: 'drop', status: 'skipped', reason: skipText('portfolio paused', A) };
  if (book.held(o.symbol, cfg.id)) return { kind: 'drop', status: 'cancelled', reason: 'already holding in this sleeve' };
  if (o.maxEntry != null && open > o.maxEntry) return { kind: 'drop', status: 'cancelled', reason: `opened ${open.toFixed(2)}, above buy zone ${o.maxEntry.toFixed(2)}` };
  const entry = open * (1 + costPerSide);
  const managed = cfg.exit.managed;
  if (managed && !(o.plan?.stop > 0)) return { kind: 'drop', status: 'cancelled', reason: 'signal has no stop plan' };
  // cipher v1.1: the support stop is capped by the 8% rail measured from the actual fill
  const planStop = managed ? (cfg.exit.waveExitLevel != null ? Math.max(o.plan.stop, entry * (1 - cfg.exit.stopLossPct)) : o.plan.stop) : NaN;
  if (managed && open <= planStop) return { kind: 'drop', status: 'cancelled', reason: `opened ${open.toFixed(2)}, at or below the stop ${planStop.toFixed(2)}` };
  const st: PositionState = managed ? openManaged(entry, 0, { stop: planStop, target: o.plan.target ?? null, atr: o.plan.atr, ...managed }) : openPosition(entry, cfg.exit);
  const b: Book = { equity: book.equity, cash: book.cash, holdings: book.holdings, paused: false };
  const sz = sizeEntry(b, { sleeve: cfg.id, symbol: o.symbol, entry, stop: st.stop, riskPerTrade: cfg.risk.riskPerTrade, intraday: false, ...(book.weight != null ? { weight: book.weight } : {}) }, A);
  let shares = sz.shares;
  let binding: string = sz.binding;
  if (o.reserved?.shares > 0 && o.reserved.shares < shares) { shares = o.reserved.shares; binding = 'reserved size'; }
  // skeptic_v1 (docs/SKEPTIC.md): may only shrink the size the rules just chose; capShares never returns more than it is given
  if (skeptic && shares >= 1) {
    const cut = capShares(shares, skeptic);
    if (cut < shares) {
      if (cut < 1) return { kind: 'drop', status: 'skipped', reason: `skeptic REDUCE (×${skeptic.mult}) left less than one share of ${shares}` };
      shares = cut;
      binding = 'skeptic reduce';
    }
  }
  const sizing: FillSizing = { equity: book.equity, binding, limits: sz.limits as Record<string, number>, reserved: o.reserved?.shares ?? 0, ...(sz.weight != null ? { weight: sz.weight } : {}) };
  if (shares < 1) return { kind: 'drop', status: 'skipped', reason: sz.skip ?? 'no room', sizing };
  if ((st as ManagedState).managed) Object.assign(st, { sharesInitial: shares, sharesOpen: shares });
  return { kind: 'fill', open, entry, shares, binding, sizing, st };
}

/* ---------------- session clock (America/New_York) ---------------- */

const etFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
function et(t: number) {
  const p: Record<string, string> = {};
  for (const x of etFmt.formatToParts(new Date(t))) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour % 24, minute: +p.minute, weekday: p.weekday, hm: (+p.hour % 24) * 100 + +p.minute };
}
export const isWeekdayDate = (d: string) => { const wd = new Date(d + 'T12:00:00Z').getUTCDay(); return wd !== 0 && wd !== 6; };
export function prevWeekday(d: string): string {
  const t = new Date(d + 'T12:00:00Z');
  do t.setUTCDate(t.getUTCDate() - 1); while (t.getUTCDay() === 0 || t.getUTCDay() === 6);
  return t.toISOString().slice(0, 10);
}
/** The instant of hh:mm ET on date d (DST-safe). */
export function etInstant(d: string, hour: number, minute: number): number {
  const [y, m, day] = d.split('-').map(Number);
  let t = Date.UTC(y, m - 1, day, hour + 5, minute);
  for (let k = 0; k < 2; k++) {
    const p = et(t);
    const got = Date.UTC(+p.date.slice(0, 4), +p.date.slice(5, 7) - 1, +p.date.slice(8, 10), p.hour, p.minute);
    t += Date.UTC(y, m - 1, day, hour, minute) - got;
  }
  return t;
}
export const etDate = (t: number) => et(t).date;

/** Scheduler window for the morning job: weekdays 09:32–10:29 ET (8:32–9:29 CT). */
export const OPEN_FILL = Object.freeze({ fromHm: 932, toHm: 1030, maxAttempts: 3, retryGapMs: 5 * 60e3 });
export function openFillDue(now: Date): string | null {
  const p = et(now.getTime());
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return null;
  return p.hm >= OPEN_FILL.fromHm && p.hm < OPEN_FILL.toHm ? p.date : null;
}

/** LQUID_OPENFILL=off disables the morning job (the nightly still fills). Default on. */
export const openFillEnabled = (env: Record<string, string | undefined> = process.env) => String(env.LQUID_OPENFILL ?? 'on').toLowerCase() !== 'off';

/* ---------------- live open from Yahoo chart range=1d interval=1m ---------------- */

export type LiveOpen = { ok: true; open: number; t: number } | { ok: false; reason: string };

/**
 * The session open for date d: the first 1-minute bar at or after 09:30 ET with a real open. The quote must be from
 * d (quoteIsToday, as the provisional watch does); a holiday or a stale feed gives no open, never a guess.
 */
export function parseFirstMinuteOpen(json: any, d: string, now: Date): LiveOpen {
  const r = json?.chart?.result?.[0];
  if (!r) return { ok: false, reason: 'no chart data' };
  const q: Quote = { symbol: String(r.meta?.symbol ?? ''), price: r.meta?.regularMarketPrice ?? NaN, high: NaN, low: NaN, volume: 0, prevClose: null, time: (r.meta?.regularMarketTime ?? 0) * 1000 };
  if (etDate(now.getTime()) !== d) return { ok: false, reason: `not session ${d} now` };
  if (!quoteIsToday(q, now)) return { ok: false, reason: 'quote not from today (holiday or stale feed)' };
  const t0 = etInstant(d, 9, 30), t1 = etInstant(d, 16, 0);
  const ts: number[] = r.timestamp ?? [];
  const opens: (number | null)[] = r.indicators?.quote?.[0]?.open ?? [];
  for (let k = 0; k < ts.length; k++) {
    const t = ts[k] * 1000;
    if (t < t0 || t >= t1) continue;
    const o = opens[k];
    if (o != null && isFinite(o) && o > 0) return { ok: true, open: o, t };
  }
  return { ok: false, reason: 'no 1-minute bar at or after 09:30 ET yet' };
}

/* ---------------- which orders the morning job may fill ---------------- */

export type OpenFillPlan = { ok: true; signalDate: string; orders: any[] } | { ok: false; reason: string };

/**
 * The morning job fills only last night's pending daily orders, for today's session, and only when the nightly is
 * exactly one session behind today (it processed the previous weekday). Otherwise it leaves everything to the nightly:
 * a missed nightly, a day after a holiday, or a session the nightly already processed.
 */
export function openFillPlan(d: string, acct: any, pending: any[], dailyIds: string[], tradingMode: string): OpenFillPlan {
  if (tradingMode !== 'paper') return { ok: false, reason: `refused: TRADING_MODE is ${tradingMode}, only paper is supported` };
  if (!acct) return { ok: false, reason: 'no shared portfolio yet' };
  if (!isWeekdayDate(d)) return { ok: false, reason: `${d} is a weekend` };
  const last = String(acct.lastProcessedDate ?? '');
  if (last >= d) return { ok: false, reason: `the nightly already processed ${last}` };
  if (last !== prevWeekday(d)) return { ok: false, reason: `the nightly is behind (last processed ${last}, expected ${prevWeekday(d)}); left to the nightly` };
  const orders = pending.filter((o) => o.status === 'pending' && o.side === 'buy' && dailyIds.includes(o.strategyId) && o.signalDate === last);
  if (!orders.length) return { ok: false, reason: `no pending daily orders from ${last}` };
  return { ok: true, signalDate: last, orders };
}
