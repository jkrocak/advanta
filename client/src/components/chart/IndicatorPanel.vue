<template>
  <div class="flex gap-2 h-32 shrink-0">
    <!-- WaveTrend -->
    <div class="flex-1 bg-slate-950 rounded-lg overflow-hidden">
      <div class="text-xs text-slate-500 px-2 pt-1">WaveTrend</div>
      <div ref="wtEl" class="h-24" />
    </div>
    <!-- RSI -->
    <div class="flex-1 bg-slate-950 rounded-lg overflow-hidden">
      <div class="text-xs text-slate-500 px-2 pt-1">RSI (14)</div>
      <div ref="rsiEl" class="h-24" />
    </div>
    <!-- MFI -->
    <div class="flex-1 bg-slate-950 rounded-lg overflow-hidden">
      <div class="text-xs text-slate-500 px-2 pt-1">Money Flow</div>
      <div ref="mfiEl" class="h-24" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { createChart, LineSeries, ColorType } from 'lightweight-charts'
import { useMarketDataStore } from '../../stores/marketData'

const props = defineProps<{ symbol: string; interval: string }>()
const marketStore = useMarketDataStore()
const wtEl = ref<HTMLElement | null>(null)
const rsiEl = ref<HTMLElement | null>(null)
const mfiEl = ref<HTMLElement | null>(null)

const CHART_OPTS = {
  layout: { background: { type: ColorType.Solid, color: '#0f172a' }, textColor: '#475569' },
  grid: { vertLines: { color: 'transparent' }, horzLines: { color: '#1e2130' } },
  rightPriceScale: { borderColor: '#2e3450', scaleMargins: { top: 0.1, bottom: 0.1 } },
  timeScale: { visible: false },
  crosshair: { horzLine: { visible: false } },
  handleScroll: false,
  handleScale: false,
}

let wtChart: any = null, rsiChart: any = null, mfiChart: any = null
let wt1Series: any = null, wt2Series: any = null, rsiSeries: any = null, mfiSeries: any = null

function initCharts() {
  if (!wtEl.value || !rsiEl.value || !mfiEl.value) return

  wtChart = createChart(wtEl.value, { ...CHART_OPTS, width: wtEl.value.clientWidth, height: 96 })
  wt1Series = wtChart.addSeries(LineSeries, { color: '#6366f1', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
  wt2Series = wtChart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })

  rsiChart = createChart(rsiEl.value, { ...CHART_OPTS, width: rsiEl.value.clientWidth, height: 96 })
  rsiSeries = rsiChart.addSeries(LineSeries, { color: '#22c55e', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
  rsiSeries.createPriceLine({ price: 70, color: '#ef4444', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' })
  rsiSeries.createPriceLine({ price: 30, color: '#22c55e', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' })

  mfiChart = createChart(mfiEl.value, { ...CHART_OPTS, width: mfiEl.value.clientWidth, height: 96 })
  mfiSeries = mfiChart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
}

function updateFromCandles(candles: any[]) {
  if (!candles?.length || !wt1Series) return

  const ind = marketStore.indicators
  if (!ind) return

  const times = candles.map(c => c.time as any)
  const toSeries = (vals: number[]) => times.map((t, i) => ({ time: t, value: vals[i] ?? 0 })).filter(d => d.value !== 0)

  if (ind.waveTrend?.wt1?.length) {
    wt1Series.setData(toSeries(ind.waveTrend.wt1))
    wt2Series.setData(toSeries(ind.waveTrend.wt2))
  }
  if (ind.rsi?.rsi?.length) rsiSeries.setData(toSeries(ind.rsi.rsi))
  if (ind.moneyFlow?.mfi?.length) mfiSeries.setData(toSeries(ind.moneyFlow.mfi))
}

// Update when indicators stream in
watch(() => marketStore.indicators, () => {
  updateFromCandles(marketStore.candles)
})

// Update when candle history loads
watch(() => marketStore.candles, (candles) => {
  updateFromCandles(candles)
}, { deep: false })

onMounted(() => {
  initCharts()
  updateFromCandles(marketStore.candles)
})

onUnmounted(() => {
  wtChart?.remove(); rsiChart?.remove(); mfiChart?.remove()
})
</script>
