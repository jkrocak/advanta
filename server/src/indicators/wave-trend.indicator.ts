import { OHLCV } from '../market-data/market-data.types';
import { WaveTrendResult } from './indicators.types';

function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const result: number[] = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    const val = i === 0 ? values[0] : values[i] * k + prev * (1 - k);
    result.push(val);
    prev = val;
  }
  return result;
}

function sma(values: number[], period: number): number[] {
  return values.map((_, i) => {
    if (i < period - 1) return 0;
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += values[j];
    return sum / period;
  });
}

export function computeWaveTrend(candles: OHLCV[], channelLength = 10, avgLength = 21): WaveTrendResult {
  const ap = candles.map(c => (c.high + c.low + c.close) / 3);
  const esa = ema(ap, channelLength);
  const d = ema(ap.map((v, i) => Math.abs(v - esa[i])), channelLength);
  const ci = ap.map((v, i) => d[i] !== 0 ? (v - esa[i]) / (0.015 * d[i]) : 0);
  const wt1 = ema(ci, avgLength);
  const wt2 = sma(wt1, 4);

  const crosses: WaveTrendResult['crosses'] = [];
  for (let i = 1; i < wt1.length; i++) {
    if (wt1[i - 1] <= wt2[i - 1] && wt1[i] > wt2[i]) crosses.push({ index: i, direction: 'up' });
    if (wt1[i - 1] >= wt2[i - 1] && wt1[i] < wt2[i]) crosses.push({ index: i, direction: 'down' });
  }

  return { wt1, wt2, crosses };
}
