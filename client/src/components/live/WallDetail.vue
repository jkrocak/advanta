<!--
  v9 main-screen detail (Dec 9, Jeremy t2916u): a potential buy, an in-trade or a desk monitor's stock, laid over the main
  wall screen in the wall's own style (container-sized type, green panels). News is not in here: a small news button opens
  the separate news view (LiveView). Display only.
-->
<template>
  <div class="wd" :class="d.kind" data-testid="wall-detail" data-cf="detail" data-cf-kind="detail" @click.stop>
    <header class="wd-head" data-cv>
      <span class="wd-badge" :class="d.kind">
        <svg v-if="d.kind === 'buy'" class="wd-tgt" viewBox="-1.55 -1.55 3.1 3.1" fill="none" stroke="#8FD3FF" stroke-width=".16" aria-hidden="true"><circle r="1" /><circle r=".52" /><path d="M1.05 0H1.38M-1.05 0H-1.38M0 1.05V1.38M0-1.05V-1.38" /></svg>
        {{ d.badge }}
      </span>
      <b class="wd-sym">{{ d.symbol }}</b>
      <span v-if="d.name" class="wd-name">{{ d.name }}</span>
      <i v-if="d.sector" class="wd-chip">{{ d.sector }}</i>
      <span class="wd-px tabular-nums">{{ d.price != null ? d.price.toFixed(2) : '—' }}</span>
      <span v-if="d.dayPct != null" class="wd-day tabular-nums" :class="tone(d.dayPct)">{{ pct(d.dayPct, 2, true) }} <small>today</small></span>
      <span class="wd-acts">
        <button type="button" class="wd-btn" :class="{ on: newsOpen }" data-testid="wall-news-btn" :title="`News for ${d.symbol}${d.newsCount ? ` (${d.newsCount})` : ''}`" :aria-label="`News for ${d.symbol}`" @click="$emit('news')">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M6 8h5M6 11h8M6 13.5h6M13 8h1.5" /></svg>
          <i v-if="d.newsCount" class="wd-dot">{{ d.newsCount }}</i>
        </button>
        <button type="button" class="wd-btn" data-testid="wall-full-btn" :title="`Full view of ${d.symbol}: in plain words, how close each strategy is, the volume shelf and the checklists`" :aria-label="`Full view of ${d.symbol}`" @click="$emit('full')">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.5 3.5h5v5M16.5 3.5l-6 6M8.5 5H5a1.5 1.5 0 0 0-1.5 1.5v8.5A1.5 1.5 0 0 0 5 16.5h8.5A1.5 1.5 0 0 0 15 15v-3.5" /></svg>
        </button>
        <button type="button" class="wd-btn" data-testid="wall-detail-close" title="Back to the main screen" aria-label="Back to the main screen" @click="$emit('close')">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" /></svg>
        </button>
      </span>
    </header>
    <div class="wd-body">
      <div class="wd-chart" :class="{ cv: hasCandles }" data-cv>
        <template v-if="hasCandles">
          <div class="wd-tfrow">
            <div class="wd-tfs" role="tablist" aria-label="Chart timeframe" :class="{ auto }">
              <button v-for="t in TF_ALL" :key="t" type="button" role="tab" :aria-selected="tf === t" :class="{ on: tf === t }" :disabled="!okTf(t)" :data-testid="'wd-tf-' + t" @click="pickTf(t)">{{ TF_LABEL[t] }}</button>
            </div>
            <button type="button" class="wd-liq" :class="{ on: liquidityOn }" :aria-pressed="liquidityOn" data-testid="wd-liquidity" title="Estimated liquidity: where resting orders likely sit, worked out from price and volume (not live Level 2 order-book depth). Turns it on or off on every chart." @click="toggleLiquidity">Liquidity</button>
            <button type="button" class="wd-liq wd-q" :class="{ on: chartHelp }" :aria-expanded="chartHelp" aria-label="About this chart" title="About this chart" data-testid="wd-chart-help" @click="chartHelp = !chartHelp">?</button>
            <span v-if="zoomed" class="wd-zoom tabular-nums" data-testid="wd-zoom-info">{{ zoomed }}</span>
            <button v-if="zoomed" type="button" class="wd-reset" data-testid="wd-zoom-reset" title="Back to the normal view (or double-click the chart)" @click="resetZoom">Reset</button>
          </div>
          <div v-if="chartHelp" class="wd-help" role="note" data-testid="wd-chart-help-panel">
            <p v-for="(l, i) in helpLines" :key="i">{{ l }}</p>
          </div>
          <div ref="cvBox" class="wd-cv" data-testid="wd-candles" data-own-pinch :class="{ pan: !!zoomed }" @pointermove="onMove($event); stopAuto()" @pointerdown="onDown($event); stopAuto()" @pointerup="onUp" @pointercancel="onUp" @pointerleave="onLeave" @wheel="onWheel" @dblclick="onDblClick">
            <canvas ref="cv" class="wd-canvas" /><canvas ref="gh" class="wd-canvas wd-ghost" aria-hidden="true" /><canvas ref="ov" class="wd-canvas wd-ov" aria-hidden="true" />
            <div v-if="tip" class="wd-tip" :class="tip.side" :style="{ left: tip.x + 'px', top: tip.y + 'px' }" data-testid="wd-tip">
              <div class="wd-tip-h">{{ tip.head }}</div>
              <div v-for="r in tip.rows" :key="r[0] + r[1]" class="wd-tip-r"><span>{{ r[0] }}</span><b class="tabular-nums" :class="r[2]">{{ r[1] }}</b></div>
            </div>
          </div>
        </template>
        <template v-else>
          <svg viewBox="0 0 600 260" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" :stop-color="lineCol" stop-opacity=".32" /><stop offset="1" :stop-color="lineCol" stop-opacity="0" /></linearGradient></defs>
            <line v-for="g in [0.25, 0.5, 0.75]" :key="g" x1="0" x2="600" :y1="260 * g" :y2="260 * g" class="wd-grid" />
            <path v-if="area" :d="area" :fill="`url(#${gid})`" />
            <path v-if="line" :d="line" class="wd-line" :style="{ stroke: lineCol }" />
            <line v-if="entryLineY != null" x1="0" x2="600" :y1="entryLineY" :y2="entryLineY" class="wd-entry" vector-effect="non-scaling-stroke" />
          </svg>
          <i v-if="entryDot" class="wd-entry-dot" :style="{ left: entryDot.x + '%', top: entryDot.y + '%' }" aria-hidden="true" />
          <span v-for="l in lvl" :key="l.label" class="wd-lvl" :class="l.cls" :style="{ top: l.top + '%' }"><b>{{ l.label }}</b> {{ l.v.toFixed(2) }}</span>
          <span v-if="!line" class="wd-none">{{ d.chart?.loading ? 'Loading chart…' : 'Chart unavailable' }}</span>
        </template>
      </div>
      <div class="wd-info">
      <div class="wd-stats">
        <div v-for="s in d.stats" :key="s.k" class="wd-stat" :class="s.tone" data-cv>
          <span class="wd-k">{{ s.k }}</span>
          <b class="wd-v tabular-nums">{{ s.v }}</b>
          <small v-if="s.sub" class="wd-sub">{{ s.sub }}</small>
        </div>
      </div>
      <div class="wd-side" data-cv>
        <template v-if="d.kind === 'buy'">
          <div class="wd-k">{{ d.setup?.title ?? 'Setup' }}</div>
          <div v-if="d.setup?.trigger" class="wd-trig">{{ d.setup.trigger }}</div>
          <ul v-if="d.setup" class="wd-check">
            <li v-for="(c, i) in d.setup.conds" :key="i" :class="c.ok ? 'ok' : 'no'">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path v-if="c.ok" d="M3.5 8.5l3 3 6-7" /><circle v-else cx="8" cy="8" r="4" /></svg><span>{{ c.text }}</span>
            </li>
          </ul>
          <div v-if="d.setup?.more" class="wd-more">{{ d.setup.more }}</div>
        </template>
        <template v-else-if="d.kind === 'watch'">
          <div class="wd-k">Strategies</div>
          <div class="wd-note" data-testid="wd-note">{{ d.note }}</div>
        </template>
        <template v-else-if="d.track">
          <div class="wd-k">Stop → target</div>
          <div class="wd-track" :class="{ none: d.track.pos == null }">
            <i class="wd-track-fill" :style="{ width: (d.track.pos ?? 0) * 100 + '%' }" />
            <i v-if="d.track.pos != null" class="wd-track-now" :style="{ left: d.track.pos * 100 + '%' }" />
          </div>
          <div class="wd-track-lbl tabular-nums"><span class="stop">Stop {{ d.track.stop }}</span><span class="now">Now {{ d.track.now }}</span><span class="tgt">Target {{ d.track.target }}</span></div>
        </template>
      </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { drawCandles, priceAt, yOfPrice, VP_ROWS, type CandleBar, type CandleGeo, type LevelKind } from '../../lib/floor/candleChart'
import { liquidityOn, toggleLiquidity } from '../../lib/liquidityPref'
import { zonesAt, LIQ_TAG, heatAt, heatWord, LIQ_HELP } from '../../lib/liquidity'
import { fullWin, isZoomed, panBy, wheelFactor, winRange, zoomAt, type ZoomWin } from '../../lib/floor/chartZoom'
import { pct } from '../../format'
import { etParts } from '../../lib/live/clock'
import { WALL_TF_MS } from '../../lib/floor/wall'

export interface WallDetailData {
  /** LQ-12: 'watch' = a watched stock with no trade and no potential buy (chart and price only) */
  kind: 'buy' | 'trade' | 'watch'
  badge: string
  symbol: string
  name: string
  sector: string
  price: number | null
  dayPct: number | null
  series: number[]
  /** t2920u: trading day ('YYYY-MM-DD') of each series point, when known */
  seriesD?: (string | null)[]
  /** t2920u: in-trade entry (price + time ms) to mark on the chart */
  entry?: { price: number; at: number | null } | null
  levels: { label: string; v: number; cls: 'entry' | 'stop' | 'target' | 'flag' }[]
  stats: { k: string; v: string; sub?: string; tone?: 'up' | 'down' | '' }[]
  setup?: { title: string; trigger: string; conds: { text: string; ok: boolean }[]; more: string }
  track?: { stop: string; now: string; target: string; pos: number | null }
  /** LQ-12: a line for the side panel of a watched-only stock */
  note?: string
  newsCount: number
  /** Dec 12: the wall's own candle chart for this stock (Day, Week, Month), so the detail shows the same picture larger */
  chart?: { D: CandleBar[]; W: CandleBar[]; M: CandleBar[]; levels: { v: number; k: LevelKind }[]; entryAt: string | null; loading?: boolean } | null
}
const props = defineProps<{ d: WallDetailData; newsOpen?: boolean }>()
defineEmits<{ (e: 'news'): void; (e: 'close'): void; (e: 'full'): void }>()
const gid = `wdg-${Math.random().toString(36).slice(2, 8)}`
const tone = (v: number) => (Math.round(v * 10000) === 0 ? '' : v > 0 ? 'up' : 'down')

/** Chart range includes the level lines so every level is on the chart. */
const range = computed(() => {
  const all = [...props.d.series, ...props.d.levels.map((l) => l.v)].filter((v) => Number.isFinite(v))
  if (!all.length) return null
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || Math.abs(hi) * 0.02 || 1) * 0.08
  return { lo: lo - pad, hi: hi + pad }
})
const y = (v: number) => { const r = range.value!; return 256 - ((v - r.lo) / (r.hi - r.lo)) * 252 }
const pts = computed(() => { const s = props.d.series; if (s.length < 2 || !range.value) return []; return s.map((v, i) => [(i / (s.length - 1)) * 600, y(v)]) })
const line = computed(() => (pts.value.length ? pts.value.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') : ''))
const area = computed(() => (pts.value.length ? `${line.value} L600 260 L0 260 Z` : ''))
/** t2920u: entry mark. Dashed horizontal line at the entry price only if it is inside the chart's y-range; dot at the
 *  entry day only if that day is inside the chart window. In-trade overlays only; no vertical line. */
const entryLineY = computed(() => {
  const e = props.d.entry, r = range.value
  if (props.d.kind !== 'trade' || !e || !r || pts.value.length < 2 || !Number.isFinite(e.price)) return null
  return e.price >= r.lo && e.price <= r.hi ? y(e.price) : null
})
const entryDot = computed(() => {
  const e = props.d.entry, ds = props.d.seriesD
  if (entryLineY.value == null || !e || e.at == null || !Number.isFinite(e.at) || !ds) return null
  const known = ds.map((d, i) => ({ d, i })).filter((x) => !!x.d)
  if (!known.length) return null
  const ed = etParts(e.at).date
  if (ed < known[0].d!) return null
  const hit = known.find((x) => x.d! >= ed) ?? known[known.length - 1]
  const p = pts.value[hit.i]
  return p ? { x: (p[0] / 600) * 100, y: (p[1] / 260) * 100 } : null
})
const lineCol = computed(() => { const s = props.d.series; return s.length > 1 && s[s.length - 1] < s[0] ? '#ff8a8a' : '#5cff98' })
/** Level labels: placed at their line, nudged apart when two are close. */
const lvl = computed(() => {
  if (!range.value) return []
  const ls = props.d.levels.filter((l) => Number.isFinite(l.v)).map((l) => ({ ...l, top: (y(l.v) / 260) * 100 })).sort((a, b) => a.top - b.top)
  for (let i = 1; i < ls.length; i++) if (ls[i].top - ls[i - 1].top < 9) ls[i].top = ls[i - 1].top + 9
  return ls.map((l) => ({ ...l, top: Math.min(94, Math.max(3, l.top)) }))
})
/* ---- Dec 12: the wall's candle chart, larger, with Day / Week / Month and a crosshair (display only) ---- */
type Tf = 'D' | 'W' | 'M'
const TF_ALL: Tf[] = ['D', 'W', 'M']
const TF_LABEL: Record<Tf, string> = { D: 'Day', W: 'Week', M: 'Month' }
const TF_BARS: Record<Tf, number> = { D: 64, W: 100, M: 40 } // the same bars as the wall
const tf = ref<Tf>('D')
const okTf = (t: Tf) => (props.d.chart?.[t]?.length ?? 0) > 1
const hasCandles = computed(() => TF_ALL.some(okTf))
/** LQ-17: the chart's help (the bar details and what the liquidity heatmap is), kept off the chart itself */
const chartHelp = ref(false)
const TF_WORD: Record<Tf, [string, string]> = { D: ['Daily', 'days'], W: ['Weekly', 'weeks'], M: ['Monthly', 'months'] }
const helpLines = computed(() => {
  const k = props.d.chart?.[tf.value] ?? [], n = Math.min(k.length, TF_BARS[tf.value]), last = k.at(-1)?.d?.slice(0, 10)
  const out = [`${TF_WORD[tf.value][0]} bars: the last ${n} ${TF_WORD[tf.value][1]}${last ? `, last close ${last}` : ''}.`]
  if (props.d.chart?.levels?.length) out.push('Dashed lines: the trade\'s entry, stop and target.')
  out.push('Volume by price: the column on the right, up volume green, down volume red, the busiest price brighter.')
  if (liquidityOn.value) out.push(...LIQ_HELP)
  return out
})
watch(() => props.d.symbol, () => { tip.value = null; if (auto.value) { tf.value = 'D'; startAuto() } }) // a view chosen by hand stays while you go through other stocks
/** Dec 12: on opening, the chart plays Day, Week, Month in turn like the big screen; any touch, hover or tab tap on it stops that */
const auto = ref(true)
let autoT: ReturnType<typeof setInterval> | undefined
function startAuto() { clearInterval(autoT); auto.value = true; autoT = setInterval(() => { const i = TF_ALL.indexOf(tf.value); const nx = [1, 2, 3].map((k) => TF_ALL[(i + k) % 3]).find(okTf); if (nx && nx !== tf.value) tf.value = nx }, WALL_TF_MS) }
function stopAuto() { if (!auto.value) return; auto.value = false; clearInterval(autoT) }
/** Tap a view to stay on it (for every stock you open next); tap the view you are on again to go back to playing them in turn */
function pickTf(t: Tf) { if (!auto.value && tf.value === t) { startAuto(); return } tf.value = t; stopAuto() }
onMounted(startAuto)
onBeforeUnmount(() => clearInterval(autoT))
watch(hasCandles, (v) => { if (v && !okTf(tf.value)) tf.value = TF_ALL.find(okTf) ?? 'D' })
const cv = ref<HTMLCanvasElement>(), gh = ref<HTMLCanvasElement>(), ov = ref<HTMLCanvasElement>(), cvBox = ref<HTMLElement>()
let geo: CandleGeo | null = null, drawnTf: Tf | null = null, drawnSym = ''
const dprOf = () => Math.min(2, window.devicePixelRatio || 1)
/* ---- LQ-10: zoom. The normal view's bars are the widest it goes; `win` is the run of them on screen ---- */
const TF_UNIT: Record<Tf, string> = { D: 'days', W: 'weeks', M: 'months' }
let win: ZoomWin = fullWin(0), winTotal = -1, base: CandleBar[] = [], viewFrom = 0
/** '' at the normal view; when zoomed, how much is on screen ("24 of 64 days") */
const zoomed = ref('')
function zoomLabel() { const [a, b] = winRange(win, winTotal); zoomed.value = isZoomed(win, winTotal) ? `${b - a} of ${winTotal} ${TF_UNIT[tf.value]}` : '' }
function resetZoom() { win = fullWin(Math.max(0, winTotal)); zoomed.value = ''; schedule() }
let raf = 0
function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw() }) }
onBeforeUnmount(() => cancelAnimationFrame(raf))
function draw() {
  const c = cv.value, box = cvBox.value, ch = props.d.chart
  if (!c || !box || !ch) return
  const dpr = dprOf(), r = box.getBoundingClientRect()
  const g = gh.value, xf = !!g && drawnTf !== null && drawnTf !== tf.value && drawnSym === props.d.symbol && c.width > 10
  if (g && xf) { g.width = c.width; g.height = c.height; g.getContext('2d')!.drawImage(c, 0, 0) }
  const cw = Math.max(10, Math.round(r.width * dpr)), chh = Math.max(10, Math.round(r.height * dpr))
  if (c.width !== cw || c.height !== chh) { c.width = cw; c.height = chh }
  if (g && xf) { g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-in-out', fill: 'forwards' }); c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-in-out' }) }
  drawnTf = tf.value; drawnSym = props.d.symbol
  base = (ch[tf.value] ?? []).slice(-TF_BARS[tf.value])
  if (base.length !== winTotal) { winTotal = base.length; win = fullWin(winTotal) } // new bars: the normal view
  const [from, to] = winRange(win, winTotal)
  viewFrom = from
  // only the bars on screen go to the chart, so its price scale and volume-by-price strip fit them
  geo = drawCandles(c, { candles: base.slice(from, to), bars: to - from, levels: ch.levels, entryAt: ch.entryAt, liq: liquidityOn.value }, { dpr, glow: false })
  zoomLabel()
  if (ov.value && (ov.value.width !== c.width || ov.value.height !== c.height)) { ov.value.width = c.width; ov.value.height = c.height }
  if (last) hover(last.x, last.y)
}
watch([() => tf.value, () => props.d.symbol], () => { winTotal = -1; win = fullWin(0); zoomed.value = '' }, { flush: 'sync' }) // another view or stock: the normal view
watch(() => [tf.value, props.d.symbol, props.d.chart?.[tf.value]?.length, props.d.chart?.levels?.length, hasCandles.value], () => nextTick(draw))
let ro: ResizeObserver | null = null
watch(liquidityOn, () => nextTick(draw))
watch(cvBox, (b) => { ro?.disconnect(); if (b) { ro = new ResizeObserver(() => draw()); ro.observe(b) } })
onMounted(() => nextTick(draw))
onBeforeUnmount(() => ro?.disconnect())

/* crosshair: a bar shows its date, open, high, low, close, change and volume; the volume column shows its price band */
const tip = ref<{ x: number; y: number; side: string; head: string; rows: [string, string, string][] } | null>(null)
let last: { x: number; y: number } | null = null
const vol = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : `${Math.round(v)}`)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function dateLbl(d: string | undefined): string {
  if (!d) return ''
  const [y, m, dd] = d.slice(0, 10).split('-').map(Number)
  if (tf.value === 'M') return `${MON[m - 1]} ${y}`
  const s = `${MON[m - 1]} ${dd}, ${y}`
  return tf.value === 'W' ? `Week of ${s}` : `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]} ${s}`
}
const sgn = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(2)}%`
/** Dec 12: on a touch screen the crosshair stays after the finger lifts; a double tap on the chart hides it (a single touch shows it again) */
let lastDown = { t: 0, x: 0, y: 0 }, xhHidden = false
function hideXh() { last = null; tip.value = null; const o = ov.value; o?.getContext('2d')!.clearRect(0, 0, o.width, o.height) }
/** a point in the chart's own px, whatever the floor's zoom */
function local(e: { clientX: number; clientY: number }) { const el = cvBox.value!, b = el.getBoundingClientRect(), k = el.clientWidth / (b.width || 1); return { x: (e.clientX - b.left) * k, y: (e.clientY - b.top) * k } }
/** LQ-10: where a chart px falls across the price area (0 = left edge, 1 = right edge), and bars per chart px */
const across = (x: number) => (geo ? (x * geo.dpr) / geo.cw : 0.5)
const barsPerPx = () => (geo ? (win.n * geo.dpr) / geo.cw : 0)
/* LQ-10 gestures: two fingers pinch (and move together to pan); one finger or the mouse drags sideways to pan when zoomed */
const ptrs = new Map<number, { x: number; y: number }>()
let drag: { id: number; x0: number; s0: number; moved: boolean } | null = null
let pinch: { d0: number; w0: ZoomWin; at: number; mx0: number } | null = null, afterPinch = false
const two = () => { const [a, b] = [...ptrs.values()]; return { mx: (a.x + b.x) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) } }
let lastPtr = ''
function onDown(e: PointerEvent) {
  lastPtr = e.pointerType
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const p = local(e)
  ptrs.set(e.pointerId, p)
  try { cvBox.value?.setPointerCapture(e.pointerId) } catch { /* not every browser captures every pointer */ }
  if (ptrs.size === 2) { // a second finger: pinch from here
    const t = two(); drag = null; hideXh()
    pinch = { d0: t.d, w0: { ...win }, at: across(t.mx), mx0: t.mx }
    return
  }
  if (ptrs.size > 2 || pinch) return
  drag = { id: e.pointerId, x0: p.x, s0: win.s, moved: false }
  if (e.pointerType === 'mouse') return // a mouse's crosshair follows hover; a double-click resets the zoom
  const t = performance.now(), dbl = t - lastDown.t < 350 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 40
  lastDown = dbl ? { t: 0, x: 0, y: 0 } : { t, x: e.clientX, y: e.clientY }
  if (dbl) { xhHidden = true; hideXh(); return }
  xhHidden = false; onMove(e)
}
function onMove(e: PointerEvent) {
  const p = local(e)
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p)
  if (pinch && ptrs.size >= 2) { // zoom around where the fingers started; moving them together slides the view
    const t = two(), w = zoomAt(pinch.w0, winTotal, pinch.d0 / t.d, pinch.at)
    win = panBy(w, winTotal, -(t.mx - pinch.mx0) * ((w.n * (geo?.dpr ?? 1)) / (geo?.cw || 1)))
    schedule(); return
  }
  if (afterPinch) return // the finger left over from a pinch does nothing until it lifts
  if (drag && drag.id === e.pointerId) {
    const dx = p.x - drag.x0
    if (!drag.moved && isZoomed(win, winTotal) && Math.abs(dx) > 6) { drag.moved = true; hideXh() }
    if (drag.moved) { win = panBy({ s: drag.s0, n: win.n }, winTotal, -dx * barsPerPx()); schedule(); return }
  }
  if (xhHidden && e.pointerType !== 'mouse') return
  xhHidden = false; last = p; hover(last.x, last.y)
}
function onUp(e: PointerEvent) {
  if (!ptrs.delete(e.pointerId)) return
  if (pinch && ptrs.size < 2) { pinch = null; afterPinch = ptrs.size > 0 }
  if (!ptrs.size) afterPinch = false
  if (drag?.id === e.pointerId) drag = null
}
function onLeave(e: PointerEvent) { if (e.pointerType !== 'mouse' || drag?.moved) return; hideXh() }
/** LQ-10: the mouse wheel (or a trackpad pinch) zooms around the cursor; a sideways trackpad swipe pans */
function onWheel(e: WheelEvent) {
  if (!geo || winTotal < 2) return
  e.preventDefault(); stopAuto()
  const p = local(e)
  if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) win = panBy(win, winTotal, e.deltaX * (e.deltaMode === 1 ? 16 : 1) * barsPerPx())
  else win = zoomAt(win, winTotal, wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey), across(p.x))
  last = p; xhHidden = false; schedule()
}
function onDblClick() { if (zoomed.value && lastPtr === 'mouse') resetZoom() } // on a touch screen a double tap hides the crosshair instead
function hover(cx: number, cy: number) {
  const g = geo, o = ov.value, box = cvBox.value
  if (!o || !box) return
  const x = o.getContext('2d')!, dpr = dprOf(), px = cx * dpr, py = cy * dpr
  x.clearRect(0, 0, o.width, o.height)
  if (!g || py > g.ph) { tip.value = null; return }
  const bw = box.clientWidth, side = cx > bw * 0.55 ? 'l' : 'r', ty = Math.min(cy, box.clientHeight * 0.55)
  const price = priceAt(g, py)
  const lvRows = (props.d.chart?.levels ?? []).map((l): [string, string, string] => { const dlt = l.v / price - 1; return [l.k === 'flag' ? 'To flagged' : `To ${l.k}`, `${l.v.toFixed(2)} · ${sgn(dlt)}`, l.k === 'stop' ? 'down' : l.k === 'target' ? 'up' : ''] })
  // LQ-17: the estimated liquidity zones at the cursor's price (a small band around it, so a thin line can be found)
  if (g.heat && px < g.cw) { const r = Math.floor(((price - g.lo) / (g.hi - g.lo)) * g.heat.rows), i = Math.floor(px / g.bw); lvRows.push(['Est. liquidity', heatWord(heatAt(g.heat, r, i)), '']) }
  if (g.liq) { const tol = (g.hi - g.lo) * 0.012; for (const z of zonesAt(g.liq, price - tol, price + tol)) lvRows.push([`Liquidity: ${LIQ_TAG[z.kind].toLowerCase()}`, z.lo === z.hi ? z.lo.toFixed(2) : `${z.lo.toFixed(2)} – ${z.hi.toFixed(2)}`, '']) }
  if (g.vx && px >= g.vx - 2) {
    // the volume column: one price band
    const rh = g.ph / VP_ROWS, i = Math.max(0, Math.min(VP_ROWS - 1, Math.floor((g.ph - py) / rh))), row = g.rows[i]
    if (!row) { tip.value = null; return }
    const tot = g.rows.reduce((a, r) => a + r.up + r.down, 0) || 1, v = row.up + row.down
    x.fillStyle = 'rgba(237,245,239,0.14)'; x.fillRect(0, g.ph - (i + 1) * rh, g.w, rh)
    tip.value = { x: cx, y: ty, side: 'l', head: `${row.lo.toFixed(2)} – ${row.hi.toFixed(2)}${i === g.poc ? ' · busiest price' : ''}`, rows: [['Share of volume', `${((v / tot) * 100).toFixed(1)}%`, ''], ['Up / down', v ? `${Math.round((row.up / v) * 100)}% / ${Math.round((row.down / v) * 100)}%` : '—', ''], ['Volume', vol(v), ''], ...lvRows] }
    return
  }
  const i = Math.max(0, Math.min(g.k.length - 1, Math.floor(px / g.bw))), b = g.k[i], prev = base[viewFrom + i - 1] /* LQ-10: the bar before, even when it is off screen */, bx = Math.round(i * g.bw + g.bw / 2) + 0.5
  x.strokeStyle = 'rgba(237,245,239,0.45)'; x.lineWidth = 1; x.setLineDash([3 * dpr, 3 * dpr])
  x.beginPath(); x.moveTo(bx, 0); x.lineTo(bx, g.h); x.stroke()
  const hy = Math.round(py) + 0.5; x.beginPath(); x.moveTo(0, hy); x.lineTo(g.cw, hy); x.stroke(); x.setLineDash([])
  // price at the cursor, on the right edge of the price area
  const fs = Math.max(10 * dpr, Math.round(g.h * 0.04)), t = price.toFixed(2)
  x.font = `600 ${fs}px Inter, sans-serif`; const tw = x.measureText(t).width
  x.fillStyle = 'rgba(237,245,239,0.92)'; x.fillRect(g.cw - tw - 10 * dpr, hy - fs * 0.7, tw + 10 * dpr, fs * 1.4)
  x.fillStyle = '#04120A'; x.textBaseline = 'middle'; x.fillText(t, g.cw - tw - 5 * dpr, hy)
  x.fillStyle = b.c >= b.o ? '#5cff98' : '#ff8a8a'; x.beginPath(); x.arc(bx, yOfPrice(g, b.c), 3 * dpr, 0, Math.PI * 2); x.fill()
  const chg = prev ? b.c / prev.c - 1 : b.c / b.o - 1
  tip.value = {
    x: cx, y: ty, side, head: dateLbl(b.d),
    rows: [['Open', b.o.toFixed(2), ''], ['High', b.h.toFixed(2), ''], ['Low', b.l.toFixed(2), ''], ['Close', b.c.toFixed(2), ''], ['Change', sgn(chg), chg >= 0 ? 'up' : 'down'], ['Volume', b.v ? vol(b.v) : '—', ''], ...lvRows],
  }
}
</script>

<style scoped>
.wd { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; padding: .5em .7em .55em; box-sizing: border-box; color: #EDF5EF; background: linear-gradient(180deg, rgba(5,18,11,.985), rgba(3,10,6,.985)); box-shadow: inset 0 0 2.4em rgba(62,214,122,.14); animation: wdin .45s ease-out both; container-type: size; }
@keyframes wdin { from { opacity: 0; } }
.wd-head { flex: none; display: flex; align-items: center; gap: .55em; min-width: 0; height: 2.1em; }
.wd-badge { display: inline-flex; align-items: center; gap: .35em; flex: none; font-size: .72em; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; padding: .22em .6em; border-radius: 999px; color: #8FD3FF; border: 1px solid rgba(143,211,255,.45); background: rgba(143,211,255,.08); }
.wd-badge.watch { color: #8FA396; border-color: rgba(143,163,150,.45); background: rgba(143,163,150,.08); }
.wd-note { font-size: .78em; color: #C9D6CD; line-height: 1.35; }
.wd-badge.trade { color: #9dffc4; border-color: rgba(92,255,152,.5); background: rgba(62,214,122,.1); }
.wd-tgt { width: 1.25em; height: 1.25em; filter: drop-shadow(0 0 .3em rgba(143,211,255,.6)); }
.wd-sym { font-size: 1.75em; font-weight: 800; letter-spacing: -.01em; line-height: 1; }
.wd-name { font-size: .95em; color: #A9C7B4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.wd-chip { font-style: normal; flex: none; font-size: .72em; font-weight: 600; padding: .12em .55em; border-radius: .4em; background: rgba(255,255,255,.06); color: #B7CCBE; }
.wd-px { font-size: 1.35em; font-weight: 700; margin-left: .3em; }
.wd-day { font-size: .95em; font-weight: 600; } .wd-day small { font-size: .7em; font-weight: 500; color: #8FA396; }
.wd-acts { margin-left: auto; display: flex; gap: .4em; flex: none; }
.wd-btn { position: relative; width: 1.9em; height: 1.9em; display: grid; place-items: center; border-radius: .5em; border: 1px solid rgba(62,214,122,.35); background: rgba(5,15,9,.8); color: #CFE3D5; cursor: pointer; padding: 0; }
.wd-btn svg { width: 1.15em; height: 1.15em; }
.wd-btn:hover, .wd-btn.on { border-color: rgba(141,255,184,.8); color: #EDFFF3; }
.wd-dot { position: absolute; top: -.45em; right: -.45em; min-width: 1.3em; height: 1.3em; padding: 0 .25em; border-radius: 999px; background: #1FA64E; color: #04120A; font-size: .62em; font-style: normal; font-weight: 800; line-height: 1.3em; text-align: center; }
.wd-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1.1fr); gap: .6em; margin-top: .45em; }
.wd-info { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: .5em; }
.wd-info .wd-stats { flex: none; grid-auto-rows: auto; gap: .3em; } .wd-info .wd-stat { display: block; padding: .2em .5em; white-space: nowrap; } .wd-info .wd-k { display: block; } .wd-info .wd-v { display: inline; font-size: 1.02em; } .wd-info .wd-side { gap: .15em; padding: .3em .6em; } .wd-info .wd-sub { display: inline; margin-left: .45em; } .wd-info .wd-track { flex: none; margin: .5em .3em .3em; } .wd-info .wd-side { flex: 1; min-height: 3.2em; } /* the numbers keep their full height; the setup or stop-to-target panel takes what is left */
.wd-chart.cv { display: flex; flex-direction: column; padding: .35em .4em .3em; }
.wd-liq { font: inherit; font-size: .72em; font-weight: 600; padding: .15em .7em; border-radius: .4em; color: #8FA396; background: rgba(5,15,9,.8); border: 1px solid rgba(143,163,150,.35); cursor: pointer; } .wd-liq:hover { color: #EDF5EF; } .wd-liq.on { color: #EDF5EF; border-color: rgba(201,214,205,.6); background: rgba(201,214,205,.1); } .wd-liq:focus-visible { outline: 2px solid #EDF5EF; outline-offset: 2px; } /* LQ-17 */
.wd-q { padding: .15em .55em; } /* LQ-17: the chart's help */
.wd-help { position: absolute; left: .4em; right: .4em; top: 2.3em; z-index: 3; font-size: .72em; line-height: 1.4; color: #C9D6CD; background: rgba(5,15,9,.94); border-radius: .5em; padding: .5em .7em; box-shadow: 0 6px 18px rgba(0,0,0,.45); } .wd-help p + p { margin-top: .25em; }
.wd-tfrow { flex: none; display: flex; align-items: center; gap: .5em; z-index: 2; }
.wd-tfs { flex: none; display: flex; gap: .3em; }
.wd-zoom { margin-left: auto; font-size: .66em; color: #8FA396; white-space: nowrap; }
.wd-reset { font: inherit; font-size: .72em; font-weight: 700; padding: .15em .7em; border-radius: .4em; color: #CFE3D5; background: rgba(5,15,9,.8); border: 1px solid rgba(62,214,122,.35); cursor: pointer; } .wd-reset:hover { border-color: rgba(141,255,184,.8); color: #EDFFF3; } /* LQ-10: shown only when zoomed */
.wd-tfs button { font: inherit; font-size: .72em; font-weight: 700; padding: .15em .7em; border-radius: .4em; color: #8FA396; background: transparent; border: 1px solid rgba(143,163,150,.3); cursor: pointer; transition: background .25s, color .25s; }
.wd-tfs button.on { color: #04120A; background: #8dffb8; border-color: #8dffb8; box-shadow: 0 0 .5em rgba(92,255,152,.45); }
.wd-tfs button { position: relative; } .wd-tfs.auto button.on::after { content: ''; position: absolute; left: .3em; right: .3em; bottom: -.35em; height: 2px; border-radius: 2px; background: #8dffb8; transform-origin: left; animation: wdtf 4s linear both; } @keyframes wdtf { from { transform: scaleX(0); } } /* playing: a line under the active tab fills over its 4 s */
.wd-tfs button:disabled { opacity: .35; cursor: default; }
.wd-cv { position: relative; flex: 1; min-height: 0; margin-top: .35em; touch-action: none; cursor: crosshair; } .wd-cv.pan:active { cursor: grabbing; }
.wd-canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.wd-ghost, .wd-ov { pointer-events: none; } .wd-ghost { opacity: 0; }
.wd-tip { position: absolute; z-index: 3; pointer-events: none; min-width: 9.5em; padding: .35em .55em; border-radius: .45em; background: rgba(3,12,7,.94); border: 1px solid rgba(62,214,122,.35); box-shadow: 0 .3em 1em rgba(0,0,0,.45); font-size: .66em; transform: translate(1.1em, 0); }
.wd-tip.l { transform: translate(calc(-100% - 1.1em), 0); }
.wd-tip-h { font-weight: 700; color: #EDF5EF; margin-bottom: .2em; white-space: nowrap; }
.wd-tip-r { display: flex; justify-content: space-between; gap: 1em; color: #A9C7B4; white-space: nowrap; } .wd-tip-r b { color: #EDF5EF; font-weight: 600; } .wd-tip-r b.up { color: #5cff98; } .wd-tip-r b.down { color: #ff8a8a; }
.wd-chart { position: relative; min-width: 0; min-height: 0; border-radius: .5em; border: 1px solid rgba(62,214,122,.2); background: rgba(2,8,5,.5); overflow: hidden; }
.wd-chart svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.wd-grid { stroke: rgba(143,163,150,.12); stroke-width: 1; vector-effect: non-scaling-stroke; }
.wd-line { fill: none; stroke-width: 2.2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.wd-lvl { position: absolute; right: .4em; transform: translateY(-50%); font-size: .68em; font-weight: 600; padding: .05em .45em; border-radius: .35em; background: rgba(3,12,7,.85); white-space: nowrap; font-variant-numeric: tabular-nums; }
.wd-lvl b { font-weight: 600; opacity: .8; margin-right: .2em; }
.wd-lvl.entry { color: #EDF5EF; border: 1px solid rgba(237,245,239,.35); } .wd-lvl.stop { color: #ff9a9a; border: 1px solid rgba(255,127,127,.45); } .wd-lvl.target, .wd-lvl.flag { color: #8dffb8; border: 1px dashed rgba(141,255,184,.55); }
.wd-none { position: absolute; inset: 0; display: grid; place-items: center; color: #8FA396; font-size: .9em; }
.wd-stats { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(0, 1fr); gap: .4em; min-height: 0; }
.wd-stat { display: flex; flex-direction: column; justify-content: center; min-width: 0; padding: .25em .55em; border-radius: .45em; border: 1px solid rgba(62,214,122,.18); background: rgba(8,26,15,.55); overflow: hidden; }
.wd-k { font-size: .62em; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: #8FA396; white-space: nowrap; }
.wd-v { font-size: 1.12em; font-weight: 700; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wd-sub { font-size: .64em; color: #A9C7B4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wd-stat.up .wd-v { color: #5cff98; } .wd-stat.down .wd-v { color: #ff7f7f; }
.wd-side { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: .3em; padding: .4em .6em; border-radius: .45em; border: 1px solid rgba(62,214,122,.18); background: rgba(8,26,15,.55); overflow: hidden; }
.wd-trig { font-size: .82em; line-height: 1.25; color: #EDF5EF; }
.wd-check { list-style: none; margin: .1em 0 0; padding: 0; display: grid; gap: .18em; font-size: .76em; overflow: hidden; }
.wd-check li { display: flex; align-items: flex-start; gap: .4em; min-width: 0; }
.wd-check li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wd-check svg { flex: none; width: 1em; height: 1em; margin-top: .12em; fill: none; stroke-width: 2; }
.wd-check li.ok { color: #B9F5D0; } .wd-check li.ok svg { stroke: #3ED67A; }
.wd-check li.no { color: #C9B7B9; } .wd-check li.no svg { stroke: #C98A92; }
.wd-more { font-size: .7em; color: #8FA396; }
.wd-track { position: relative; height: .55em; margin: .9em .3em .4em; border-radius: 999px; background: linear-gradient(90deg, rgba(255,127,127,.45), rgba(255,255,255,.12) 45%, rgba(92,255,152,.5)); }
.wd-track-now { position: absolute; top: 50%; width: .9em; height: .9em; border-radius: 50%; background: #EDFFF3; box-shadow: 0 0 .6em rgba(157,255,196,.9); transform: translate(-50%, -50%); }
.wd-track-lbl { display: flex; justify-content: space-between; gap: .4em; font-size: .7em; color: #A9C7B4; }
.wd-track-lbl .stop { color: #ff9a9a; } .wd-track-lbl .tgt { color: #8dffb8; } .wd-track-lbl .now { color: #EDF5EF; }
.up { color: #5cff98; } .down { color: #ff7f7f; }
@media (prefers-reduced-motion: reduce) { .wd { animation: none; } }
.wd-entry { stroke: rgba(237,245,239,.34); stroke-width: 1.4; stroke-dasharray: 5 5; }
.wd-entry-dot { position: absolute; width: .42em; height: .42em; min-width: 6px; min-height: 6px; border-radius: 50%; background: #F4FBF6; box-shadow: 0 0 0 1.5px rgba(2,10,6,.85); transform: translate(-50%, -50%); pointer-events: none; }
/* v11c: on the curved wall the detail's own panel is a curved frame; its header, chart, stat tiles and side block lie on the glass */
.cv-on .wd { background: none; box-shadow: none; animation-name: wdfade; }
@keyframes wdfade { from { opacity: 0; } to { opacity: 1; } }
</style>
