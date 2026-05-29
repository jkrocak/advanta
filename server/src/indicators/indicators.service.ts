import { Injectable } from '@nestjs/common';
import { OHLCV } from '../market-data/market-data.types';
import { IndicatorSnapshot } from './indicators.types';
import { computeWaveTrend } from './wave-trend.indicator';
import { computeMoneyFlow } from './money-flow.indicator';
import { computeRsi } from './rsi.indicator';
import { computeVwap } from './vwap.indicator';
import { detectDivergences } from './divergence.detector';

@Injectable()
export class IndicatorsService {
  computeSnapshot(candles: OHLCV[]): IndicatorSnapshot {
    if (candles.length < 50) {
      return this.emptySnapshot();
    }

    const waveTrend = computeWaveTrend(candles);
    const moneyFlow = computeMoneyFlow(candles);
    const rsi = computeRsi(candles.map(c => c.close));
    const vwap = computeVwap(candles);
    const divergences = detectDivergences(candles, waveTrend.wt1, rsi.rsi);

    return { waveTrend, moneyFlow, rsi, vwap, divergences };
  }

  private emptySnapshot(): IndicatorSnapshot {
    return {
      waveTrend: { wt1: [], wt2: [], crosses: [] },
      moneyFlow: { mfi: [], zones: [] },
      rsi: { rsi: [], overbought: false, oversold: false },
      vwap: { vwap: [], deviation: [] },
      divergences: [],
    };
  }
}
