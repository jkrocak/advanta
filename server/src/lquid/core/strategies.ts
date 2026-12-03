import { Bar, EarningsEvent, Setup } from './types';
import { IndicatorSet, priorHigh, priorLow } from './indicators';
import { dailyOf, dailyPieces, exitPieces, resampleAt, tfState } from './cipher';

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
  cipherExit?: boolean; // red dot at/above overbought or bearish WaveTrend divergence → sell next open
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

export interface CipherConfig extends ConfigBase {
  kind: 'cipher_confluence';
  rules: { setupWindow: number; legBars: number; monthlyMinBars: number };
}

export type StrategyConfig = BreakoutConfig | PullbackConfig | PeadConfig | CipherConfig;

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

export const CIPHER_V1: CipherConfig = deepFreeze({
  kind: 'cipher_confluence',
  id: 'cipher_confluence',
  version: '1.0.0',
  name: 'Cipher confluence (monthly / weekly / daily)',
  short: 'Cipher',
  locked: true,
  source: [
    "Modeled on Market Cipher B as Jeremy uses it (closed source; not copied). Built only from open-source equivalents:",
    'WaveTrend oscillator — LazyBear, "WaveTrend Oscillator [WT]" (TradingView, open source): hlc3, channel length 10, average length 21, wt2 = SMA(wt1, 4); overbought 53/60, oversold -53/-60.',
    'Money-flow wave — "RSI+MFI Area" from "VuManChu Cipher B + Divergences" (TradingView, open source): SMA(((close - open) / (high - low)) × 150, 60) - 2.5. Green wave above 0, red wave below.',
    'Cipher "VWAP" = wt1 - wt2. Green dot = wt1 crosses above wt2; red dot = wt1 crosses below wt2; sell dot counts when wt2 is at/above 53 (VuManChu convention). Divergences on wt1 vs price highs/lows.',
    "Confluence across monthly, weekly and daily and the daily green-dot sequence are Jeremy's own read of the indicator (t2298u), written down once and locked.",
  ],
  rulesText: {
    entry: [
      'Monthly WaveTrend not bearish: wt1 above wt2, or wt1 turning up after a reading at/below -53. (Skipped, shown n/a, if the stock has under 40 months of history — too short for a monthly WaveTrend.)',
      'Weekly WaveTrend not bearish (same test).',
      'Weekly money flow positive or rising.',
      'Daily: an earlier green dot within the last 30 sessions printed under a red wave (money flow < 0) in the lower half (wt1 < 0).',
      'Daily: price then dipped further — the low since that dot is below the low of the 10 sessions up to it.',
      'Daily: WaveTrend made a higher low — wt1 low since that dot is above its low in those 10 sessions (bullish divergence).',
      'Daily: money flow turning up — above yesterday and above its value at the first dot.',
      'Daily: a second green dot prints today. Buy at the next open.',
    ],
    exit: [
      'Red dot with wt2 at/above 53 (overbought) → sell at the next open.',
      'Bearish divergence: a red dot today, an earlier red dot within 30 sessions in the upper half, price made a higher high since but wt1 a lower high → sell at the next open.',
      'Protective stop 8% below the fill.',
      'Time limit: sell at the next open after 60 sessions (project rail so capital is not parked indefinitely).',
    ],
    notes: ['Weekly and monthly bars are built from the daily bars; the current week/month is the partial bar as of that close (no look-ahead).'],
  },
  rules: { setupWindow: 30, legBars: 10, monthlyMinBars: 40 },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 60, cipherExit: true },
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

const f1 = (x: number) => (x != null && isFinite(x) ? x.toFixed(1) : 'n/a');
const f2 = (x: number) => (x != null && isFinite(x) ? x.toFixed(2) : 'n/a');
const pctS = (x: number) => (x != null && isFinite(x) ? `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%` : 'n/a');

export function evaluate(ctx: SignalContext, i: number, cfg: StrategyConfig): CheckResult {
  if (cfg.kind === 'base_breakout') return evalBreakout(ctx, i, cfg);
  if (cfg.kind === 'pullback_rsi2') return evalPullback(ctx, i, cfg);
  if (cfg.kind === 'cipher_confluence') return evalCipher(ctx, i, cfg);
  return evalPead(ctx, i, cfg);
}

/** Close-based exit decided at bar i (sold at the next open). */
export function exitSignalAt(ctx: SignalContext, i: number, cfg: StrategyConfig): boolean {
  if (cfg.exit.exitOnCloseAboveSma5 && isFinite(ctx.ind.sma5[i]) && ctx.bars[i].c > ctx.ind.sma5[i]) return true;
  if (cfg.exit.cipherExit && cfg.kind === 'cipher_confluence') {
    const D = dailyOf(ctx.bars);
    const x = exitPieces(D.highs, D.w, i, cfg.rules.setupWindow, cfg.rules.legBars);
    return x.redOb || x.bearDiv;
  }
  return false;
}

function evalCipher(ctx: SignalContext, i: number, cfg: CipherConfig): CheckResult {
  const r = cfg.rules;
  const D = dailyOf(ctx.bars);
  const w = D.w;
  const p = dailyPieces(D.lows, w, i, r.setupWindow, r.legBars);
  const m = tfState(resampleAt(ctx.bars, i, 'month'));
  const wk = tfState(resampleAt(ctx.bars, i, 'week'));
  const monthlySkip = m.bars < r.monthlyMinBars || !m.available;
  const wtv = (s: { wt1: number; wt2: number }) => `wt1 ${f1(s.wt1)} / wt2 ${f1(s.wt2)}`;
  const a = p.best;
  const dA = a ? ctx.bars[a.a].d : null;
  const items: CheckItem[] = [
    { rule: 'Monthly WaveTrend not bearish', pass: monthlySkip || m.notBearish, value: monthlySkip ? `n/a — only ${m.bars} months of history` : wtv(m) },
    { rule: 'Weekly WaveTrend not bearish', pass: wk.notBearish, value: wtv(wk) },
    { rule: 'Weekly money flow positive or rising', pass: wk.mfUp, value: `${f1(wk.mfPrev)} → ${f1(wk.mf)}` },
    { rule: 'Daily: earlier green dot under a red wave (30 sessions)', pass: !!a, value: a ? `${dA} (wt1 ${f1(w.wt1[a.a])}, mf ${f1(w.mf[a.a])})` : 'none' },
    { rule: 'Daily: price dipped further after it', pass: !!a?.furtherDip, value: a ? `low ${f2(a.dipLowB)} vs ${f2(a.dipLowA)}` : 'n/a' },
    { rule: 'Daily: WaveTrend higher low (bullish divergence)', pass: !!a?.higherWtLow, value: a ? `wt1 low ${f1(a.wtLowB)} vs ${f1(a.wtLowA)}` : 'n/a' },
    { rule: 'Daily: money flow turning up', pass: !!a?.mfTurningUp, value: `${f1(w.mf[i - 1])} → ${f1(w.mf[i])}` },
    { rule: 'Daily: second green dot today', pass: p.greenToday, value: `wt1 ${f1(w.wt1[i])} / wt2 ${f1(w.wt2[i])}` },
  ];
  const allPass = items.every((x) => x.pass);
  const b = ctx.bars[i];
  return {
    items,
    allPass,
    extra: {
      groups: { monthly: [0, 1], weekly: [1, 2], daily: [3, 4, 5, 6, 7] },
      daily: { wt1: w.wt1[i], wt2: w.wt2[i], vwap: w.vwap[i], mf: w.mf[i] },
      weekly: wk,
      monthly: { ...m, skipped: monthlySkip },
      firstDot: dA,
    },
    setup: allPass
      ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: a!.wtLowB - a!.wtLowA, notes: [`1st green dot ${dA}`, `wt1 low ${f1(a!.wtLowA)} → ${f1(a!.wtLowB)}`, `weekly mf ${f1(wk.mf)}`] }
      : null,
  };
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
