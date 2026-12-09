/**
 * portfolio_alloc@1.0.0: one shared paper portfolio (Jeremy, t2327u, 2026-12-03).
 *
 * Every strategy is a SLEEVE that draws from the same equity and cash. Strategy entry/exit rules are unchanged;
 * only sizing and "is there room?" go through this module. Pure functions, no I/O, so the paper service and the
 * tests use exactly the same decisions. All limits live in PORTFOLIO_ALLOC_V1 (the one place to change them; a
 * change is a new version, applied forward only).
 */
export interface PortfolioAlloc {
  id: 'portfolio_alloc';
  version: string;
  startingEquity: number;
  /** one trade at cost: at most this share of total equity */
  maxPositionPct: number;
  /** one sleeve (strategy) at cost: at most this share of total equity */
  maxSleevePct: number;
  /** everything invested (market value): at most this share, so cash is always >= 1 - this */
  maxDeployedPct: number;
  /** all intraday (1h / 4h) sleeves together, at cost */
  maxIntradayPct: number;
  /** total open risk to stops */
  maxOpenRiskPct: number;
  /** one stock across all sleeves (market value) */
  maxStockPct: number;
  /** new entries pause after this drawdown from the portfolio high-water mark */
  drawdownPause: number;
  /** fixed ranking rule when signals compete for room (never discretionary) */
  rank: 'sleeve_then_score';
  /** sleeve priority: older sleeves first (the pre-registered v1.0 set, then later versions, then intraday) */
  sleeveOrder: string[];
}

export const PORTFOLIO_ALLOC_V1: PortfolioAlloc = Object.freeze({
  id: 'portfolio_alloc',
  version: '1.0.0',
  startingEquity: 10000,
  maxPositionPct: 0.05,
  maxSleevePct: 0.2,
  maxDeployedPct: 0.8,
  maxIntradayPct: 0.15,
  maxOpenRiskPct: 0.04,
  maxStockPct: 0.15,
  drawdownPause: 0.1,
  rank: 'sleeve_then_score',
  sleeveOrder: Object.freeze(['pullback_rsi2', 'base_breakout', 'pead', 'cipher_confluence', 'range_reversion', 'cipher_confluence_v1_1', 'range_reversion_1h', 'range_reversion_4h', 'double7_pullback', 'high52_momentum', 'wolfe_wave', 'session_model']) as unknown as string[],
}) as PortfolioAlloc;

export const PORTFOLIO_ACCOUNT = 'portfolio';
/** First session of the shared portfolio (it opens on this close; the per-strategy accounts are archived). */
export const PORTFOLIO_START = '2026-12-02';
export const allocKey = (a: PortfolioAlloc = PORTFOLIO_ALLOC_V1) => `${a.id}@${a.version}`;

/** One open position or reservation as the allocator sees it. */
export interface Holding {
  sleeve: string;
  symbol: string;
  /** shares x entry (what the sleeve cap and the intraday cap count) */
  cost: number;
  /** shares x latest price (what the cash floor and the per-stock cap count) */
  value: number;
  /** shares x (entry - stop), never negative */
  risk: number;
  intraday: boolean;
  /** a planned daily entry waiting for the next open (holds its room until it fills or is dropped) */
  reserved?: boolean;
}
export interface Book {
  /** cash + market value of open positions (reservations are not spent yet) */
  equity: number;
  cash: number;
  holdings: Holding[];
  paused: boolean;
}
export interface SizeReq {
  sleeve: string;
  symbol: string;
  entry: number;
  stop: number;
  riskPerTrade: number;
  intraday: boolean;
  /**
   * strategy_weighting@1.0.0 (core/weighting.ts, docs/strategy-weighting.md): multiplier on the risk-per-trade budget
   * only (strategy weight x sector tilt). Every cap below still applies unchanged, so it can never size past them.
   * Missing, non-finite or out of range = 1 (clamped to 0.375..1.875).
   */
  weight?: number;
}
export type CapName = 'risk per trade' | 'position cap' | 'sleeve full' | 'intraday cap' | 'cash floor' | 'stock cap' | 'open risk cap';
export interface SizeOut {
  shares: number;
  /** the limit that set the size (or stopped the trade) */
  binding: CapName | 'portfolio paused' | 'bad stop';
  /** shares allowed by each limit, for the record */
  limits: Partial<Record<CapName, number>>;
  /** filled in when shares < 1: plain-language skip reason */
  skip?: string;
  /** the weight multiplier used on the risk budget, present only when the caller passed one (1 = neutral) */
  weight?: number;
}

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

/** Plain-language skip reasons (shown on screen and stored on the order). */
export function skipText(b: SizeOut['binding'], A: PortfolioAlloc = PORTFOLIO_ALLOC_V1): string {
  switch (b) {
    case 'sleeve full': return `sleeve full (${pct(A.maxSleevePct)} of equity per strategy)`;
    case 'intraday cap': return `intraday cap (${pct(A.maxIntradayPct)} for all 1h / 4h sleeves)`;
    case 'cash floor': return `cash floor (keep at least ${pct(1 - A.maxDeployedPct)} in cash)`;
    case 'stock cap': return `stock cap (${pct(A.maxStockPct)} in one stock across sleeves)`;
    case 'open risk cap': return `open risk cap (${pct(A.maxOpenRiskPct)} of equity to stops)`;
    case 'position cap': return `position cap (${pct(A.maxPositionPct)} per trade) allows less than 1 share`;
    case 'risk per trade': return 'risk budget allows less than 1 share';
    case 'portfolio paused': return `portfolio paused (${pct(A.drawdownPause)} drawdown rule)`;
    default: return 'stop at or above the entry';
  }
}

/**
 * Shares for one entry: the smallest of every limit. Each limit is the room left after what is already open
 * AND reserved, so caps hold whatever order sleeves trade in.
 */
export const WEIGHT_BOUNDS: readonly [number, number] = Object.freeze([0.375, 1.875]) as unknown as readonly [number, number];
export const safeWeight = (w: unknown) => {
  const x = Number(w);
  return Number.isFinite(x) && x > 0 ? Math.min(WEIGHT_BOUNDS[1], Math.max(WEIGHT_BOUNDS[0], x)) : 1;
};

export function sizeEntry(book: Book, q: SizeReq, A: PortfolioAlloc = PORTFOLIO_ALLOC_V1): SizeOut {
  const weight = q.weight == null ? 1 : safeWeight(q.weight);
  const w = q.weight == null ? {} : { weight };
  if (book.paused) return { shares: 0, binding: 'portfolio paused', limits: {}, skip: skipText('portfolio paused', A), ...w };
  const rps = q.entry - q.stop;
  if (!(rps > 0) || !(q.entry > 0)) return { shares: 0, binding: 'bad stop', limits: {}, skip: skipText('bad stop', A), ...w };
  const E = book.equity;
  const H = book.holdings;
  const sum = (f: (h: Holding) => boolean, g: (h: Holding) => number) => H.filter(f).reduce((s, h) => s + g(h), 0);
  const reservedCost = sum((h) => !!h.reserved, (h) => h.cost);
  const sh = (dollars: number, per: number) => Math.max(0, Math.floor(dollars / per + 1e-9));
  const limits: SizeOut['limits'] = {
    'risk per trade': sh(E * q.riskPerTrade * weight, rps),
    'position cap': sh(E * A.maxPositionPct, q.entry),
    'sleeve full': sh(E * A.maxSleevePct - sum((h) => h.sleeve === q.sleeve, (h) => h.cost), q.entry),
    'cash floor': sh(book.cash - reservedCost - E * (1 - A.maxDeployedPct), q.entry),
    'stock cap': sh(E * A.maxStockPct - sum((h) => h.symbol === q.symbol, (h) => h.value), q.entry),
    'open risk cap': sh(E * A.maxOpenRiskPct - sum(() => true, (h) => h.risk), rps),
  };
  if (q.intraday) limits['intraday cap'] = sh(E * A.maxIntradayPct - sum((h) => h.intraday, (h) => h.cost), q.entry);
  // ties: report the portfolio-level cap rather than the per-trade size
  const order: CapName[] = ['sleeve full', 'intraday cap', 'cash floor', 'stock cap', 'open risk cap', 'position cap', 'risk per trade'];
  let binding: CapName = 'risk per trade';
  let shares = Infinity;
  for (const k of order) {
    const v = limits[k];
    if (v != null && v < shares) { shares = v; binding = k; }
  }
  const out: SizeOut = { shares, binding, limits, ...w };
  if (shares < 1) out.skip = skipText(binding, A);
  return out;
}

export interface Rankable { sleeve: string; score?: number | null; symbol: string; /** selection tilt (strategy_weighting 1.1.0): score minus the bar shift; missing = the raw score (identical order) */ rank?: number | null }
/**
 * Fixed ranking when signals compete for room (portfolio_alloc@1.0.0): sleeve priority first (older sleeve first,
 * PORTFOLIO_ALLOC_V1.sleeveOrder), then the strategy's own signal score (higher first, as each strategy already
 * ranked its own signals), then symbol A→Z. Reward:risk is not used because four of the six daily rule sets state
 * no fixed target, so it is undefined for most signals.
 */
export function rankSignals<T extends Rankable>(xs: T[], A: PortfolioAlloc = PORTFOLIO_ALLOC_V1): T[] {
  const pri = (s: string) => { const i = A.sleeveOrder.indexOf(s); return i < 0 ? 999 : i; };
  return [...xs].sort((a, b) => pri(a.sleeve) - pri(b.sleeve) || (b.rank ?? b.score ?? -Infinity) - (a.rank ?? a.score ?? -Infinity) || a.symbol.localeCompare(b.symbol));
}

export function bookEquity(cash: number, holdings: Holding[]) {
  return cash + holdings.filter((h) => !h.reserved).reduce((s, h) => s + h.value, 0);
}

/** Add a holding for a fill (or a reservation) so the next decision in the same pass sees it. */
export function addHolding(book: Book, h: Holding, spend: boolean) {
  book.holdings.push(h);
  if (spend) book.cash -= h.cost;
}

/** Drawdown rule on the whole portfolio. Returns the pause reason when it trips. */
export function drawdownCheck(equity: number, hwm: number, A: PortfolioAlloc = PORTFOLIO_ALLOC_V1): string | null {
  return equity < hwm * (1 - A.drawdownPause) ? `portfolio equity ${equity.toFixed(0)} is more than ${pct(A.drawdownPause)} below its high-water mark ${hwm.toFixed(0)}; new entries paused until reviewed` : null;
}

let lockChain: Promise<unknown> = Promise.resolve();
/** Serialize every change to the shared portfolio (the nightly job and the market-hours loop share one cash). */
export function withPortfolioLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lockChain.then(fn, fn);
  lockChain = run.catch(() => undefined);
  return run;
}

/**
 * history_gate@1.0.0 (t2335u): the Cipher family reads monthly and weekly WaveTrend and a 3-year volume shelf, so a
 * signal on a stock with under 2 years of daily history (the shelf's documented low-confidence line) is recorded as
 * vetoed ("low confidence") and never traded. The rule outputs are unchanged; this is a data-sufficiency veto like the news veto.
 */
export const HISTORY_GATE = Object.freeze({ id: 'history_gate', version: '1.0.0', minYears: 2, kinds: Object.freeze(['cipher_confluence']) as unknown as string[] });
export const historyYears = (firstDate: string, lastDate: string) => (Date.parse(lastDate.slice(0, 10)) - Date.parse(firstDate.slice(0, 10))) / (365.25 * 864e5);
export function historyGate(kind: string, firstDate: string, lastDate: string): string | null {
  if (!HISTORY_GATE.kinds.includes(kind)) return null;
  const y = historyYears(firstDate, lastDate);
  return y < HISTORY_GATE.minYears ? `low confidence: ${y.toFixed(1)} years of history (under ${HISTORY_GATE.minYears}); the monthly/weekly WaveTrend and the 3-year shelf can't be read reliably` : null;
}
