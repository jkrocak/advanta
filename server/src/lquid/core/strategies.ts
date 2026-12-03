import { Bar, EarningsEvent, Setup } from './types';
import { IndicatorSet, priorHigh, priorLow } from './indicators';

/**
 * Versioned, locked strategy configs. Rules come from published sources and
 * are NOT tuned on historical data. A rule change ships as a new version;
 * every order/position records the version it ran under.
 */
export interface RiskRails {
  startingEquity: number;
  riskPerTrade: number; // fraction of equity risked to the stop
  maxPositionPct: number;
  minCashReserve: number;
  drawdownPause: number;
}

export interface ExitRules {
  stopLossPct: number; // protective stop below fill
  profitTargetPct: number | null; // fixed target above fill
  exitOnCloseAboveSma5: boolean; // decided at close, sell next open
  timeStopBars: number | null; // sell next open after N sessions held
}

interface ConfigBase {
  id: string;
  version: string;
  name: string;
  short: string;
  locked: true;
  source: string[];
  rulesText: { entry: string[]; exit: string[]; notes?: string[] };
  exit: ExitRules;
  risk: RiskRails;
}

export interface BreakoutConfig extends ConfigBase {
  kind: 'base_breakout';
  rules: { baseMinBars: number; baseMaxDepth: number; breakoutVolumeMult: number; buyZonePct: number; requireStockUptrend: boolean; requireMarketUptrend: boolean };
}

export interface PullbackConfig extends ConfigBase {
  kind: 'pullback_rsi2';
  rules: { trendSma: 200; maxRsi2: number; minPrice: number };
}

export interface PeadConfig extends ConfigBase {
  kind: 'pead';
  rules: { minSurprisePct: number; minAbnormalReaction: number; minReactionVolumeMult: number; requireAboveSma200: boolean };
}

export type StrategyConfig = BreakoutConfig | PullbackConfig | PeadConfig;

/** Same rails for every strategy so results are comparable. */
export const RISK_RAILS: RiskRails = Object.freeze({ startingEquity: 10000, riskPerTrade: 0.005, maxPositionPct: 0.15, minCashReserve: 0.2, drawdownPause: 0.1 });
const STOP = 0.08;

const deepFreeze = <T>(o: T): T => {
  Object.values(o as any).forEach((v) => v && typeof v === 'object' && deepFreeze(v));
  return Object.freeze(o);
};

export const BASE_BREAKOUT_V1: BreakoutConfig = deepFreeze({
  kind: 'base_breakout',
  id: 'base_breakout',
  version: '1.0.0',
  name: 'Flat-base breakout on volume',
  short: 'Breakout',
  locked: true,
  source: [
    "William J. O'Neil, How to Make Money in Stocks (CAN SLIM): flat base of at least 5 weeks, correction no deeper than ~15%, buy as price clears the pivot (base high) on volume at least 40–50% above average, buy no more than 5% past the pivot, cut every loss at 7–8% below the buy, take most gains at 20–25%.",
    "Trend filter (stock above rising 50-day and 200-day averages) per the same uptrend requirement and Mark Minervini's Trend Template (Trade Like a Stock Market Wizard).",
    "Market filter: only buy when the general market is in an uptrend (O'Neil's 'M'); proxied by SPY above its 200-day average.",
  ],
  rulesText: {
    entry: [
      'Market in an uptrend: SPY closes above its 200-day average.',
      'Stock in an uptrend: close above the 50-day average, and the 50-day above the 200-day.',
      'Base: over the prior 25 trading days (~5 weeks) the high-to-low range is no deeper than 15%. The base high is the pivot.',
      'Today it closes above the pivot for the first time, on volume at least 1.4× its 50-day average.',
      'Buy at the next open, only if it opens no more than 5% above the pivot.',
    ],
    exit: ['Stop 8% below the fill.', 'Target 20% above the fill.'],
  },
  rules: { baseMinBars: 25, baseMaxDepth: 0.15, breakoutVolumeMult: 1.4, buyZonePct: 0.05, requireStockUptrend: true, requireMarketUptrend: true },
  exit: { stopLossPct: STOP, profitTargetPct: 0.2, exitOnCloseAboveSma5: false, timeStopBars: null },
  risk: RISK_RAILS,
});

export const PULLBACK_RSI2_V1: PullbackConfig = deepFreeze({
  kind: 'pullback_rsi2',
  id: 'pullback_rsi2',
  version: '1.0.0',
  name: 'RSI(2) pullback in an uptrend',
  short: 'Pullback',
  locked: true,
  source: [
    'Larry Connors & Cesar Alvarez, Short Term Trading Strategies That Work (2008), "The 2-Period RSI": the stock is above its 200-day moving average; buy when the 2-period RSI closes below 5; exit on a close above the 5-day moving average. Liquidity: price above $5.',
    'Project risk rails (not from the book, which tests without stops): 8% protective stop and a 7-session time stop (Jeremy asked for both; the book holds until the 5-day-average exit).',
  ],
  rulesText: {
    entry: ['Close above the 200-day average.', '2-period RSI closes below 5 (short-term oversold pullback).', 'Price above $5.', 'Buy at the next open (the book buys at the close; we use the next open to avoid same-bar fills).'],
    exit: ['Sell at the next open after a close above the 5-day average.', 'Protective stop 8% below the fill.', 'Time stop: sell at the next open after 7 sessions held.'],
  },
  rules: { trendSma: 200, maxRsi2: 5, minPrice: 5 },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: true, timeStopBars: 7 },
  risk: RISK_RAILS,
});

export const PEAD_V1: PeadConfig = deepFreeze({
  kind: 'pead',
  id: 'pead',
  version: '1.0.0',
  name: 'Post-earnings announcement drift',
  short: 'Earnings drift',
  locked: true,
  source: [
    'Ball & Brown (1968); Bernard & Thomas (1989, 1990), Journal of Accounting Research / Journal of Accounting and Economics: prices keep drifting in the direction of an earnings surprise for ~60 trading days after the announcement.',
    'Chan, Jegadeesh & Lakonishok (1996), Journal of Finance, "Momentum Strategies": drift is strongest when both the earnings surprise and the announcement-period return are positive (2-day window, return relative to the market).',
    'Reaction volume and uptrend filter: Jeremy\'s brief ("gap up on heavy volume in an uptrend"); 1.5× 50-day average volume and close above the 200-day average, fixed before any data was looked at.',
  ],
  rulesText: {
    entry: [
      'Reported EPS beat the consensus estimate (data: Nasdaq earnings calendar — actual vs. forecast).',
      'Announcement reaction beat the market: stock return from the close before the announcement to the close of the next session minus SPY over the same window is positive.',
      'Reaction volume at least 1.5× the 50-day average on the announcement day or the day after.',
      'Close above the 200-day average.',
      'Buy at the next open after the 2-day reaction window.',
    ],
    exit: ['Hold up to 60 sessions (~one quarter), then sell at the next open.', 'Protective stop 8% below the fill.'],
  },
  rules: { minSurprisePct: 0, minAbnormalReaction: 0, minReactionVolumeMult: 1.5, requireAboveSma200: true },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 60 },
  risk: RISK_RAILS,
});

export const strategyKey = (s: StrategyConfig) => `${s.id}@${s.version}`;

export interface SignalContext {
  symbol: string;
  bars: Bar[];
  ind: IndicatorSet;
  idx: Map<string, number>;
  hi: number[];
  lo: number[];
  marketUp: (date: string) => boolean;
  marketClose: (date: string) => number;
  earnings: EarningsEvent[];
}

export function makeContext(
  symbol: string,
  bars: Bar[],
  ind: IndicatorSet,
  marketUp: (d: string) => boolean,
  marketClose: (d: string) => number = () => NaN,
  earnings: EarningsEvent[] = [],
): SignalContext {
  const n = BASE_BREAKOUT_V1.rules.baseMinBars;
  return { symbol, bars, ind, idx: new Map(bars.map((b, i) => [b.d, i])), hi: priorHigh(bars, n), lo: priorLow(bars, n), marketUp, marketClose, earnings };
}

export interface CheckItem {
  rule: string;
  pass: boolean;
  value: string;
}

export interface CheckResult {
  items: CheckItem[];
  allPass: boolean;
  setup: Setup | null;
  extra: Record<string, any>;
}

const f2 = (x: number) => (x != null && isFinite(x) ? x.toFixed(2) : 'n/a');
const pctS = (x: number) => (x != null && isFinite(x) ? `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%` : 'n/a');

export function evaluate(ctx: SignalContext, i: number, cfg: StrategyConfig): CheckResult {
  if (cfg.kind === 'base_breakout') return evalBreakout(ctx, i, cfg);
  if (cfg.kind === 'pullback_rsi2') return evalPullback(ctx, i, cfg);
  return evalPead(ctx, i, cfg);
}

export function signalAt(ctx: SignalContext, i: number, cfg: StrategyConfig): Setup | null {
  return evaluate(ctx, i, cfg).setup;
}

function evalBreakout(ctx: SignalContext, i: number, cfg: BreakoutConfig): CheckResult {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const pivot = ctx.hi[i];
  const baseLow = ctx.lo[i];
  const depth = (pivot - baseLow) / pivot;
  const relVol = b.v / ind.vol50[i];
  const prevClose = i > 0 ? bars[i - 1].c : NaN;
  const mUp = ctx.marketUp(b.d);
  const items: CheckItem[] = [
    { rule: 'Market in uptrend (SPY above its 200-day average)', pass: !r.requireMarketUptrend || mUp, value: mUp ? 'yes' : 'no' },
    { rule: 'Stock above 50-day average', pass: !r.requireStockUptrend || b.c > ind.sma50[i], value: `${f2(b.c)} vs ${f2(ind.sma50[i])}` },
    { rule: '50-day average above 200-day average', pass: !r.requireStockUptrend || ind.sma50[i] > ind.sma200[i], value: `${f2(ind.sma50[i])} vs ${f2(ind.sma200[i])}` },
    { rule: `${r.baseMinBars}-day base no deeper than ${(r.baseMaxDepth * 100).toFixed(0)}%`, pass: depth <= r.baseMaxDepth, value: `${(depth * 100).toFixed(1)}% (${f2(baseLow)}–${f2(pivot)})` },
    { rule: 'Closes above the pivot (base high) today, first time', pass: b.c > pivot && prevClose <= pivot, value: `${f2(b.c)} vs pivot ${f2(pivot)}` },
    { rule: `Breakout volume at least ${r.breakoutVolumeMult}x the 50-day average`, pass: relVol >= r.breakoutVolumeMult, value: `${isFinite(relVol) ? relVol.toFixed(2) : 'n/a'}x` },
  ];
  const ready = isFinite(pivot) && ind.sma200[i] > 0 && ind.vol50[i] > 0;
  const allPass = ready && items.every((x) => x.pass);
  return {
    items,
    allPass,
    extra: { pivot, baseLow, depth, relVol },
    setup: allPass
      ? {
          symbol: ctx.symbol,
          strategy: strategyKey(cfg),
          signalDate: b.d,
          refPrice: b.c,
          pivot,
          maxEntry: pivot * (1 + r.buyZonePct),
          score: relVol,
          notes: [`close ${f2(b.c)} cleared ${r.baseMinBars}-day pivot ${f2(pivot)}`, `base depth ${(depth * 100).toFixed(1)}%`, `volume ${relVol.toFixed(1)}x 50-day average`],
        }
      : null,
  };
}

function evalPullback(ctx: SignalContext, i: number, cfg: PullbackConfig): CheckResult {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const rsi2 = ind.rsi2[i];
  const items: CheckItem[] = [
    { rule: 'Close above the 200-day average', pass: b.c > ind.sma200[i], value: `${f2(b.c)} vs ${f2(ind.sma200[i])}` },
    { rule: `2-period RSI below ${r.maxRsi2}`, pass: rsi2 < r.maxRsi2, value: f2(rsi2) },
    { rule: `Price above $${r.minPrice}`, pass: b.c > r.minPrice, value: f2(b.c) },
  ];
  const ready = ind.sma200[i] > 0 && isFinite(rsi2);
  const allPass = ready && items.every((x) => x.pass);
  return {
    items,
    allPass,
    extra: { rsi2, sma5: ind.sma5[i] },
    setup: allPass
      ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: -rsi2, notes: [`RSI(2) ${f2(rsi2)} < ${r.maxRsi2}`, `close ${f2(b.c)} above 200-day ${f2(ind.sma200[i])}`] }
      : null,
  };
}

/** Earnings event whose 2-session reaction window ends on bar i (if any). */
export function reactionAt(ctx: SignalContext, i: number): { ev: EarningsEvent; k: number } | null {
  for (const ev of ctx.earnings) {
    // k = first session on/after the announcement date
    let k = ctx.idx.get(ev.date);
    if (k == null) {
      k = ctx.bars.findIndex((b) => b.d > ev.date);
      if (k < 0) continue;
    }
    if (k + 1 === i) return { ev, k };
  }
  return null;
}

/** Most recent earnings event at or before bar i (for display). */
export function latestEvent(ctx: SignalContext, i: number): EarningsEvent | null {
  const d = ctx.bars[i].d;
  return ctx.earnings.filter((e) => e.date <= d).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
}

function evalPead(ctx: SignalContext, i: number, cfg: PeadConfig): CheckResult {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const hit = reactionAt(ctx, i);
  const ev = hit?.ev ?? latestEvent(ctx, i);
  let k = hit?.k ?? (ev ? ctx.idx.get(ev.date) ?? ctx.bars.findIndex((x) => x.d > ev.date) : -1);
  if (k == null) k = -1;
  const w = k >= 0 ? Math.min(k + 1, bars.length - 1) : -1;
  const base = k > 0 ? bars[k - 1] : null;
  const stockRet = base && w >= 0 ? bars[w].c / base.c - 1 : NaN;
  const mktRet = base && w >= 0 ? ctx.marketClose(bars[w].d) / ctx.marketClose(base.d) - 1 : NaN;
  const abn = stockRet - mktRet;
  const volMult = k > 0 ? Math.max(bars[k].v, w > k ? bars[w].v : 0) / ind.vol50[k - 1] : NaN;
  const surprise = ev?.surprisePct ?? (ev && ev.epsActual != null && ev.epsEstimate != null && ev.epsEstimate !== 0 ? ((ev.epsActual - ev.epsEstimate) / Math.abs(ev.epsEstimate)) * 100 : null);
  const beat = ev != null && ev.epsActual != null && ev.epsEstimate != null && ev.epsActual > ev.epsEstimate && (surprise == null || surprise > r.minSurprisePct);
  const items: CheckItem[] = [
    { rule: 'Earnings reaction window ends today', pass: !!hit, value: ev ? `reported ${ev.date} (${ev.time})` : 'no report on file' },
    { rule: 'EPS beat the estimate', pass: beat, value: ev ? `${ev.epsActual ?? 'n/a'} vs ${ev.epsEstimate ?? 'n/a'}${surprise != null ? ` (${surprise.toFixed(1)}%)` : ''}` : 'n/a' },
    { rule: '2-day reaction beat SPY', pass: abn > r.minAbnormalReaction, value: `${pctS(stockRet)} vs SPY ${pctS(mktRet)}` },
    { rule: `Reaction volume at least ${r.minReactionVolumeMult}x the 50-day average`, pass: volMult >= r.minReactionVolumeMult, value: isFinite(volMult) ? `${volMult.toFixed(2)}x` : 'n/a' },
    { rule: 'Close above the 200-day average', pass: !r.requireAboveSma200 || b.c > ind.sma200[i], value: `${f2(b.c)} vs ${f2(ind.sma200[i])}` },
  ];
  const allPass = items.every((x) => x.pass);
  return {
    items,
    allPass,
    extra: { event: ev, abnormalReaction: abn, volMult },
    setup: allPass
      ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: abn, notes: [`EPS ${ev!.epsActual} vs est ${ev!.epsEstimate}`, `2-day reaction ${pctS(stockRet)} vs SPY ${pctS(mktRet)}`, `volume ${volMult.toFixed(1)}x`] }
      : null,
  };
}
