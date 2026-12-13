import { Bar, EarningsEvent, Setup } from './types';
import { IndicatorSet, priorHigh, priorLow } from './indicators';
import { dailyOf, dailyPieces, exitPieces, resampleAt, tfState } from './cipher';
import { RANGE_PARAMS, RangeParams, readRange } from './range';
import { volumeShelf } from './shelf';
import { readWolfe, WOLFE_PARAMS } from './wolfe';
import { readValueReturn, readValueReturnShort, VALUE_RETURN_PARAMS, ValueReturnParams } from './value-return';
import { readTwoShelf, TWO_SHELF_PARAMS, TwoShelfParams } from './two-shelf';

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
  /** cipher_confluence@1.1.0: sell next open after wt1 was ≥ level since entry and closes back under it. */
  waveExitLevel?: number;
  /** double7_pullback: sell at the next open after a close that is the highest close of the last N sessions. */
  exitOnCloseNHigh?: number;
  /** ibs_reversion: sell at the next open after a close with internal bar strength (close - low) / (high - low) above this. */
  exitOnIbsAbove?: number;
  /** turtle_breakout: sell at the next open after a close below the lowest low of the prior N sessions. */
  exitOnCloseBelowNLow?: number;
  /** rs_line_high: sell at the next open after a close below the 50-day average. */
  exitOnCloseBelowSma50?: boolean;
  /** Managed exits (range_reversion and later): per-trade stop/target from the signal, partial, trail, time stops. */
  managed?: { partialFrac: number; trailAtrMult: number; timeStopBars: number; maxBars: number };
}

interface ConfigBase {
  id: string;
  /** Rule family when the id carries a version suffix (a new version = a new account). Key = family@version. */
  family?: string;
  version: string;
  name: string;
  short: string;
  locked: true;
  source: string[];
  rulesText: { entry: string[]; exit: string[]; notes?: string[] };
  exit: ExitRules;
  risk: RiskRails;
  /** 'short' = a bench-only short strategy (docs/SHORT-SIDE-SPEC.md); absent = long. Shorts never reach the portfolio. */
  side?: 'short';
  /** 'intraday' = a "_live" bench version triggered during the session (docs/INTRADAY-TRIGGER-SPEC.md); absent = on the close */
  trigger?: 'intraday';
  /** live versions: the close-based parent family, so reports pair them */
  parent?: string;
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
  rules: {
    setupWindow: number;
    legBars: number;
    monthlyMinBars: number;
    /** v1.1.0: the first leg's WaveTrend low must be ≤ this (extreme oversold) */
    firstDipMax?: number;
    /** v1.1.0: lookback volume shelf adds to the ranking score; never blocks */
    shelfScored?: boolean;
    /** v1.1.0: stop = setup support (− buffer × ATR), capped so it is never more than exit.stopLossPct below the fill */
    stopBufferAtr?: number;
  };
}

export interface RangeConfig extends ConfigBase {
  kind: 'range_reversion';
  rules: RangeParams & { earningsBlackoutSessions: number };
}

export interface Double7Config extends ConfigBase {
  kind: 'double7_pullback';
  rules: { trendSma: 200; lowLookback: number; minPrice: number };
}

export interface High52Config extends ConfigBase {
  kind: 'high52_momentum';
  rules: { highLookback: number; momentumBars: number; minPrice: number; requireMarketUptrend: boolean };
}

export interface WolfeConfig extends ConfigBase {
  kind: 'wolfe_wave';
  rules: { strength: number; window: number; minSpan: number; minLeg: number; stopAtr: number; maxStopPct: number; minRewardRisk: number; minPrice: number };
}

/** Bench candidates (docs/strategy-scouting.md): rule-based, published, long-only, daily bars. Start on the bench (paper, hidden). */
export interface IbsConfig extends ConfigBase {
  kind: 'ibs_reversion';
  rules: { trendSma: 200; maxIbs: number; minPrice: number };
}

export interface TurtleConfig extends ConfigBase {
  kind: 'turtle_breakout';
  rules: { entryLookback: number; exitLookback: number; stopAtr: number; maxStopPct: number; minPrice: number };
}

export interface RsHighConfig extends ConfigBase {
  kind: 'rs_line_high';
  rules: { lookback: number; trendSma: 200; minPrice: number };
}

/** value_return@1.0.0 (docs/VALUE-RETURN-SPEC.md): back to value after a failed push low; bench only until promoted. */
export interface ValueReturnConfig extends ConfigBase {
  kind: 'value_return';
  rules: ValueReturnParams;
}

/** value_return_short@1.0.0 (docs/VALUE-RETURN-SHORT-SPEC.md): the exact mirror; bench only, short. */
export interface ValueReturnShortConfig extends ConfigBase {
  kind: 'value_return_short';
  side: 'short';
  rules: ValueReturnParams;
}

/** two_shelf_short@1.0.0 / two_shelf_long@1.0.0 (docs/TWO-SHELF-SPEC.md); bench only. */
export interface TwoShelfShortConfig extends ConfigBase {
  kind: 'two_shelf_short';
  side: 'short';
  rules: TwoShelfParams;
}
export interface TwoShelfLongConfig extends ConfigBase {
  kind: 'two_shelf_long';
  rules: TwoShelfParams;
}
export type TwoShelfConfig = TwoShelfShortConfig | TwoShelfLongConfig;

export type StrategyConfig = ValueReturnShortConfig | TwoShelfShortConfig | TwoShelfLongConfig | ValueReturnConfig | IbsConfig | TurtleConfig | RsHighConfig | BreakoutConfig | PullbackConfig | PeadConfig | CipherConfig | RangeConfig | Double7Config | High52Config | WolfeConfig;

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

export const CIPHER_V1_1: CipherConfig = deepFreeze({
  kind: 'cipher_confluence',
  id: 'cipher_confluence_v1_1',
  family: 'cipher_confluence',
  version: '1.1.0',
  name: 'Cipher confluence v1.1 (deeper first dip, wave exit, support stop)',
  short: 'Cipher 1.1',
  locked: true,
  source: [
    ...CIPHER_V1.source,
    'v1.1.0 (docs/CIPHER-V1.1-PROPOSAL.md, defaults approved by Jeremy 2026-12-02, t2317u): first dip to the extreme oversold line (−60), exit only after the wave was at/above +60 and falls back under it, stop at the setup support capped by the 8% rail, volume shelf scored (not required). v1.0.0 keeps running unchanged in its own account.',
  ],
  rulesText: {
    entry: [
      'Monthly WaveTrend not bearish (n/a under 40 months of history).',
      'Weekly WaveTrend not bearish, and weekly money flow positive or rising (weekly leg unchanged from v1.0.0).',
      'Daily: an earlier green dot within the last 30 sessions under a red wave in the lower half, whose leg took wt1 to −60 or lower (first dip ≤ −60).',
      'Daily: price dipped further after that dot, while WaveTrend made a higher low (bullish divergence).',
      'Daily: money flow turning up, and a second green dot prints today. Buy at the next open.',
      'Volume shelf (lookback profile): scored, not required — a close inside the heavy zone or within 0.5 ATR of its top edge ranks first among same-day signals.',
    ],
    exit: [
      'Stop at the setup support: the lowest low since the first dot (or the shelf top edge when the close sits on it, if higher), minus 0.5× ATR — but never more than 8% below the fill.',
      'Wave exit: once wt1 has closed at/above +60 since entry, sell at the next open after it closes back under +60. (No red-dot or divergence exit in v1.1.0.)',
      'Time limit: sell at the next open after 60 sessions.',
    ],
    notes: ['Weekly and monthly bars are built from the daily bars; the current week/month is the partial bar as of that close (no look-ahead).', 'Not included in v1.1.0 (left for a later version): the peak-context rule (S2) and a 2-session window for the second dot (S4).'],
  },
  rules: { setupWindow: 30, legBars: 10, monthlyMinBars: 40, firstDipMax: -60, shelfScored: true, stopBufferAtr: 0.5 },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 60, waveExitLevel: 60, managed: { partialFrac: 0, trailAtrMult: 0, timeStopBars: 60, maxBars: 60 } },
  risk: RISK_RAILS,
});

export const RANGE_REVERSION_V1: RangeConfig = deepFreeze({
  kind: 'range_reversion',
  id: 'range_reversion',
  version: '1.0.0',
  name: 'Range reversion at a volume floor',
  short: 'Range',
  locked: true,
  source: [
    "Jeremy's idea (t2306u): after a dip, price consolidates at a volume-profile floor; buy the lower part of the range, sell the upper part, take partial profit, trail the rest, time-stop if nothing happens, exit everything if the floor breaks. Spec: docs/RANGE-REVERSION-SPEC.md; defaults approved 2026-12-02 (t2317u).",
    'Volume profile / Market Profile: point of control and 70% value area (J. Peter Steidlmayer; James Dalton, Mind Over Markets). Support at a high-volume node.',
    'ATR (J. Welles Wilder, New Concepts in Technical Trading Systems); ATR trailing ("chandelier") stop (Chuck LeBeau); partial profit-taking and time stops are standard trade management.',
  ],
  rulesText: {
    entry: [
      'Prior decline: the 20-session range midpoint is at least 15% below the highest close of the 60 sessions before it.',
      'Range width 3–8× ATR(14).',
      'Oscillation: at least 2 separate runs of closes in the lower third and in the upper third.',
      'Floor: the highest-volume price bin (24-bin profile of the window) in the lower third holds at least the average bin volume, and no close in the last 5 sessions is below it.',
      'The signal close is in the lower third, not below the floor.',
      'Stop = floor low − 0.5× ATR, no more than 12% below the close.',
      'Reward:risk to the value-area high at least 1.5.',
      'No earnings report scheduled within the next 5 sessions; the news veto applies as for the other strategies.',
      'Buy at the next open unless it opens above the lower-third top + 0.25× ATR or below the stop. Same-day signals ranked by reward:risk.',
    ],
    exit: [
      'Stop at the floor − 0.5× ATR (per trade), hit intraday or at the open on a gap.',
      'Target = value-area high at the signal: sell half there (all of a 1-share position) and move the stop to at least breakeven.',
      'Remainder: trailing stop = highest high since entry − 3× ATR (ATR frozen at the signal), raised at each close, never lowered.',
      'Time stops: sell everything at the next open after 15 sessions if the target was not hit; the remainder is sold after 40 sessions held.',
    ],
    notes: ['Volume profile from daily bars is an approximation (each day\'s volume is spread over its range).', 'The full-history shelf edge is recorded with each signal (context only; it does not change the rules).'],
  },
  rules: { ...RANGE_PARAMS, earningsBlackoutSessions: 5 },
  exit: { stopLossPct: RANGE_PARAMS.maxStopPct, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 15, managed: { partialFrac: 0.5, trailAtrMult: 3, timeStopBars: 15, maxBars: 40 } },
  risk: RISK_RAILS,
});

/**
 * New sleeves (t2335u, 2026-12-03), forward only from DAILY_SLEEVE_FROM. Rules written down from the published
 * sources before any count was run; the one counts-only sanity replay is in docs/OPPORTUNITY-AUDIT.md.
 */
export const DOUBLE7_V1: Double7Config = deepFreeze({
  kind: 'double7_pullback',
  id: 'double7_pullback',
  version: '1.0.0',
  name: 'Double 7s pullback in an uptrend',
  short: 'Double 7s',
  locked: true,
  source: [
    'Larry Connors & Cesar Alvarez, Short Term Trading Strategies That Work (2008), "Double 7\'s": the market or stock is above its 200-day moving average; buy when it closes at a 7-day low; sell when it closes at a 7-day high.',
    'Same liquidity filter and project risk rails as pullback_rsi2@1.0.0 (same book): price above $5, 8% protective stop, 7-session time stop (the book tests without stops).',
  ],
  rulesText: {
    entry: ['Close above the 200-day average.', 'Close is the lowest close of the last 7 sessions (a 7-day closing low).', 'Price above $5.', 'Buy at the next open.'],
    exit: ['Sell at the next open after a close that is the highest close of the last 7 sessions.', 'Protective stop 8% below the fill.', 'Time stop: sell at the next open after 7 sessions held.'],
  },
  rules: { trendSma: 200, lowLookback: 7, minPrice: 5 },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 7, exitOnCloseNHigh: 7 },
  risk: RISK_RAILS,
});

export const HIGH52_V1: High52Config = deepFreeze({
  kind: 'high52_momentum',
  id: 'high52_momentum',
  version: '1.0.0',
  name: '52-week-high momentum',
  short: '52-wk high',
  locked: true,
  source: [
    'Thomas J. George & Chuan-Yang Hwang, "The 52-Week High and Momentum Investing", Journal of Finance 59(5), 2004: stocks at or near their 52-week high keep outperforming; holding period 6 months.',
    'Narasimhan Jegadeesh & Sheridan Titman, "Returns to Buying Winners and Selling Losers", Journal of Finance 48(1), 1993: 6-month past return as the momentum measure (used here only to rank same-day signals).',
    "Market filter: only buy when the general market is in an uptrend (O'Neil's 'M'), proxied by SPY above its 200-day average, the same filter base_breakout uses. Project rails: price above $5, 8% protective stop.",
  ],
  rulesText: {
    entry: [
      'Market in an uptrend: SPY closes above its 200-day average.',
      'Close above the highest close of the prior 251 sessions (a new 52-week closing high). Needs at least 252 sessions of history.',
      'Price above $5.',
      'Buy at the next open. Same-day signals ranked by the 6-month (126-session) return.',
    ],
    exit: ['Hold up to 126 sessions (about 6 months, the paper\'s holding period), then sell at the next open.', 'Protective stop 8% below the fill.'],
  },
  rules: { highLookback: 252, momentumBars: 126, minPrice: 5, requireMarketUptrend: true },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 126 },
  risk: RISK_RAILS,
});

export const WOLFE_V1: WolfeConfig = deepFreeze({
  kind: 'wolfe_wave',
  id: 'wolfe_wave',
  version: '1.0.0',
  name: 'Wolfe Wave (5-point wedge)',
  short: 'Wolfe Wave',
  locked: true,
  source: [
    "Bill Wolfe's Wolfe Wave: a five-point wedge. Points 1, 3 and 5 are swing lows on a falling line; points 2 and 4 are swing highs on a second line that closes on the first. Point 5 overshoots the 1–3 line, the entry is there, and price is expected to travel back to the line drawn from point 1 through point 4 (the 'EPA' line).",
    'Published pattern rules from Wolfe and later write-ups; author and community results are unverified, and nothing here was fitted to past data. Rules frozen on 2026-12-09 as v1; any change is a new version, tested separately.',
    'Bullish side only (the shared paper portfolio is long-only). Project rails: price above $5, a stop no more than 8% below the close, 20-session time stop.',
  ],
  rulesText: {
    entry: [
      'Daily bars. A swing point is a bar whose low (or high) is the extreme of the 3 bars on each side, so it is confirmed 3 sessions later.',
      'The last five alternating swing points inside the last 120 sessions are low, high, low, high, low: points 1 to 5. Point 5 is confirmed on today\'s close (the signal fires once, on that day).',
      'Point 3 is below point 1. Point 4 is below point 2 and above point 1.',
      'The wedge closes in: the gap between the 2–4 line and the 1–3 line is smaller at point 4 than at point 2.',
      'Point 5 is below point 3 and below the 1–3 line (the overshoot).',
      'Point 1 to point 5 spans at least 20 sessions; every leg is at least 3 sessions.',
      'Stop = point 5 low minus 0.25 × ATR(14), at most 8% below the close. Target = the line through points 1 and 4 at the next session; it must be at least 1.5 × the risk above the close. Price above $5.',
      'Buy at the next open, only if reward to risk from that open is still at least 1:1 (the open is no higher than the midpoint of target and stop).',
    ],
    exit: [
      'Stop: the stop price (a gap through it fills at the open). Stop wins when a bar touches both.',
      'Target: sell everything at the target (a gap above fills at the open).',
      'Time stop: sell at the next open after 20 sessions held.',
    ],
    notes: [
      'Sizing: shared $10,000 paper portfolio. Risk 0.5% of equity to the stop, at most 5% of equity per trade, at most 20% of equity in this strategy, plus the portfolio caps. 5 bp cost per side.',
      'Instruments: the lquid universe (daily bars, free Yahoo data). Forward paper results only: signals count from the 2026-12-09 close. No backtest was used to choose or tune any number.',
    ],
  },
  rules: { strength: WOLFE_PARAMS.strength, window: WOLFE_PARAMS.window, minSpan: WOLFE_PARAMS.minSpan, minLeg: WOLFE_PARAMS.minLeg, stopAtr: WOLFE_PARAMS.stopAtr, maxStopPct: WOLFE_PARAMS.maxStopPct, minRewardRisk: WOLFE_PARAMS.minRewardRisk, minPrice: WOLFE_PARAMS.minPrice },
  exit: { stopLossPct: WOLFE_PARAMS.maxStopPct, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: WOLFE_PARAMS.timeStopBars, managed: { partialFrac: 1, trailAtrMult: 0, timeStopBars: WOLFE_PARAMS.timeStopBars, maxBars: WOLFE_PARAMS.timeStopBars } },
  risk: RISK_RAILS,
});


/* ------------------------------------------------------------------------------------------------
 * Bench candidates (scouted Dec 9, 2026; docs/strategy-scouting.md). Long-only, daily bars, published rules, fixed
 * before any lquid data was looked at. They start on the BENCH tier: paper traded in the background, hidden from the
 * floor, and promoted only on forward results (docs/strategy-lifecycle.md). No backtest was used to choose a number.
 * ---------------------------------------------------------------------------------------------- */
export const IBS_REVERSION_V1: IbsConfig = deepFreeze({
  kind: 'ibs_reversion',
  id: 'ibs_reversion',
  version: '1.0.0',
  name: 'Internal bar strength (IBS) reversion in an uptrend',
  short: 'IBS reversion',
  locked: true,
  source: [
    'Internal Bar Strength IBS = (close - low) / (high - low): a close near the low of the day tends to be followed by a higher close. QuantifiedStrategies.com, "Internal Bar Strength (IBS) Indicator Strategies": buy when IBS < 0.2, sell when IBS > 0.8.',
    'Quantpedia, "Internal Bar Strength (IBS) Mean Reversion Strategy"; "The IBS Effect: Mean Reversion in Equity ETFs", QUSMA working paper (Sep 2013); Alvarez Quant Trading, "Internal Bar Strength for Mean Reversion" (2022, Closing Range at Larry Connors\' firm).',
    'Project additions (not in the IBS write-ups, fixed before any data was looked at): close above the 200-day average (the Connors & Alvarez trend filter used by pullback_rsi2 and double7_pullback), price above $5, 8% protective stop, 7-session time stop.',
  ],
  rulesText: {
    entry: ['Close above the 200-day average.', 'Internal bar strength (close - low) / (high - low) below 0.2: the close is in the bottom fifth of the day\'s range.', 'Price above $5.', 'Buy at the next open.'],
    exit: ['Sell at the next open after a close with IBS above 0.8.', 'Protective stop 8% below the fill.', 'Time stop: sell at the next open after 7 sessions held.'],
  },
  rules: { trendSma: 200, maxIbs: 0.2, minPrice: 5 },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 7, exitOnIbsAbove: 0.8 },
  risk: RISK_RAILS,
});

export const TURTLE_V1: TurtleConfig = deepFreeze({
  kind: 'turtle_breakout',
  id: 'turtle_breakout',
  version: '1.0.0',
  name: 'Turtle System 2 (55-day channel breakout)',
  short: 'Turtle',
  locked: true,
  source: [
    'Curtis M. Faith, Way of the Turtle (2007) and "The Original Turtle Trading Rules": System 2 buys a breakout above the highest high of the preceding 55 days, takes every signal, and exits when price falls below the lowest low of the preceding 20 days; every trade carries a 2N stop (N = average true range). Channel breakouts after Richard Donchian.',
    'Restated for daily bars with next-open fills: the close must break the 55-day high (the Turtles bought on the intraday touch), the exit is a close below the 20-day low, sold at the next open. Long side only (the paper portfolio is long-only).',
    'Project rails: the stop is 2 x ATR(14) below the signal close, never more than 8% below it (the published N is a 20-day ATR); price above $5; 60-session time stop (the Turtles had none).',
  ],
  rulesText: {
    entry: ['Close above the highest high of the prior 55 sessions.', 'Price above $5.', 'Buy at the next open; every signal is taken.'],
    exit: ['Sell at the next open after a close below the lowest low of the prior 20 sessions.', 'Stop: 2 x ATR(14) below the signal close, at most 8% below it (a gap through it fills at the open).', 'Time stop: sell at the next open after 60 sessions held.'],
  },
  rules: { entryLookback: 55, exitLookback: 20, stopAtr: 2, maxStopPct: STOP, minPrice: 5 },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 60, exitOnCloseBelowNLow: 20, managed: { partialFrac: 1, trailAtrMult: 0, timeStopBars: 60, maxBars: 60 } },
  risk: RISK_RAILS,
});

export const RS_HIGH_V1: RsHighConfig = deepFreeze({
  kind: 'rs_line_high',
  id: 'rs_line_high',
  version: '1.0.0',
  name: 'Relative-strength line at a 52-week high',
  short: 'RS high',
  locked: true,
  source: [
    "William J. O'Neil, How to Make Money in Stocks: the relative strength (RS) line, the stock's close divided by the market's close, rising to a new high marks a leader, even before the price itself breaks out (Investor's Business Daily, \"Use The Relative Strength Line To Identify Emerging Leadership\", Oct 2015).",
    'Stan Weinstein, Secrets for Profiting in Bull and Bear Markets (1988): relative strength against the market (the Mansfield RS) separates leaders from laggards. Rule restated as in Clear Tape\'s "RS Line New High": the RS line against SPY closes above its highest value of the previous 252 sessions.',
    'Project additions (fixed before any data was looked at; the published signal has no exit of its own): close above the 200-day average, price above $5, sell at the next open after a close below the 50-day average, 8% protective stop, 126-session time stop.',
  ],
  rulesText: {
    entry: ['RS line (stock close / SPY close) closes above its highest value of the prior 251 sessions. Needs 252 sessions of history.', 'Close above the 200-day average.', 'Price above $5.', 'Buy at the next open.'],
    exit: ['Sell at the next open after a close below the 50-day average.', 'Protective stop 8% below the fill.', 'Time stop: sell at the next open after 126 sessions held.'],
  },
  rules: { lookback: 252, trendSma: 200, minPrice: 5 },
  exit: { stopLossPct: STOP, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: 126, exitOnCloseBelowSma50: true },
  risk: RISK_RAILS,
});

/**
 * value_return@1.0.0, approved by Jeremy on 2026-12-13 (docs/VALUE-RETURN-SPEC.md, with review changes A to E). Bench
 * only: its own paper ledger, hidden from the floor, outside the portfolio caps. Numbers were reasoned, not chosen from
 * any outcome; forward results only, from the 2026-12-14 close.
 */
export const VALUE_RETURN_V1: ValueReturnConfig = deepFreeze({
  kind: 'value_return',
  id: 'value_return',
  version: '1.0.0',
  name: 'Back to value after a failed push low',
  short: 'Value return',
  locked: true,
  source: [
    'James Dalton, Eric Jones and Robert Dalton, Mind Over Markets (1990, 2013): a move outside value that fails to attract volume is a failed auction, and price tends to rotate back into value toward the point of control.',
    'J. Peter Steidlmayer, Markets and Market Logic (1986): value area and point of control.',
    "Jeremy's read of AON (2026-12-13): price dipped below the busy middle of its volume profile, volume never built at the lower prices, and price went back toward the middle. Spec approved 2026-12-13 (docs/VALUE-RETURN-SPEC.md).",
    'Project rails: the stop is at most 8% below the close, price above $5, no earnings within 5 sessions, 10-session time stop. Volume profile from daily bars is an approximation (each day\'s volume spread over its range).',
  ],
  rulesText: {
    entry: [
      'Profile: the 64 sessions ending the day before the push window opens (the push must not shape its own value), 24 price rows, 70% value area, point of control (POC).',
      'The push: at least one close in the last 3 sessions below the value-area low, at a price whose row is thin (under 25% of the busiest row) in that profile.',
      'The failure: the signal close is back inside the value area (at or above the value-area low).',
      'Room to the target: the POC is above the close.',
      'Stop: the lowest low of the push sessions minus 0.5 x ATR(14), no more than 8% below the close.',
      'Reward to risk to the POC at least 1:1.',
      'Price above $5; no earnings report within the next 5 sessions.',
      'Buy at the next open unless it opens at or below the stop or at or above the POC. Same-day signals ranked by reward to risk.',
    ],
    exit: [
      'Stop: hit intraday, or at the open on a gap. Stop wins when a bar touches both.',
      'Target: the POC at the signal; sell everything there (a gap above fills at the open).',
      'Time stop: sell at the next open after 10 sessions held.',
    ],
    notes: [
      'Bench only (docs/strategy-lifecycle.md): its own virtual $10,000 per trade, risk 0.5% to the stop, at most 5% in one stock, 5 bp per side. Promoted only on forward results.',
      'Record only: the POC, value-area low and value-area high at the signal are stored on each trade (plan.levels), so excursions and touches can be read later without changing any rule.',
    ],
  },
  rules: VALUE_RETURN_PARAMS,
  exit: { stopLossPct: VALUE_RETURN_PARAMS.maxStopPct, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: VALUE_RETURN_PARAMS.timeStopBars, managed: { partialFrac: 1, trailAtrMult: 0, timeStopBars: VALUE_RETURN_PARAMS.timeStopBars, maxBars: VALUE_RETURN_PARAMS.timeStopBars } },
  risk: RISK_RAILS,
});

/*
 * Short side and two-shelf pair (approved by Jeremy 2026-12-13: shorts 3:07 PM CT "Yes, go ahead and add the shorts to";
 * two-shelf delegated 3:10 PM CT "go ahead and add them if you and Claude both agree", defaults adopted by Captian and
 * Claude). Bench only, paper only, forward from the 2026-12-14 close. Numbers mirror value_return@1.0.0; the only new
 * one (two-shelf "formed" = 5 of 64 closes) is reasoned, not from outcomes. Shorts can never be promoted to the portfolio.
 */
const SHORT_SOURCE_NOTE = 'Bench only, short side (docs/SHORT-SIDE-SPEC.md): sell short at the next open, cover at the stop above (a gap up through it fills at the open; the stop wins a bar that touches both), the target below or a time stop; 5 bp per side plus an estimated 1%/year borrow fee; never promoted to the portfolio.';

export const VALUE_RETURN_SHORT_V1: ValueReturnShortConfig = deepFreeze({
  kind: 'value_return_short',
  id: 'value_return_short',
  version: '1.0.0',
  name: 'Back to value after a failed push high (short)',
  short: 'Value return short',
  locked: true,
  side: 'short',
  source: [
    'Exact mirror of value_return@1.0.0 (docs/VALUE-RETURN-SHORT-SPEC.md): Dalton et al., Mind Over Markets (failed auctions rotate back into value); Steidlmayer, Markets and Market Logic.',
    "Jeremy's AON read (2026-12-13): the high pushed above the busy middle on thin volume and fell back.",
    SHORT_SOURCE_NOTE,
  ],
  rulesText: {
    entry: [
      'Profile: the 64 sessions ending the day before the 3-session push window, 24 price rows, 70% value area, POC.',
      'The push: at least one close in the last 3 sessions above the value-area high, at a price whose row is thin (under 25% of the busiest row) in that profile.',
      'The failure: the signal close is back inside the value area (at or below the value-area high).',
      'Room to the target: the POC is below the close.',
      "Stop: the highest high of the push sessions plus 0.5 x ATR(14), no more than 8% above the close (session i's own high is ignored).",
      'Reward to risk to the POC at least 1:1. Price above $5; no earnings within the next 5 sessions.',
      'Sell short at the next open unless it opens at or above the stop or at or below the POC. Same-day signals ranked by reward to risk.',
    ],
    exit: ['Stop: the high reaches it (a gap up fills at the open); the stop wins when a bar touches both.', 'Target: the POC at the signal; cover everything (a gap down fills at the open).', 'Time stop: cover at the next open after 10 sessions held.'],
    notes: ['Record only: the POC, value-area low and high at the signal are stored on each trade (plan.levels).'],
  },
  rules: VALUE_RETURN_PARAMS,
  exit: { stopLossPct: VALUE_RETURN_PARAMS.maxStopPct, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: VALUE_RETURN_PARAMS.timeStopBars },
  risk: RISK_RAILS,
});

const TWO_SHELF_SOURCE = [
  "Jeremy's two-shelf read (2026-12-13, 3:10 PM CT): a shelf forms, price goes up, a second shelf forms, price goes up and comes back; a punch through the upper shelf tends to travel to the lower one, and a move back up out of the lower one tends to travel to the upper one. A hypothesis for forward paper testing (docs/TWO-SHELF-SPEC.md).",
  'Auction market theory: price moves quickly through low-volume areas between high-volume nodes (Dalton et al., Mind Over Markets; Steidlmayer, Markets and Market Logic).',
];
const TWO_SHELF_DEFS = 'Shelves only from the 64 sessions ending the day before the 3-session trigger window: a shelf is a local peak row with at least 50% of the busiest row; formed = at least 5 of the 64 closes in or next to it; a stacked pair = two formed shelves next to each other by price, the lower formed first (earlier volume time center), price rose above the upper after it formed, at least one row between them with at least half of them thin (under 25% of the busiest).';

export const TWO_SHELF_SHORT_V1: TwoShelfShortConfig = deepFreeze({
  kind: 'two_shelf_short',
  id: 'two_shelf_short',
  version: '1.0.0',
  name: 'Two shelves: punch down through the upper shelf (short)',
  short: 'Two-shelf short',
  locked: true,
  side: 'short',
  source: [...TWO_SHELF_SOURCE, SHORT_SOURCE_NOTE],
  rulesText: {
    entry: [
      TWO_SHELF_DEFS,
      'At the upper shelf: a close in the last 3 sessions at or above its bottom edge.',
      'Punch-through: the signal close is below the upper shelf and above the lower shelf (in the gap), with at least half the rows down to the lower shelf thin.',
      'Stop: the highest high of those sessions plus 0.5 x ATR(14), no more than 8% above the close. Target: the lower shelf (row center); reward to risk at least 1:1.',
      'Price above $5; no earnings within the next 5 sessions. Sell short at the next open unless it opens at or above the stop or at or below the target. Ranked by reward to risk.',
    ],
    exit: ['Stop: the high reaches it (a gap up fills at the open); the stop wins when a bar touches both.', 'Target: the lower shelf; cover everything.', 'Time stop: cover at the next open after 10 sessions held.'],
    notes: ['Record only: both shelves and the POC, value-area low and high at the signal are stored on each trade (plan.levels).'],
  },
  rules: TWO_SHELF_PARAMS,
  exit: { stopLossPct: TWO_SHELF_PARAMS.maxStopPct, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: TWO_SHELF_PARAMS.timeStopBars },
  risk: RISK_RAILS,
});

export const TWO_SHELF_LONG_V1: TwoShelfLongConfig = deepFreeze({
  kind: 'two_shelf_long',
  id: 'two_shelf_long',
  version: '1.0.0',
  name: 'Two shelves: break back up out of the lower shelf',
  short: 'Two-shelf long',
  locked: true,
  source: [...TWO_SHELF_SOURCE, 'Bench only (docs/strategy-lifecycle.md): its own virtual $10,000 per trade, risk 0.5% to the stop, at most 5% in one stock, 5 bp per side.'],
  rulesText: {
    entry: [
      TWO_SHELF_DEFS,
      'At the lower shelf: a close in the last 3 sessions at or below its top edge.',
      'Break up: the signal close is above the lower shelf and below the upper shelf (in the gap), with at least half the rows up to the upper shelf thin.',
      'Stop: the lowest low of those sessions minus 0.5 x ATR(14), no more than 8% below the close. Target: the upper shelf (row center); reward to risk at least 1:1.',
      'Price above $5; no earnings within the next 5 sessions. Buy at the next open unless it opens at or below the stop or at or above the target. Ranked by reward to risk.',
    ],
    exit: ['Stop: hit intraday or at the open on a gap; the stop wins when a bar touches both.', 'Target: the upper shelf; sell everything.', 'Time stop: sell at the next open after 10 sessions held.'],
    notes: ['Record only: both shelves and the POC, value-area low and high at the signal are stored on each trade (plan.levels).'],
  },
  rules: TWO_SHELF_PARAMS,
  exit: { stopLossPct: TWO_SHELF_PARAMS.maxStopPct, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: TWO_SHELF_PARAMS.timeStopBars, managed: { partialFrac: 1, trailAtrMult: 0, timeStopBars: TWO_SHELF_PARAMS.timeStopBars, maxBars: TWO_SHELF_PARAMS.timeStopBars } },
  risk: RISK_RAILS,
});

/** First signal session of the bench candidates (forward only: signals count from this close). */
export const BENCH_CANDIDATE_FROM = '2026-12-09';
/** Candidates added later join the bench from their own first session (forward only; nothing before it). */
export const CANDIDATE_FROM: Record<string, string> = Object.freeze({ value_return: '2026-12-14', value_return_short: '2026-12-14', two_shelf_short: '2026-12-14', two_shelf_long: '2026-12-14', value_return_live: '2026-12-14', value_return_short_live: '2026-12-14', two_shelf_short_live: '2026-12-14', two_shelf_long_live: '2026-12-14', turtle_breakout_live: '2026-12-14', high52_live: '2026-12-14' }) as Record<string, string>;

/** First signal session of sleeves added after the portfolio opened (forward only; nothing before it). */
export const DAILY_SLEEVE_FROM: Record<string, string> = Object.freeze({ double7_pullback: '2026-12-03', high52_momentum: '2026-12-03', wolfe_wave: '2026-12-09', session_model: '2026-12-09' }) as Record<string, string>;

export const strategyKey = (s: StrategyConfig) => `${s.family ?? s.id}@${s.version}`;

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
  /** Shown and scored only; never blocks an entry (not counted as a condition by the screener). */
  scored?: boolean;
  /** Skipped by the documented rule for this stock (e.g. monthly WaveTrend under 40 months); shown n/a, not counted. */
  na?: boolean;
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
  if (cfg.kind === 'range_reversion') return evalRange(ctx, i, cfg);
  if (cfg.kind === 'double7_pullback') return evalDouble7(ctx, i, cfg);
  if (cfg.kind === 'high52_momentum') return evalHigh52(ctx, i, cfg);
  if (cfg.kind === 'wolfe_wave') return evalWolfe(ctx, i, cfg);
  if (cfg.kind === 'ibs_reversion') return evalIbs(ctx, i, cfg);
  if (cfg.kind === 'turtle_breakout') return evalTurtle(ctx, i, cfg);
  if (cfg.kind === 'rs_line_high') return evalRsHigh(ctx, i, cfg);
  if (cfg.kind === 'value_return') return evalValueReturn(ctx, i, cfg);
  if (cfg.kind === 'value_return_short') return evalValueReturnShort(ctx, i, cfg);
  if (cfg.kind === 'two_shelf_short' || cfg.kind === 'two_shelf_long') return evalTwoShelf(ctx, i, cfg);
  return evalPead(ctx, i, cfg);
}

/** Close-based exit decided at bar i (sold at the next open). */
export function exitSignalAt(ctx: SignalContext, i: number, cfg: StrategyConfig): boolean {
  if (cfg.exit.exitOnCloseAboveSma5 && isFinite(ctx.ind.sma5[i]) && ctx.bars[i].c > ctx.ind.sma5[i]) return true;
  if (cfg.exit.exitOnCloseNHigh != null && i >= cfg.exit.exitOnCloseNHigh - 1 && ctx.bars[i].c >= maxClose(ctx.bars, i - cfg.exit.exitOnCloseNHigh + 1, i)) return true;
  if (cfg.exit.exitOnIbsAbove != null) { const b = ctx.bars[i]; const rg = b.h - b.l; if (rg > 0 && (b.c - b.l) / rg > cfg.exit.exitOnIbsAbove) return true; }
  if (cfg.exit.exitOnCloseBelowNLow != null && i >= cfg.exit.exitOnCloseBelowNLow && ctx.bars[i].c < minLow(ctx.bars, i - cfg.exit.exitOnCloseBelowNLow, i - 1)) return true;
  if (cfg.exit.exitOnCloseBelowSma50 && isFinite(ctx.ind.sma50[i]) && ctx.bars[i].c < ctx.ind.sma50[i]) return true;
  if (cfg.exit.cipherExit && cfg.kind === 'cipher_confluence') {
    const D = dailyOf(ctx.bars);
    const x = exitPieces(D.highs, D.w, i, cfg.rules.setupWindow, cfg.rules.legBars);
    return x.redOb || x.bearDiv;
  }
  return false;
}

/** Display only: where the daily wave stands vs the trigger (a green dot = wt1 crossing above wt2). */
function dotText(w: { wt1: number[]; wt2: number[] }, i: number, bars: Bar[]) {
  const now = `wt1 ${f1(w.wt1[i])} / wt2 ${f1(w.wt2[i])}`;
  if (!(w.wt1[i] > w.wt2[i])) return `${now}: no cross yet`;
  let k = i;
  while (k > 0 && w.wt1[k - 1] > w.wt2[k - 1]) k--;
  return k === i ? `${now}: crossed today (not a qualifying dot)` : `${now}: already crossed up on ${bars[k].d} (${i - k} sessions ago); the next dot needs a new dip first`;
}

function evalCipher(ctx: SignalContext, i: number, cfg: CipherConfig): CheckResult {
  const r = cfg.rules;
  const D = dailyOf(ctx.bars);
  const w = D.w;
  const p = dailyPieces(D.lows, w, i, r.setupWindow, r.legBars, r.firstDipMax);
  const m = tfState(resampleAt(ctx.bars, i, 'month'));
  const wk = tfState(resampleAt(ctx.bars, i, 'week'));
  const monthlySkip = m.bars < r.monthlyMinBars || !m.available;
  const wtv = (s: { wt1: number; wt2: number }) => `wt1 ${f1(s.wt1)} / wt2 ${f1(s.wt2)}`;
  const a = p.best;
  const dA = a ? ctx.bars[a.a].d : null;
  const items: CheckItem[] = [
    { rule: 'Monthly WaveTrend not bearish', pass: monthlySkip || m.notBearish, value: monthlySkip ? `n/a — only ${m.bars} months of history` : wtv(m), ...(monthlySkip ? { na: true } : {}) },
    { rule: 'Weekly WaveTrend not bearish', pass: wk.notBearish, value: wtv(wk) },
    { rule: 'Weekly money flow positive or rising', pass: wk.mfUp, value: `${f1(wk.mfPrev)} → ${f1(wk.mf)}` },
    { rule: 'Daily: earlier green dot under a red wave (30 sessions)', pass: !!a, value: a ? `${dA} (wt1 ${f1(w.wt1[a.a])}, mf ${f1(w.mf[a.a])})` : 'none' },
    { rule: 'Daily: price dipped further after it', pass: !!a?.furtherDip, value: a ? `low ${f2(a.dipLowB)} vs ${f2(a.dipLowA)}` : 'n/a' },
    { rule: 'Daily: WaveTrend higher low (bullish divergence)', pass: !!a?.higherWtLow, value: a ? `wt1 low ${f1(a.wtLowB)} vs ${f1(a.wtLowA)}` : 'n/a' },
    { rule: 'Daily: money flow turning up', pass: !!a?.mfTurningUp, value: `${f1(w.mf[i - 1])} → ${f1(w.mf[i])}` },
    { rule: 'Daily: second green dot today', pass: p.greenToday, value: dotText(w, i, ctx.bars) },
  ];
  if (r.firstDipMax != null) items.splice(4, 0, { rule: `Daily: first dip reached ${r.firstDipMax} or lower`, pass: !!a, value: a ? `wt1 low ${f1(a.wtLowA)}` : `no green dot under a red wave after a dip to ${r.firstDipMax}` });
  const allPass = items.every((x) => x.pass);
  const b = ctx.bars[i];
  let shelfOn: boolean | null = null, plan: Setup['plan'] | undefined;
  if (r.shelfScored || r.stopBufferAtr != null) {
    const atr = ctx.ind.atr14[i];
    const z = volumeShelf(ctx.bars, i, atr).zones.lookback;
    shelfOn = !!z?.onZone;
    if (r.shelfScored) items.push({ rule: 'Volume shelf (scored, not required): close inside the heavy zone or within 0.5 ATR of its top edge', pass: true, scored: true, value: z?.ref ? `${shelfOn ? 'on the shelf' : 'not on the shelf'} (${f2(z.ref.bottom)}–${f2(z.ref.top)}, ${z.position})` : 'no heavy zone' });
    if (allPass && r.stopBufferAtr != null && a) {
      const top = z?.ref?.top;
      const support = top != null && shelfOn && top < b.c && top > a.dipLowB ? top : a.dipLowB;
      const stop = Math.max(support - r.stopBufferAtr * atr, b.c * (1 - cfg.exit.stopLossPct));
      plan = { stop, target: NaN, atr, rewardRisk: NaN };
    }
  }
  return {
    items,
    allPass,
    extra: {
      groups: { monthly: [0], weekly: [1, 2], daily: [3, 4, 5, 6, 7] },
      daily: { wt1: w.wt1[i], wt2: w.wt2[i], vwap: w.vwap[i], mf: w.mf[i] },
      weekly: wk,
      monthly: { ...m, skipped: monthlySkip },
      firstDot: dA,
      ...(shelfOn != null ? { shelfOn } : {}),
      ...(plan ? { plan } : {}),
    },
    setup: allPass
      ? plan
        ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: (shelfOn ? 1000 : 0) + (a!.wtLowB - a!.wtLowA), plan, notes: [`1st green dot ${dA}`, `wt1 low ${f1(a!.wtLowA)} → ${f1(a!.wtLowB)}`, `weekly mf ${f1(wk.mf)}`, `shelf ${shelfOn ? 'yes' : 'no'}`, `stop ${f2(plan.stop)} (${f1(((b.c - plan.stop) / b.c) * 100)}% below the close)`] }
        : { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: a!.wtLowB - a!.wtLowA, notes: [`1st green dot ${dA}`, `wt1 low ${f1(a!.wtLowA)} → ${f1(a!.wtLowB)}`, `weekly mf ${f1(wk.mf)}`] }
      : null,
  };
}

/** Next scheduled earnings report within `sessions` weekday sessions after bar i (inclusive of the signal day: an after-close report lands before the fill). */
export function earningsWithin(ctx: SignalContext, i: number, sessions: number): EarningsEvent | null {
  if (!ctx.earnings.length) return null;
  const d = ctx.bars[i].d.slice(0, 10); // intraday bars carry 'YYYY-MM-DD HH:MM'
  const t = new Date(d + 'T12:00:00Z');
  let n = 0;
  while (n < sessions) {
    t.setUTCDate(t.getUTCDate() + 1);
    const wd = t.getUTCDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  const end = t.toISOString().slice(0, 10);
  return ctx.earnings.filter((e) => e.date >= d && e.date <= end).sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;
}

function evalRange(ctx: SignalContext, i: number, cfg: RangeConfig): CheckResult {
  const { earningsBlackoutSessions, ...P } = cfg.rules;
  const rd = readRange(ctx.bars, ctx.ind.atr14, i, P as RangeParams);
  const ev = earningsWithin(ctx, i, earningsBlackoutSessions);
  const items: CheckItem[] = rd.checks.map((c) => ({ rule: c.label, pass: c.pass, value: c.value }));
  items.push({ rule: `No earnings report scheduled within the next ${earningsBlackoutSessions} sessions`, pass: !ev, value: ev ? `reports ${ev.date} (${ev.time})` : 'none on the calendar' });
  const allPass = rd.state === 'signal' && !ev;
  const b = ctx.bars[i];
  const atr = ctx.ind.atr14[i];
  return {
    items,
    allPass,
    extra: { range: rd.range, profile: rd.profile, position: rd.position, entry: rd.entry, stop: rd.stop, target: rd.target, rewardRisk: rd.rewardRisk, maxEntry: rd.maxEntry, state: rd.state, earningsSoon: ev },
    setup: allPass
      ? {
          symbol: ctx.symbol,
          strategy: strategyKey(cfg),
          signalDate: b.d,
          refPrice: b.c,
          pivot: null,
          maxEntry: rd.maxEntry!,
          score: rd.rewardRisk!,
          plan: { stop: rd.stop!, target: rd.target!, atr, rewardRisk: rd.rewardRisk! },
          notes: [`range ${f2(rd.range!.lo)}–${f2(rd.range!.hi)} (${f1(rd.range!.widthAtr)}× ATR)`, `floor ${f2(rd.profile!.floorLow)}, stop ${f2(rd.stop!)} (${f1(((b.c - rd.stop!) / b.c) * 100)}%)`, `target VAH ${f2(rd.target!)} · ${f2(rd.rewardRisk!)}:1`],
        }
      : null,
  };
}

function evalWolfe(ctx: SignalContext, i: number, cfg: WolfeConfig): CheckResult {
  const r = cfg.rules;
  const b = ctx.bars[i];
  const w = readWolfe(ctx.bars, i, ctx.ind.atr14[i]);
  const has = !!w.pts && w.shape;
  const P = w.pts;
  const pd = (k: number) => (P ? ctx.bars[P[k].i].d.slice(5) : '');
  const items: CheckItem[] = [
    { rule: 'Five alternating swing points (low, high, low, high, low) in the last 120 sessions; point 5 confirmed today', pass: has && w.fresh, value: has ? `${pd(0)} ${f2(P![0].p)} · ${pd(1)} ${f2(P![1].p)} · ${pd(2)} ${f2(P![2].p)} · ${pd(3)} ${f2(P![3].p)} · ${pd(4)} ${f2(P![4].p)}${w.fresh ? '' : ' (point 5 is older)'}` : 'none' },
    { rule: 'Point 3 below point 1; point 4 below point 2 and above point 1', pass: has && w.order, value: has ? `3 ${f2(P![2].p)} vs 1 ${f2(P![0].p)}; 4 ${f2(P![3].p)} vs 2 ${f2(P![1].p)}` : 'n/a' },
    { rule: 'Wedge closes in (the 2–4 line closes on the 1–3 line)', pass: has && w.converging, value: has ? (w.converging ? 'yes' : 'no') : 'n/a' },
    { rule: 'Point 5 below point 3 and below the 1–3 line (overshoot)', pass: has && w.overshoot, value: has && w.line13AtP5 != null ? `5 ${f2(P![4].p)} vs line ${f2(w.line13AtP5)}` : 'n/a' },
    { rule: 'Point 1 to 5 spans 20+ sessions, every leg 3+', pass: has && w.spans, value: has ? `${P![4].i - P![0].i} sessions` : 'n/a' },
    { rule: 'Stop (point 5 − 0.25 ATR) within 8% of the close', pass: has && w.stopPct != null && w.stopPct > 0 && w.stopPct <= r.maxStopPct, value: has && w.stop != null && w.stopPct != null ? `${f2(w.stop)} (${f1(w.stopPct * 100)}% below)` : 'n/a' },
    { rule: `Reward to risk at least ${r.minRewardRisk}:1 to the 1–4 line`, pass: has && w.rewardRisk != null && w.rewardRisk >= r.minRewardRisk, value: has && w.target != null && w.rewardRisk != null ? `target ${f2(w.target)} · ${f2(w.rewardRisk)}:1` : 'n/a' },
    { rule: `Price above $${r.minPrice}`, pass: b.c > r.minPrice, value: f2(b.c) },
  ];
  const allPass = items.every((x) => x.pass);
  const plan = allPass && w.stop != null && w.target != null && w.rewardRisk != null ? { stop: w.stop, target: w.target, atr: ctx.ind.atr14[i], rewardRisk: w.rewardRisk } : undefined;
  return {
    items,
    allPass,
    extra: { ...(plan ? { plan } : {}), ...(P ? { points: P.map((x) => ({ d: ctx.bars[x.i].d, p: x.p, kind: x.kind })) } : {}) },
    setup: allPass && plan
      ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: (plan.target + plan.stop) / 2, score: plan.rewardRisk, plan,
          notes: [`points ${P!.map((x) => `${ctx.bars[x.i].d.slice(5)} ${f2(x.p)}`).join(' · ')}`, `stop ${f2(plan.stop)} (${f1(w.stopPct! * 100)}% below the close)`, `target ${f2(plan.target)} (1–4 line) · ${f2(plan.rewardRisk)}:1`] }
      : null,
  };
}

function evalValueReturn(ctx: SignalContext, i: number, cfg: ValueReturnConfig): CheckResult {
  const P = cfg.rules;
  const rd = readValueReturn(ctx.bars, ctx.ind.atr14, i, P);
  const ev = earningsWithin(ctx, i, P.earningsBlackoutSessions);
  const items: CheckItem[] = rd.checks.map((c) => ({ rule: c.label, pass: c.pass, value: c.value }));
  items.push({ rule: `No earnings report scheduled within the next ${P.earningsBlackoutSessions} sessions`, pass: !ev, value: ev ? `reports ${ev.date} (${ev.time})` : 'none on the calendar' });
  const allPass = rd.ready && rd.allPass && !ev;
  const b = ctx.bars[i];
  const atr = ctx.ind.atr14[i];
  const pv = rd.profile;
  return {
    items,
    allPass,
    extra: { profile: pv, push: rd.pushIdx.map((k) => ctx.bars[k].d), stop: rd.stop, target: rd.target, rewardRisk: rd.rewardRisk, earningsSoon: ev },
    setup: allPass && pv && rd.stop != null && rd.rewardRisk != null
      ? {
          symbol: ctx.symbol,
          strategy: strategyKey(cfg),
          signalDate: b.d,
          refPrice: b.c,
          pivot: null,
          // skip an open at or above the POC (a tiny margin under it turns the fill's "above" test into "at or above")
          maxEntry: pv.poc * (1 - 1e-9),
          score: rd.rewardRisk,
          plan: { stop: rd.stop, target: pv.poc, atr, rewardRisk: rd.rewardRisk, levels: { poc: pv.poc, val: pv.val, vah: pv.vah } },
          notes: [`push below VAL ${f2(pv.val)} on ${rd.pushIdx.map((k) => ctx.bars[k].d.slice(5)).join(', ')}, back inside at ${f2(b.c)}`, `stop ${f2(rd.stop)} (${f1((rd.stopPct ?? 0) * 100)}% below the close)`, `target POC ${f2(pv.poc)} · ${f2(rd.rewardRisk)}:1 · VAH ${f2(pv.vah)}`],
        }
      : null,
  };
}

function evalValueReturnShort(ctx: SignalContext, i: number, cfg: ValueReturnShortConfig): CheckResult {
  const P = cfg.rules;
  const rd = readValueReturnShort(ctx.bars, ctx.ind.atr14, i, P);
  const ev = earningsWithin(ctx, i, P.earningsBlackoutSessions);
  const items: CheckItem[] = rd.checks.map((c) => ({ rule: c.label, pass: c.pass, value: c.value }));
  items.push({ rule: `No earnings report scheduled within the next ${P.earningsBlackoutSessions} sessions`, pass: !ev, value: ev ? `reports ${ev.date} (${ev.time})` : 'none on the calendar' });
  const allPass = rd.ready && rd.allPass && !ev;
  const b = ctx.bars[i];
  const pv = rd.profile;
  return {
    items, allPass,
    extra: { side: 'short', profile: pv, push: rd.pushIdx.map((k) => ctx.bars[k].d), stop: rd.stop, target: rd.target, rewardRisk: rd.rewardRisk, earningsSoon: ev },
    setup: allPass && pv && rd.stop != null && rd.rewardRisk != null
      ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: rd.rewardRisk,
          plan: { stop: rd.stop, target: pv.poc, atr: ctx.ind.atr14[i], rewardRisk: rd.rewardRisk, levels: { poc: pv.poc, val: pv.val, vah: pv.vah } },
          notes: [`SHORT: push above VAH ${f2(pv.vah)} on ${rd.pushIdx.map((k) => ctx.bars[k].d.slice(5)).join(', ')}, back inside at ${f2(b.c)}`, `stop ${f2(rd.stop)} (${f1((rd.stopPct ?? 0) * 100)}% above the close)`, `target POC ${f2(pv.poc)} · ${f2(rd.rewardRisk)}:1 · VAL ${f2(pv.val)}`] }
      : null,
  };
}

function evalTwoShelf(ctx: SignalContext, i: number, cfg: TwoShelfConfig): CheckResult {
  const P = cfg.rules;
  const short = cfg.kind === 'two_shelf_short';
  const rd = readTwoShelf(ctx.bars, ctx.ind.atr14, i, short ? 'short' : 'long', P);
  const ev = earningsWithin(ctx, i, P.earningsBlackoutSessions);
  const items: CheckItem[] = rd.checks.map((c) => ({ rule: c.label, pass: c.pass, value: c.value }));
  items.push({ rule: `No earnings report scheduled within the next ${P.earningsBlackoutSessions} sessions`, pass: !ev, value: ev ? `reports ${ev.date} (${ev.time})` : 'none on the calendar' });
  const allPass = rd.ready && rd.allPass && !ev;
  const b = ctx.bars[i];
  const pv = rd.profile, pr = rd.pair;
  return {
    items, allPass,
    extra: { side: short ? 'short' : 'long', profile: pv, pair: pr, trigger: rd.trigIdx.map((k) => ctx.bars[k].d), stop: rd.stop, target: rd.target, rewardRisk: rd.rewardRisk, earningsSoon: ev },
    setup: allPass && pv && pr && rd.stop != null && rd.target != null && rd.rewardRisk != null
      ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null,
          // long: skip an open at or above the upper shelf (the target); short: the short fill checks stop and target itself
          maxEntry: short ? null : rd.target * (1 - 1e-9),
          score: rd.rewardRisk,
          plan: { stop: rd.stop, target: rd.target, atr: ctx.ind.atr14[i], rewardRisk: rd.rewardRisk, levels: { poc: pv.poc, val: pv.val, vah: pv.vah }, shelves: { lower: pr.lower.mid, lowerLow: pr.lower.low, lowerHigh: pr.lower.high, upper: pr.upper.mid, upperLow: pr.upper.low, upperHigh: pr.upper.high, gapRows: pr.gapRows } },
          notes: [`${short ? 'SHORT: punched down through' : 'broke up out of'} ${short ? `the upper shelf ${f2(pr.upper.low)}–${f2(pr.upper.high)}` : `the lower shelf ${f2(pr.lower.low)}–${f2(pr.lower.high)}`}, close ${f2(b.c)} in the gap`, `stop ${f2(rd.stop)} (${f1((rd.stopPct ?? 0) * 100)}%)`, `target ${short ? 'lower' : 'upper'} shelf ${f2(rd.target)} · ${f2(rd.rewardRisk)}:1`] }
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

const maxClose = (bars: Bar[], from: number, to: number) => { let m = -Infinity; for (let k = Math.max(0, from); k <= to; k++) m = Math.max(m, bars[k].c); return m; };
const minClose = (bars: Bar[], from: number, to: number) => { let m = Infinity; for (let k = Math.max(0, from); k <= to; k++) m = Math.min(m, bars[k].c); return m; };

function evalDouble7(ctx: SignalContext, i: number, cfg: Double7Config): CheckResult {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const n = r.lowLookback;
  const lo = i >= n - 1 ? minClose(bars, i - n + 1, i) : NaN;
  const items: CheckItem[] = [
    { rule: 'Close above the 200-day average', pass: b.c > ind.sma200[i], value: `${f2(b.c)} vs ${f2(ind.sma200[i])}` },
    { rule: `Close is the lowest close of the last ${n} sessions`, pass: isFinite(lo) && b.c <= lo, value: isFinite(lo) ? `${f2(b.c)} vs the lowest of the prior ${n - 1} closes ${f2(minClose(bars, i - n + 1, i - 1))}` : 'n/a' },
    { rule: `Price above $${r.minPrice}`, pass: b.c > r.minPrice, value: f2(b.c) },
  ];
  const allPass = ind.sma200[i] > 0 && items.every((x) => x.pass);
  const pctBelow = (ind.sma200[i] > 0 ? b.c / ind.sma200[i] - 1 : NaN);
  return {
    items,
    allPass,
    extra: { low7: lo },
    setup: allPass ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: -(ind.rsi2[i] ?? 0), notes: [`close ${f2(b.c)} is a ${n}-day closing low`, `${pctS(pctBelow)} vs the 200-day average`] } : null,
  };
}

function evalHigh52(ctx: SignalContext, i: number, cfg: High52Config): CheckResult {
  const r = cfg.rules;
  const { bars } = ctx;
  const b = bars[i];
  const n = r.highLookback;
  const ready = i >= n - 1;
  const prior = ready ? maxClose(bars, i - n + 1, i - 1) : NaN;
  const mUp = ctx.marketUp(b.d);
  const mom = i >= r.momentumBars ? b.c / bars[i - r.momentumBars].c - 1 : NaN;
  const items: CheckItem[] = [
    { rule: 'Market in uptrend (SPY above its 200-day average)', pass: !r.requireMarketUptrend || mUp, value: mUp ? 'yes' : 'no' },
    { rule: 'New 52-week closing high (above the highest close of the prior 251 sessions)', pass: ready && b.c > prior, value: ready ? `${f2(b.c)} vs ${f2(prior)} (${pctS(b.c / prior - 1)})` : `only ${i + 1} sessions of history (needs ${n})` },
    { rule: `Price above $${r.minPrice}`, pass: b.c > r.minPrice, value: f2(b.c) },
  ];
  const allPass = ready && items.every((x) => x.pass);
  return {
    items,
    allPass,
    extra: { priorHigh: prior, momentum: mom },
    setup: allPass ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: isFinite(mom) ? mom : 0, notes: [`new 52-week closing high ${f2(b.c)} (prior ${f2(prior)})`, `6-month return ${pctS(mom)}`] } : null,
  };
}


const maxHigh = (bars: Bar[], from: number, to: number) => { let m = -Infinity; for (let k = Math.max(0, from); k <= to; k++) m = Math.max(m, bars[k].h); return m; };
const minLow = (bars: Bar[], from: number, to: number) => { let m = Infinity; for (let k = Math.max(0, from); k <= to; k++) m = Math.min(m, bars[k].l); return m; };

/** Internal bar strength of one bar: where the close sits in the day's range (0 = the low, 1 = the high); NaN on a zero-range bar. */
export const ibsOf = (b: Bar) => (b.h > b.l ? (b.c - b.l) / (b.h - b.l) : NaN);

function evalIbs(ctx: SignalContext, i: number, cfg: IbsConfig): CheckResult {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const ibs = ibsOf(b);
  const items: CheckItem[] = [
    { rule: 'Close above the 200-day average', pass: b.c > ind.sma200[i], value: `${f2(b.c)} vs ${f2(ind.sma200[i])}` },
    { rule: `Internal bar strength (close - low) / (high - low) below ${r.maxIbs}`, pass: isFinite(ibs) && ibs < r.maxIbs, value: f2(ibs) },
    { rule: `Price above $${r.minPrice}`, pass: b.c > r.minPrice, value: f2(b.c) },
  ];
  const allPass = ind.sma200[i] > 0 && items.every((x) => x.pass);
  return {
    items,
    allPass,
    extra: { ibs },
    setup: allPass ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: -ibs, notes: [`IBS ${f2(ibs)} < ${r.maxIbs} (close in the bottom of the day's range)`, `close ${f2(b.c)} above 200-day ${f2(ind.sma200[i])}`] } : null,
  };
}

function evalTurtle(ctx: SignalContext, i: number, cfg: TurtleConfig): CheckResult {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const n = r.entryLookback;
  const ready = i >= n;
  const prior = ready ? maxHigh(bars, i - n, i - 1) : NaN;
  const atr = ind.atr14[i];
  const stop = isFinite(atr) ? b.c - Math.min(r.stopAtr * atr, r.maxStopPct * b.c) : NaN;
  const items: CheckItem[] = [
    { rule: `Close above the highest high of the prior ${n} sessions`, pass: ready && b.c > prior, value: ready ? `${f2(b.c)} vs ${f2(prior)}` : `only ${i + 1} sessions of history (needs ${n + 1})` },
    { rule: `Price above $${r.minPrice}`, pass: b.c > r.minPrice, value: f2(b.c) },
    { rule: 'ATR(14) available for the 2N stop', pass: isFinite(atr) && atr > 0, value: f2(atr) },
  ];
  const allPass = items.every((x) => x.pass) && stop < b.c;
  return {
    items,
    allPass,
    extra: { priorHigh: prior, stop },
    setup: allPass
      ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: prior, maxEntry: null, score: (b.c - prior) / atr, plan: { stop, target: NaN, atr, rewardRisk: NaN },
          notes: [`close ${f2(b.c)} cleared the ${n}-session high ${f2(prior)}`, `stop ${f2(stop)} (${f1(((b.c - stop) / b.c) * 100)}% below the close; 2 x ATR capped at ${f1(r.maxStopPct * 100)}%)`] }
      : null,
  };
}

function evalRsHigh(ctx: SignalContext, i: number, cfg: RsHighConfig): CheckResult {
  const r = cfg.rules;
  const { bars, ind } = ctx;
  const b = bars[i];
  const n = r.lookback;
  const rs = (k: number) => bars[k].c / ctx.marketClose(bars[k].d);
  const ready = i >= n - 1;
  let prior = -Infinity;
  let bad = false;
  if (ready) for (let k = i - n + 1; k < i; k++) { const v = rs(k); if (!isFinite(v)) { bad = true; break; } prior = Math.max(prior, v); }
  const now = rs(i);
  const hit = ready && !bad && isFinite(now) && now > prior;
  const items: CheckItem[] = [
    { rule: 'RS line (close / SPY close) above its highest value of the prior 251 sessions', pass: hit, value: ready && !bad && isFinite(now) ? `${now.toFixed(4)} vs ${prior.toFixed(4)} (${pctS(now / prior - 1)})` : ready ? 'SPY history incomplete' : `only ${i + 1} sessions of history (needs ${n})` },
    { rule: 'Close above the 200-day average', pass: b.c > ind.sma200[i], value: `${f2(b.c)} vs ${f2(ind.sma200[i])}` },
    { rule: `Price above $${r.minPrice}`, pass: b.c > r.minPrice, value: f2(b.c) },
  ];
  const allPass = ind.sma200[i] > 0 && items.every((x) => x.pass);
  return {
    items,
    allPass,
    extra: { rs: now, priorRs: prior },
    setup: allPass ? { symbol: ctx.symbol, strategy: strategyKey(cfg), signalDate: b.d, refPrice: b.c, pivot: null, maxEntry: null, score: now / prior - 1, notes: [`RS line ${now.toFixed(4)} is a new 52-week high (prior ${prior.toFixed(4)})`, `close ${f2(b.c)} above 200-day ${f2(ind.sma200[i])}`] } : null,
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
