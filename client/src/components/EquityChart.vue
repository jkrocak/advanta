<template>
  <div>
    <div class="mb-2 flex flex-wrap items-center gap-2 text-xs">
      <span class="muted">Range</span>
      <button v-for="r in ranges" :key="r[0]" class="rounded-full px-2.5 py-0.5 ring-1 ring-lq-line" :class="range === r[0] ? 'bg-white/10 text-lq-text' : 'text-lq-muted hover:text-lq-text'" @click="setRange(r[0])">{{ r[0] }}</button>
      <span v-if="pts.length > 1" class="ml-auto" :class="change >= 0 ? 'up' : 'down'">{{ pct(change, 2, true) }} over range</span>
    </div>
    <p v-if="pts.length < 2" class="muted text-sm" data-testid="curve-empty">{{ pts.length === 0 ? 'No equity history yet.' : 'The curve starts drawing after the second daily close (one point so far).' }}</p>
    <div v-show="pts.length >= 2" ref="el" class="h-[220px] w-full"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createChart, AreaSeries, type IChartApi } from 'lightweight-charts'
import { mergeQuery } from '../lib/table'
import { pct } from '../format'

const props = defineProps<{ curve: { d: string; equity: number }[] }>()
const ranges: [string, number][] = [['1M', 31], ['3M', 92], ['6M', 183], ['All', 0]]
const route = useRoute()
const router = useRouter()
const range = computed(() => (ranges.some((r) => r[0] === route.query.range) ? String(route.query.range) : 'All'))
const setRange = (r: string) => router.replace({ query: mergeQuery(route.query, { range: r === 'All' ? undefined : r }) })
const pts = computed(() => {
  const days = ranges.find((r) => r[0] === range.value)![1]
  const all = props.curve || []
  if (!days || !all.length) return all
  const cut = new Date(all[all.length - 1].d + 'T00:00:00Z')
  cut.setUTCDate(cut.getUTCDate() - days)
  return all.filter((p) => p.d >= cut.toISOString().slice(0, 10))
})
const change = computed(() => (pts.value.length > 1 ? pts.value[pts.value.length - 1].equity / pts.value[0].equity - 1 : 0))
const el = ref<HTMLDivElement>()
let chart: IChartApi | null = null
function render() {
  if (!el.value) return
  chart?.remove()
  chart = null
  if (pts.value.length < 2) return
  chart = createChart(el.value, {
    autoSize: true,
    layout: { background: { color: 'transparent' }, textColor: '#8FA396', fontFamily: 'Inter, system-ui, sans-serif' },
    grid: { vertLines: { color: 'rgba(237,245,239,0.04)' }, horzLines: { color: 'rgba(237,245,239,0.04)' } },
    rightPriceScale: { borderColor: '#1C3324' },
    timeScale: { borderColor: '#1C3324' },
  })
  const up = change.value >= 0
  const s = chart.addSeries(AreaSeries, { lineColor: up ? '#1FA64E' : '#e26d6d', topColor: up ? 'rgba(31,166,78,0.3)' : 'rgba(226,109,109,0.3)', bottomColor: 'rgba(0,0,0,0)', lineWidth: 2 })
  s.setData(pts.value.map((p) => ({ time: p.d, value: p.equity })))
  chart.timeScale().fitContent()
}
onMounted(render)
watch(pts, () => setTimeout(render, 0))
onBeforeUnmount(() => chart?.remove())
</script>
