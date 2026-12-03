import { Bar, Setup } from './types';
import { IndicatorSet, priorHigh, priorLow } from './indicators';

/**
 * Versioned, locked strategy configs. Rules are taken from published,
 * well-known practice and are NOT tuned on historical data. A new version
 * (never an edit in place) is the only way to change a rule; every order,
 * position and scorecard records the version it ran under, so an A/B split
 * can be added later by running two versions side by side.
 */
export interface StrategyConfig {
  id: string; // stable family id
  version: string; // semver; bump for any rule change
  name: string;
  locked: true;
  source: string[]; // where the rules come from
  rules: {
    baseMinBars: number; // base length (trading days) used for the pivot
    baseMaxDepth: number; // (pivot - base low) / pivot
    breakoutVolumeMult: number; // breakout-day volume vs 50-day average
    buyZonePct: number; // max fill above pivot
    stopLossPct: number; // fixed stop below fill
    profitTargetPct: number; // fixed target above fill
    requireStockUptrend: boolean; // close > SMA50 > SMA200
    requireMarketUptrend: boolean; // SPY close > SPY SMA200
  };
  risk: {
    riskPerTrade: number;
    maxPositionPct: number;
    minCashReserve: number;
    drawdownPause: number;
    startingEquity: number;
  };
}

export const BASE_BREAKOUT_V1: StrategyConfig = Object.freeze({
  id: 'base_breakout',
  version: '1.0.0',
  name: 'Flat-base breakout on volume',
  locked: true,
  source: [
    "William J. O'Neil, How to Make Money in Stocks (CAN SLIM): flat base of at least 5 weeks, " +
      'correction no deeper than ~15%, buy as price clears the pivot (base high) on volume at least 40–50% above average, ' +
      'buy no more than 5% past the pivot, cut every loss at 7–8% below the buy, take most gains at 20–25%.',
    'Trend filter (stock above rising 50-day and 200-day averages) per the same uptrend requirement and ' +
      "Mark Minervini's Trend Template (Trade Like a Stock Market Wizard).",
    "Market filter: only buy when the general market is in an uptrend (O'Neil's 'M'); proxied by SPY above its 200-day average.",
    'Sizing: fixed fractional risk of 0.5% of equity per trade (project spec defaults).',
  ],
  rules: {
    baseMinBars: 25,
    baseMaxDepth: 0.15,
    breakoutVolumeMult: 1.4,
    buyZonePct: 0.05,
    stopLossPct: 0.08,
    profitTargetPct: 0.2,
    requireStockUptrend: true,
    requireMarketUptrend: true,
  },
  risk: { startingEquity: 10000, riskPerTrade: 0.005, maxPositionPct: 0.15, minCashReserve: 0.2, drawdownPause: 0.1 },
}) as StrategyConfig;

export const strategyKey = (s: StrategyConfig) => `${s.id}@${s.version}`;

export interface SignalContext {
  symbol: string;
  bars: Bar[];
  ind: IndicatorSet;
  hi: number[];
  lo: number[];
  marketUp: (date: string) => boolean;
}

export function makeContext(symbol: string, bars: Bar[], ind: IndicatorSet, cfg: StrategyConfig, marketUp: (d: string) => boolean): SignalContext {
  return { symbol, bars, ind, hi: priorHigh(bars, cfg.rules.baseMinBars), lo: priorLow(bars, cfg.rules.baseMinBars), marketUp };
}

export interface CheckItem {
  rule: string;
  pass: boolean;
  value: string;
}

/** Rule-by-rule status on bar i. A signal = every rule passes. */
export function checklist(ctx: SignalContext, i: number, cfg: StrategyConfig) {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const pivot = ctx.hi[i];
  const baseLow = ctx.lo[i];
  const depth = (pivot - baseLow) / pivot;
  const relVol = b.v / ind.vol50[i];
  const prevClose = i > 0 ? bars[i - 1].c : NaN;
  const f = (x: number) => (isFinite(x) ? x.toFixed(2) : 'n/a');
  const mUp = ctx.marketUp(b.d);
  const items: CheckItem[] = [
    { rule: 'Market in uptrend (SPY above its 200-day average)', pass: !r.requireMarketUptrend || mUp, value: mUp ? 'yes' : 'no' },
    { rule: 'Stock above 50-day average', pass: !r.requireStockUptrend || b.c > ind.sma50[i], value: `${f(b.c)} vs ${f(ind.sma50[i])}` },
    { rule: '50-day average above 200-day average', pass: !r.requireStockUptrend || ind.sma50[i] > ind.sma200[i], value: `${f(ind.sma50[i])} vs ${f(ind.sma200[i])}` },
    { rule: `${r.baseMinBars}-day base no deeper than ${(r.baseMaxDepth * 100).toFixed(0)}%`, pass: depth <= r.baseMaxDepth, value: `${(depth * 100).toFixed(1)}% (${f(baseLow)}–${f(pivot)})` },
    { rule: 'Closes above the pivot (base high) today, first time', pass: b.c > pivot && prevClose <= pivot, value: `${f(b.c)} vs pivot ${f(pivot)}` },
    { rule: `Breakout volume at least ${r.breakoutVolumeMult}x the 50-day average`, pass: relVol >= r.breakoutVolumeMult, value: `${isFinite(relVol) ? relVol.toFixed(2) : 'n/a'}x` },
  ];
  const ready = isFinite(pivot) && ind.sma200[i] > 0 && ind.vol50[i] > 0;
  return { items, pivot, baseLow, depth, relVol, ready, allPass: ready && items.every((x) => x.pass) };
}

export function signalAt(ctx: SignalContext, i: number, cfg: StrategyConfig): Setup | null {
  const c = checklist(ctx, i, cfg);
  if (!c.allPass) return null;
  const b = ctx.bars[i];
  return {
    symbol: ctx.symbol,
    strategy: strategyKey(cfg),
    signalDate: b.d,
    refPrice: b.c,
    pivot: c.pivot,
    maxEntry: c.pivot * (1 + cfg.rules.buyZonePct),
    score: c.relVol,
    notes: [
      `close ${b.c.toFixed(2)} cleared ${cfg.rules.baseMinBars}-day pivot ${c.pivot.toFixed(2)}`,
      `base depth ${(c.depth * 100).toFixed(1)}%`,
      `volume ${c.relVol.toFixed(1)}x 50-day average`,
    ],
  };
}
