import { OHLCV } from '../market-data/market-data.types';
import { MoneyFlowResult } from './indicators.types';

export function computeMoneyFlow(candles: OHLCV[], period = 14): MoneyFlowResult {
  const mfi: number[] = new Array(candles.length).fill(0);

  for (let i = period; i < candles.length; i++) {
    let posFlow = 0, negFlow = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const typicalPrice = (candles[j].high + candles[j].low + candles[j].close) / 3;
      const prevTypical = j > 0 ? (candles[j - 1].high + candles[j - 1].low + candles[j - 1].close) / 3 : typicalPrice;
      const rawFlow = typicalPrice * candles[j].volume;
      if (typicalPrice > prevTypical) posFlow += rawFlow;
      else negFlow += rawFlow;
    }
    const ratio = negFlow === 0 ? 100 : posFlow / negFlow;
    mfi[i] = 100 - 100 / (1 + ratio);
  }

  const zones: MoneyFlowResult['zones'] = [];
  mfi.forEach((val, i) => {
    if (val > 80) zones.push({ index: i, type: 'overbought' });
    if (val < 20) zones.push({ index: i, type: 'oversold' });
  });

  return { mfi, zones };
}
