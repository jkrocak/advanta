<template>
  <div ref="el" class="h-[380px] w-full"></div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createChart, CandlestickSeries, LineSeries, HistogramSeries, LineStyle, type IChartApi } from 'lightweight-charts'

const props = defineProps<{ bars: any[]; lines?: { price: number; title: string; color: string }[]; segments?: { points: { time: string; value: number }[]; color: string; title: string }[] }>()
const el = ref<HTMLDivElement>()
let chart: IChartApi | null = null

function render() {
  if (!el.value) return
  chart?.remove()
  chart = createChart(el.value, {
    autoSize: true,
    layout: { background: { color: 'transparent' }, textColor: '#8FA396', fontFamily: 'Inter, system-ui, sans-serif' },
    grid: { vertLines: { color: 'rgba(237,245,239,0.04)' }, horzLines: { color: 'rgba(237,245,239,0.04)' } },
    rightPriceScale: { borderColor: '#1C3324' },
    timeScale: { borderColor: '#1C3324' },
    crosshair: { mode: 0 },
  })
  const candles = chart.addSeries(CandlestickSeries, {
    upColor: '#1FA64E', downColor: '#e26d6d', borderVisible: false, wickUpColor: '#1FA64E', wickDownColor: '#e26d6d',
  })
  candles.setData(props.bars.map((b) => ({ time: b.d, open: b.o, high: b.h, low: b.l, close: b.c })))
  const vol = chart.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, color: 'rgba(143,163,150,0.25)' })
  chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
  vol.setData(props.bars.map((b) => ({ time: b.d, value: b.v, color: b.c >= b.o ? 'rgba(31,166,78,0.35)' : 'rgba(226,109,109,0.3)' })))
  const sma = (key: string, color: string) => {
    const s = chart!.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    s.setData(props.bars.filter((b) => b[key] != null && isFinite(b[key])).map((b) => ({ time: b.d, value: b[key] })))
  }
  sma('sma50', '#3ED67A')
  sma('sma200', '#c9a227')
  for (const l of props.lines || []) {
    if (l.price && isFinite(l.price)) candles.createPriceLine({ price: l.price, color: l.color, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.title })
  }
  const first = props.bars[0]?.d
  for (const sg of props.segments || []) {
    const pts = sg.points.filter((p) => isFinite(p.value) && (!first || p.time >= first)).sort((a, b) => (a.time < b.time ? -1 : 1))
    if (pts.length < 2 || pts[0].time === pts[1].time) continue
    const ls = chart.addSeries(LineSeries, { color: sg.color, lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false, lastValueVisible: false, title: sg.title })
    ls.setData(pts)
  }
  chart.timeScale().fitContent()
}

onMounted(render)
watch(() => props.bars, render)
onBeforeUnmount(() => chart?.remove())
</script>
