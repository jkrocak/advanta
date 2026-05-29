import { OHLCV } from '../market-data/market-data.types';
import { DetectedDivergence } from './indicators.types';

function findPivotHighs(values: number[], lookback = 5): number[] {
  const pivots: number[] = [];
  for (let i = lookback; i < values.length - lookback; i++) {
    let isHigh = true;
    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j !== i && values[j] >= values[i]) { isHigh = false; break; }
    }
    if (isHigh) pivots.push(i);
  }
  return pivots;
}

function findPivotLows(values: number[], lookback = 5): number[] {
  const pivots: number[] = [];
  for (let i = lookback; i < values.length - lookback; i++) {
    let isLow = true;
    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j !== i && values[j] <= values[i]) { isLow = false; break; }
    }
    if (isLow) pivots.push(i);
  }
  return pivots;
}

export function detectDivergences(candles: OHLCV[], wt1: number[], rsi: number[]): DetectedDivergence[] {
  const closes = candles.map(c => c.close);
  const divergences: DetectedDivergence[] = [];

  const priceLows = findPivotLows(closes);
  const priceHighs = findPivotHighs(closes);
  const wtLows = findPivotLows(wt1);
  const wtHighs = findPivotHighs(wt1);
  const rsiLows = findPivotLows(rsi);
  const rsiHighs = findPivotHighs(rsi);

  // Regular bullish: price lower low, indicator higher low
  for (let i = 1; i < priceLows.length; i++) {
    const pi1 = priceLows[i - 1], pi2 = priceLows[i];
    if (closes[pi2] < closes[pi1]) {
      for (const li of [wtLows, rsiLows]) {
        const indicator = li === wtLows ? 'wt' : 'rsi' as const;
        const vals = li === wtLows ? wt1 : rsi;
        const nearby = li.filter(j => Math.abs(j - pi2) <= 10);
        for (const ni of nearby) {
          const prev = li.find(j => j < ni && Math.abs(j - pi1) <= 10);
          if (prev !== undefined && vals[ni] > vals[prev]) {
            divergences.push({ type: 'regular_bullish', startIndex: prev, endIndex: ni, indicator, startTime: candles[prev]?.time, endTime: candles[ni]?.time });
          }
        }
      }
    }
  }

  // Regular bearish: price higher high, indicator lower high
  for (let i = 1; i < priceHighs.length; i++) {
    const pi1 = priceHighs[i - 1], pi2 = priceHighs[i];
    if (closes[pi2] > closes[pi1]) {
      for (const hi of [wtHighs, rsiHighs]) {
        const indicator = hi === wtHighs ? 'wt' : 'rsi' as const;
        const vals = hi === wtHighs ? wt1 : rsi;
        const nearby = hi.filter(j => Math.abs(j - pi2) <= 10);
        for (const ni of nearby) {
          const prev = hi.find(j => j < ni && Math.abs(j - pi1) <= 10);
          if (prev !== undefined && vals[ni] < vals[prev]) {
            divergences.push({ type: 'regular_bearish', startIndex: prev, endIndex: ni, indicator, startTime: candles[prev]?.time, endTime: candles[ni]?.time });
          }
        }
      }
    }
  }

  return divergences.slice(-10);
}
