import { OHLCV } from '../market-data/market-data.types';

export interface WaveTrendResult {
  wt1: number[];
  wt2: number[];
  crosses: { index: number; direction: 'up' | 'down' }[];
}

export interface MoneyFlowResult {
  mfi: number[];
  zones: { index: number; type: 'overbought' | 'oversold' }[];
}

export interface RsiResult {
  rsi: number[];
  overbought: boolean;
  oversold: boolean;
}

export interface VwapResult {
  vwap: number[];
  deviation: number[];
}

export interface DetectedDivergence {
  type: 'regular_bullish' | 'regular_bearish' | 'hidden_bullish' | 'hidden_bearish';
  startIndex: number;
  endIndex: number;
  indicator: 'wt' | 'rsi';
  startTime?: number;
  endTime?: number;
}

export interface IndicatorSnapshot {
  waveTrend: WaveTrendResult;
  moneyFlow: MoneyFlowResult;
  rsi: RsiResult;
  vwap: VwapResult;
  divergences: DetectedDivergence[];
}
