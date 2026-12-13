<template>
  <article class="ex" :data-testid="'example-' + ex.symbol">
    <header class="ex-h">
      <RouterLink :to="'/stocks/' + ex.symbol" class="ex-sym">{{ ex.symbol }}</RouterLink>
      <span class="ex-chip" :class="'ex-' + ex.status">{{ STATUS[ex.status] ?? ex.status }}</span>
      <span v-if="ex.side === 'short'" class="ex-chip ex-short">short</span>
      <span class="ex-when">{{ when }}</span>
    </header>
    <div ref="box" class="ex-chart">
      <canvas ref="cv" :aria-label="`${ex.symbol} daily chart with entry, stop and target`" role="img" />
      <p v-if="state !== 'ok'" class="ex-msg">{{ state === 'loading' ? 'Loading chart…' : 'Chart unavailable' }}</p>
    </div>
    <dl class="ex-kv">
      <div v-if="ex.entry != null"><dt>{{ ex.status === 'shadow' ? 'Would buy' : ex.side === 'short' ? 'Sold short' : 'Bought' }}</dt><dd>{{ f2(ex.entry) }}</dd></div>
      <div v-if="ex.stop != null"><dt>Stop</dt><dd class="text-rose-300">{{ f2(ex.stop) }}</dd></div>
      <div v-if="ex.target != null"><dt>Target</dt><dd class="up">{{ f2(ex.target) }}</dd></div>
      <div v-if="ex.exit != null"><dt>{{ ex.side === 'short' ? 'Covered' : 'Sold' }}</dt><dd>{{ f2(ex.exit) }}</dd></div>
      <div v-if="ex.r != null"><dt>Result</dt><dd :class="ex.r > 0 ? 'up' : ex.r < 0 ? 'down' : ''">{{ (ex.r > 0 ? '+' : '') + ex.r.toFixed(2) }}R</dd></div>
    </dl>
    <p v-if="ex.note" class="ex-note">{{ ex.note }}</p>
  </article>
</template>

<script setup lang="ts">
/** One real example of a strategy (display only): the stock's daily candles with the trade's entry, stop and target, drawn by the floor's candle chart. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { lquidApi } from '../../api'
import { drawCandles, type LevelKind } from '../../lib/floor/candleChart'
import type { Example } from '../../lib/strategyExamples'

const props = defineProps<{ ex: Example }>()
const STATUS: Record<string, string> = { open: 'open now', closed: 'closed', pending: 'waiting to fill', shadow: 'practice (shadow)', cancelled: 'not filled' }
const box = ref<HTMLDivElement | null>(null)
const cv = ref<HTMLCanvasElement | null>(null)
const state = ref<'loading' | 'ok' | 'err'>('loading')
let bars: any[] = []
let ro: ResizeObserver | null = null
const cache: Map<string, Promise<any[]>> = ((globalThis as any).__lqExampleBars ??= new Map())

const f2 = (x: number | null | undefined) => (x == null || !isFinite(x) ? '—' : x.toFixed(2))
const fmt = (d?: string | null) => (d ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(d.slice(0, 10) + 'T12:00:00')) : '')
const when = computed(() => [fmt(props.ex.entryDate), props.ex.exitDate ? fmt(props.ex.exitDate) : ''].filter(Boolean).join(' → '))

function draw() {
  const c = cv.value, b = box.value
  if (!c || !b || !bars.length) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  c.width = Math.round(b.clientWidth * dpr); c.height = Math.round(150 * dpr)
  c.style.width = b.clientWidth + 'px'; c.style.height = '150px'
  const levels: { v: number; k: LevelKind }[] = []
  if (props.ex.entry != null) levels.push({ v: props.ex.entry, k: 'entry' })
  if (props.ex.stop != null) levels.push({ v: props.ex.stop, k: 'stop' })
  if (props.ex.target != null) levels.push({ v: props.ex.target, k: 'target' })
  drawCandles(c, { candles: bars, bars: 60, levels, entryAt: props.ex.entryDate ?? null }, { dpr, glow: false })
}

async function load() {
  state.value = 'loading'
  try {
    if (!cache.has(props.ex.symbol)) cache.set(props.ex.symbol, lquidApi.stock(props.ex.symbol, 120).then((r) => r.data?.chart ?? []))
    const all = await cache.get(props.ex.symbol)!
    const end = props.ex.exitDate ?? null
    // show the bars up to a few sessions after the exit (or to today for an open trade)
    const k = end ? all.findIndex((x: any) => x.d > end) : -1
    bars = (k > 0 ? all.slice(0, Math.min(all.length, k + 5)) : all).map((x: any) => ({ d: x.d, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v }))
    state.value = bars.length > 1 ? 'ok' : 'err'
    requestAnimationFrame(draw)
  } catch {
    cache.delete(props.ex.symbol)
    state.value = 'err'
  }
}

onMounted(() => {
  load()
  if (box.value && 'ResizeObserver' in window) { ro = new ResizeObserver(() => draw()); ro.observe(box.value) }
})
onBeforeUnmount(() => ro?.disconnect())
watch(() => props.ex, load)
</script>

<style scoped>
.ex { background: rgba(7, 17, 10, 0.6); border: 1px solid #1C3324; border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.ex-h { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.ex-sym { font-weight: 700; color: #EDF5EF; }
.ex-sym:hover, .ex-sym:focus-visible { color: #3ED67A; outline: none; }
.ex-chip { font-size: 10.5px; padding: 0 7px; border-radius: 99px; border: 1px solid #1C3324; color: #8FA396; }
.ex-open { color: #3ED67A; border-color: rgba(62, 214, 122, .4); }
.ex-shadow { color: #FCD34D; border-color: rgba(252, 211, 77, .45); }
.ex-short { color: #FDA4AF; border-color: rgba(253, 164, 175, .4); }
.ex-when { margin-left: auto; font-size: 11px; color: #8FA396; }
.ex-chart { position: relative; height: 150px; }
.ex-chart canvas { display: block; }
.ex-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 12px; color: #8FA396; margin: 0; }
.ex-kv { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: 12px; }
.ex-kv div { display: flex; gap: 5px; }
.ex-kv dt { color: #8FA396; }
.ex-kv dd { margin: 0; font-variant-numeric: tabular-nums; color: #EDF5EF; }
.ex-note { margin: 0; font-size: 11.5px; color: #8FA396; }
</style>
