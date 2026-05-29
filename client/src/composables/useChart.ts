import { ref, onUnmounted, type Ref } from 'vue'
import {
  createChart,
  CandlestickSeries,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  ColorType,
  CrosshairMode,
} from 'lightweight-charts'
import type { OHLCV } from '../types'

export function useChart(container: Ref<HTMLElement | null>) {
  const chart = ref<IChartApi | null>(null)
  const candleSeries = ref<ISeriesApi<'Candlestick'> | null>(null)
  const priceLines = ref<Map<string, any>>(new Map())

  function init() {
    if (!container.value || chart.value) return
    chart.value = createChart(container.value, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f172a' },
        textColor: '#94a3b8',
      },
      grid: {
        vertLines: { color: '#1e2130' },
        horzLines: { color: '#1e2130' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#2e3450' },
      timeScale: { borderColor: '#2e3450', timeVisible: true },
      width: container.value.clientWidth,
      height: container.value.clientHeight || 400,
    })

    candleSeries.value = chart.value.addSeries(CandlestickSeries, {
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderUpColor: '#22c55e',
      borderDownColor: '#ef4444',
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
    })

    const ro = new ResizeObserver(() => {
      if (chart.value && container.value) {
        chart.value.applyOptions({ width: container.value.clientWidth, height: container.value.clientHeight })
      }
    })
    ro.observe(container.value)
  }

  function setCandles(candles: OHLCV[]) {
    if (!candleSeries.value) return
    const data: CandlestickData[] = candles.map(c => ({ time: c.time as any, open: c.open, high: c.high, low: c.low, close: c.close }))
    candleSeries.value.setData(data)
    chart.value?.timeScale().fitContent()
  }

  function updateCandle(candle: OHLCV) {
    if (!candleSeries.value) return
    candleSeries.value.update({ time: candle.time as any, open: candle.open, high: candle.high, low: candle.low, close: candle.close })
  }

  function addPriceLine(id: string, price: number, color: string, title: string, lineStyle = 2) {
    if (!candleSeries.value) return
    const line = candleSeries.value.createPriceLine({ price, color, lineWidth: 1, lineStyle, axisLabelVisible: true, title })
    priceLines.value.set(id, line)
  }

  function removePriceLine(id: string) {
    const line = priceLines.value.get(id)
    if (line && candleSeries.value) {
      candleSeries.value.removePriceLine(line)
      priceLines.value.delete(id)
    }
  }

  function destroy() {
    chart.value?.remove()
    chart.value = null
    candleSeries.value = null
  }

  onUnmounted(destroy)

  return { chart, candleSeries, init, setCandles, updateCandle, addPriceLine, removePriceLine, destroy }
}
