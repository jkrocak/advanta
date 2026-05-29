import { OHLCV } from '../market-data/market-data.types';
import { VwapResult } from './indicators.types';

export function computeVwap(candles: OHLCV[]): VwapResult {
  let cumVolume = 0, cumPriceVolume = 0;
  const vwap: number[] = [];
  const deviation: number[] = [];

  for (const c of candles) {
    const typical = (c.high + c.low + c.close) / 3;
    cumVolume += c.volume;
    cumPriceVolume += typical * c.volume;
    const vwapVal = cumVolume > 0 ? cumPriceVolume / cumVolume : typical;
    vwap.push(vwapVal);
    deviation.push(vwapVal > 0 ? (c.close - vwapVal) / vwapVal : 0);
  }

  return { vwap, deviation };
}
