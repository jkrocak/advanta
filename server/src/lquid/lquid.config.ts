import { BASE_BREAKOUT_V1, StrategyConfig } from './core/strategies';

/**
 * Universe: ALAB plus liquid US large/mid caps across sectors, including
 * names that have been weak, so the screener is not only today's winners.
 */
export const UNIVERSE = [
  'ALAB', 'AAPL', 'ADBE', 'AMAT', 'AMD', 'AMZN', 'ANET', 'APP', 'ASML', 'AVGO', 'AXON', 'BA', 'BABA', 'BIIB', 'CAT',
  'CHWY', 'COST', 'CRDO', 'CRM', 'CRWD', 'CSCO', 'CVS', 'DDOG', 'DIS', 'DOCU', 'EL', 'ETN', 'ETSY', 'F', 'GE', 'GILD',
  'GOOGL', 'HOOD', 'IBM', 'INTC', 'INTU', 'ISRG', 'JPM', 'KHC', 'KLAC', 'LCID', 'LLY', 'LRCX', 'LULU', 'MA', 'META',
  'MMM', 'MO', 'MRNA', 'MRVL', 'MSFT', 'MU', 'NET', 'NFLX', 'NKE', 'NOW', 'NVDA', 'ORCL', 'PANW', 'PFE', 'PLTR',
  'PTON', 'PYPL', 'QCOM', 'RIVN', 'SBUX', 'SHOP', 'SMCI', 'SNAP', 'SNOW', 'T', 'TDOC', 'TGT', 'TSLA', 'TSM',
  'TWLO', 'TXN', 'U', 'UBER', 'V', 'VRT', 'VZ', 'XOM', 'XYZ', 'ZM',
];

export const MARKET_SYMBOL = 'SPY';
export const FOCUS_SYMBOL = 'ALAB';

/** The one locked strategy version the paper account runs. */
export const ACTIVE_STRATEGY: StrategyConfig = BASE_BREAKOUT_V1;

/** Slippage + fees assumed per side on paper fills. */
export const COST_PER_SIDE = 0.0005;

export const TRADING_MODE = 'paper' as const;
