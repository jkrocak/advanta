import { liveOf } from './core/live';
import { UNIVERSE_ADDED, UNIVERSE_ADDED_EFFECTIVE_FROM, UNIVERSE_BASE } from './universe';
import { BASE_BREAKOUT_V1, IBS_REVERSION_V1, RS_HIGH_V1, TURTLE_V1, VALUE_RETURN_V1, VALUE_RETURN_SHORT_V1, TWO_SHELF_SHORT_V1, TWO_SHELF_LONG_V1, CIPHER_V1, CIPHER_V1_1, DOUBLE7_V1, HIGH52_V1, PEAD_V1, PULLBACK_RSI2_V1, RANGE_REVERSION_V1, StrategyConfig, WOLFE_V1 } from './core/strategies';

/**
 * Universe: the 85 original names (incl. ALAB) plus 165 liquid S&P 500 / Nasdaq-100 names,
 * locked as universe_v1 (see universe.ts and docs/UNIVERSE.md).
 */
export const UNIVERSE: string[] = [...UNIVERSE_BASE, ...UNIVERSE_ADDED.map((x) => x[0])];
/** Session from which a symbol may generate signals (original names: always). */
const ADDED = new Set(UNIVERSE_ADDED.map((x) => x[0]));
export const eligibleFrom = (symbol: string): string => (ADDED.has(symbol) ? UNIVERSE_ADDED_EFFECTIVE_FROM : '0000-00-00');

export const MARKET_SYMBOL = 'SPY';
/** Context-only series for the market arrows panel (never traded): Nasdaq-100 ETF and the CBOE volatility index. */
// QQQ and ^VIX feed the market context (by index: keep them first). ^DJI is display only (the Live header's Dow chip).
export const CONTEXT_SYMBOLS = ['QQQ', '^VIX', '^DJI'];
export const FOCUS_SYMBOL = 'ALAB';

/**
 * Locked strategy versions paper-traded side by side, one $10k account each. First = headline.
 * The first four are the original v1.0.0 set (unchanged); later entries are new accounts that start forward-only.
 */
export const STRATEGIES: StrategyConfig[] = [PULLBACK_RSI2_V1, BASE_BREAKOUT_V1, PEAD_V1, CIPHER_V1, RANGE_REVERSION_V1, CIPHER_V1_1, DOUBLE7_V1, HIGH52_V1, WOLFE_V1];
/**
 * Bench candidates (scouted, docs/strategy-scouting.md): NOT in STRATEGIES, so the screener, the floor and the Strategies
 * page never see them. They start on the bench tier (BenchService paper trades them in the background) and join the
 * portfolio's sleeves only if the lifecycle review promotes them (docs/strategy-lifecycle.md).
 */
export const CANDIDATES: StrategyConfig[] = [IBS_REVERSION_V1, TURTLE_V1, RS_HIGH_V1, VALUE_RETURN_V1, VALUE_RETURN_SHORT_V1, TWO_SHELF_SHORT_V1, TWO_SHELF_LONG_V1];
/**
 * Intraday "_live" bench versions (docs/INTRADAY-TRIGGER-SPEC.md; Captian review Dec 13, decisions a to d): each its own
 * family, 1.0.0, rules of its close-based parent unchanged except trigger timing (and the prior session's ATR in the stop).
 * Bench only; the portfolio strategies are not changed (HI52's portfolio switch is a later round).
 */
export const LIVE_CANDIDATES: StrategyConfig[] = [
  liveOf(VALUE_RETURN_V1, 'value_return_live', 'Value return (live)'),
  liveOf(VALUE_RETURN_SHORT_V1, 'value_return_short_live', 'Value return short (live)'),
  liveOf(TWO_SHELF_SHORT_V1, 'two_shelf_short_live', 'Two-shelf short (live)'),
  liveOf(TWO_SHELF_LONG_V1, 'two_shelf_long_live', 'Two-shelf long (live)'),
  liveOf(TURTLE_V1, 'turtle_breakout_live', 'Turtle (live)'),
  liveOf(HIGH52_V1, 'high52_live', '52-wk high (live)'),
];
/** Every daily strategy the tier registry can place: the original set plus the candidates. */
export const ALL_DAILY: StrategyConfig[] = [...STRATEGIES, ...CANDIDATES, ...LIVE_CANDIDATES];
export const HEADLINE = PULLBACK_RSI2_V1;

/** Paper sub-account per strategy family (base_breakout keeps its original account name). */
export const accountFor = (s: StrategyConfig) => (s.id === 'base_breakout' ? 'default' : s.id);

/** Slippage + fees assumed per side on paper fills. */
export const COST_PER_SIDE = 0.0005;

export const TRADING_MODE = 'paper' as const;
