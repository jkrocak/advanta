<template>
  <div ref="el" class="h-[200px] w-full"></div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createChart, LineSeries, HistogramSeries, createSeriesMarkers, LineStyle, type IChartApi } from 'lightweight-charts'

// WaveTrend (wt1 green line, wt2 dotted) + money-flow wave (green/red area) + green/red dots
const props = defineProps<{ data: { d: string; wt1: number | null; wt2: number | null; mf: number | null; dot: string | null }[] }>()
const el = ref<HTMLDivElement>()
let chart: IChartApi | null = null

function render() {
  if (!el.value) return
  chart?.remove()
  chart = createChart(el.value, {
    autoSize: true,
    layout: { background: { color: 'transparent' }, textColor: '#8FA396', fontFamily: 'Inter, system-ui, sans-serif' },
    grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(237,245,239,0.04)' } },
    rightPriceScale: { borderColor: '#1C3324' },
    timeScale: { borderColor: '#1C3324' },
    crosshair: { mode: 0 },
  })
  const mf = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false })
  mf.setData(props.data.filter((x) => x.mf != null).map((x) => ({ time: x.d, value: x.mf as number, color: (x.mf as number) >= 0 ? 'rgba(31,166,78,0.35)' : 'rgba(226,109,109,0.35)' })))
  const wt1 = chart.addSeries(LineSeries, { color: '#3ED67A', lineWidth: 2, priceLineVisible: false, lastValueVisible: false })
  wt1.setData(props.data.filter((x) => x.wt1 != null).map((x) => ({ time: x.d, value: x.wt1 as number })))
  const wt2 = chart.addSeries(LineSeries, { color: '#c9d6cd', lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false, lastValueVisible: false })
  wt2.setData(props.data.filter((x) => x.wt2 != null).map((x) => ({ time: x.d, value: x.wt2 as number })))
  for (const [p, c] of [[53, '#e26d6d'], [-53, '#1FA64E'], [0, '#1C3324']] as const) wt1.createPriceLine({ price: p, color: c, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' })
  createSeriesMarkers(
    wt2,
    props.data.filter((x) => x.dot && x.wt2 != null).map((x) => ({ time: x.d, position: 'inBar' as const, shape: 'circle' as const, color: x.dot === 'g' ? '#3ED67A' : '#e26d6d', size: 0.6 })),
  )
  chart.timeScale().fitContent()
}

onMounted(render)
watch(() => props.data, render)
onBeforeUnmount(() => chart?.remove())
</script>
