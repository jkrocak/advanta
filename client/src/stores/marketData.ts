import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { OHLCV, IndicatorUpdate } from '../types'

export const useMarketDataStore = defineStore('marketData', () => {
  const currentSymbol = ref('BTCUSDT')
  const currentInterval = ref('1h')
  const candles = ref<OHLCV[]>([])
  const livePrice = ref<number | null>(null)
  const indicators = ref<IndicatorUpdate | null>(null)
  const isConnected = ref(false)

  function setCandles(data: OHLCV[]) { candles.value = data }
  function appendCandle(candle: OHLCV, isClosed: boolean) {
    if (!candles.value.length) return
    const last = candles.value[candles.value.length - 1]
    if (last.time === candle.time) {
      candles.value[candles.value.length - 1] = candle
    } else if (isClosed) {
      candles.value.push(candle)
    }
  }
  function setPrice(price: number) { livePrice.value = price }
  function setIndicators(data: IndicatorUpdate) { indicators.value = data }

  return { currentSymbol, currentInterval, candles, livePrice, indicators, isConnected, setCandles, appendCandle, setPrice, setIndicators }
})
