<template>
  <div class="flex flex-col h-full bg-slate-950 rounded-xl overflow-hidden">
    <ChartToolbar
      :symbol="symbol"
      :interval="interval"
      :price="marketStore.livePrice"
      @change-interval="onIntervalChange"
      @change-symbol="onSymbolChange"
    />
    <div ref="chartEl" class="flex-1 min-h-0" />
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useChart } from '../../composables/useChart'
import { useOverlays } from '../../composables/useOverlays'
import { useMarketDataStore } from '../../stores/marketData'
import { useOverlaysStore } from '../../stores/overlays'
import { useMarketSocket } from '../../composables/useWebSocket'
import { marketApi, overlayApi } from '../../api'
import ChartToolbar from './ChartToolbar.vue'

const props = defineProps<{ symbol?: string; interval?: string; thesisId?: string }>()
const emit = defineEmits(['symbol-change', 'interval-change'])

const symbol = ref(props.symbol || 'BTCUSDT')
const interval = ref(props.interval || '1h')
const chartEl = ref<HTMLElement | null>(null)
const marketStore = useMarketDataStore()
const overlaysStore = useOverlaysStore()
const { overlays } = storeToRefs(overlaysStore)

const { init, setCandles, updateCandle, chart, candleSeries } = useChart(chartEl)

// Overlays are re-rendered whenever the store changes or timeframe changes
watch(
  [overlays, interval],
  () => {
    if (!chart.value || !candleSeries.value) return
    const { renderAll } = useOverlays(chart.value, candleSeries.value)
    const visible = overlays.value.filter(o => o.timeframe === interval.value || !o.timeframe)
    renderAll(visible)
  },
)

async function loadCandles() {
  const { data } = await marketApi.candles(symbol.value, interval.value, 500)
  setCandles(data)
  marketStore.setCandles(data)
}

async function loadOverlays() {
  if (props.thesisId) {
    await overlaysStore.fetchByThesis(props.thesisId)
  }
}

function subscribeWs() {
  const socket = useMarketSocket()
  socket.emit('unsubscribe', { symbol: symbol.value, interval: interval.value })
  socket.emit('subscribe', { symbol: symbol.value, interval: interval.value })

  socket.on('candle:update', (data: any) => {
    if (data.symbol === symbol.value && data.interval === interval.value) {
      updateCandle(data.candle)
      marketStore.appendCandle(data.candle, data.isClosed)
    }
  })

  socket.on('price:update', (data: any) => {
    if (data.symbol === symbol.value) marketStore.setPrice(data.price)
  })

  socket.on('indicators:update', (data: any) => {
    if (data.symbol === symbol.value) marketStore.setIndicators(data)
  })

  marketStore.isConnected = true
}

async function onIntervalChange(newInterval: string) {
  const socket = useMarketSocket()
  socket.emit('unsubscribe', { symbol: symbol.value, interval: interval.value })
  interval.value = newInterval
  emit('interval-change', newInterval)
  await loadCandles()
  socket.emit('subscribe', { symbol: symbol.value, interval: interval.value })
}

async function onSymbolChange(newSymbol: string) {
  const socket = useMarketSocket()
  socket.emit('unsubscribe', { symbol: symbol.value, interval: interval.value })
  symbol.value = newSymbol
  emit('symbol-change', newSymbol)
  await loadCandles()
  socket.emit('subscribe', { symbol: symbol.value, interval: interval.value })
}

onMounted(async () => {
  init()
  await loadCandles()
  await loadOverlays()
  subscribeWs()
})

onUnmounted(() => {
  const socket = useMarketSocket()
  socket.emit('unsubscribe', { symbol: symbol.value, interval: interval.value })
  marketStore.isConnected = false
  // Clean up overlay drawings
  if (chart.value && candleSeries.value) {
    const { clearAll } = useOverlays(chart.value, candleSeries.value)
    clearAll()
  }
})
</script>
