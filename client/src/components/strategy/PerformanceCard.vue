<template>
  <div class="space-y-4" data-testid="perf">
    <!-- is it working? the headline numbers -->
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" data-testid="perf-stats">
      <div class="dx-tile pf-tile"><span class="dx-tk">lquid</span><span class="dx-tv" :class="tone(st.ret)">{{ pct(st.ret, 2, true) }}</span><span class="dx-ts">since {{ day(pf.startedOn) }}</span></div>
      <div class="dx-tile pf-tile"><span class="dx-tk">S&amp;P 500</span><span class="dx-tv" :class="tone(st.spy)">{{ pct(st.spy, 2, true) }}</span><span class="dx-ts" :class="tone(gap(st.spy))">{{ gapText(st.spy) }}</span></div>
      <div class="dx-tile pf-tile"><span class="dx-tk">Nasdaq-100</span><span class="dx-tv" :class="tone(st.qqq)">{{ pct(st.qqq, 2, true) }}</span><span class="dx-ts" :class="tone(gap(st.qqq))">{{ gapText(st.qqq) }}</span></div>
      <div class="dx-tile pf-tile"><span class="dx-tk">Drawdown</span><span class="dx-tv" :class="st.dd != null && st.dd < -0.0005 ? 'down' : ''">{{ st.dd == null ? '—' : pct(st.dd, 1) }}</span><span class="dx-ts">worst {{ st.maxDd == null ? '—' : pct(st.maxDd, 1) }}</span></div>
      <div class="dx-tile pf-tile"><span class="dx-tk">Closed trades</span><span class="dx-tv">{{ st.closed }}</span><span class="dx-ts">{{ st.winRate == null ? 'none yet' : `${pct(st.winRate, 0)} winners` }}</span></div>
      <div class="dx-tile pf-tile"><span class="dx-tk">Average trade</span><span class="dx-tv" :class="tone(st.avgR)">{{ st.avgR == null ? '—' : rText(st.avgR, 2) }}</span><span class="dx-ts">{{ st.avgR == null ? 'in R' : `${rText(st.rSum, 1)} in all` }}</span></div>
    </div>

    <!-- equity against the indexes, drawdown under it -->
    <div class="card space-y-2" data-testid="perf-chart">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h3 class="card-title !mb-0 mr-auto">The portfolio against the market</h3>
        <span class="pf-key"><i class="pf-sw" style="background:#3ED67A" />lquid</span>
        <span class="pf-key"><i class="pf-sw" style="background:#C9D6CD" />S&amp;P 500</span>
        <span class="pf-key"><i class="pf-sw dash" />Nasdaq-100</span>
      </div>
      <div ref="box" class="relative" @pointerleave="hi = null">
        <svg v-if="pts.length >= 2" :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" class="block" role="img" :aria-label="chartLabel" @pointermove="onMove" @pointerdown="onMove">
          <!-- y grid -->
          <g v-for="t in ticks" :key="t">
            <line :x1="L" :x2="W - R" :y1="y(t)" :y2="y(t)" :stroke="t === 0 ? '#2C4A36' : '#15281C'" :stroke-dasharray="t === 0 ? '' : '2 4'" />
            <text :x="L - 6" :y="y(t) + 4" class="pf-ax" text-anchor="end">{{ pct(t, step < 0.01 ? 1 : 0, true) }}</text>
          </g>
          <!-- drawdown pane -->
          <text :x="L - 6" :y="DD0 + 10" class="pf-ax" text-anchor="end">DD</text>
          <line :x1="L" :x2="W - R" :y1="DD0" :y2="DD0" stroke="#2C4A36" />
          <path :d="ddPath" fill="rgba(251,113,133,.32)" stroke="#FB7185" stroke-width="1" />
          <text v-if="st.maxDd != null" :x="W - R" :y="DD0 + DDH + 2" class="pf-ax" text-anchor="end">worst {{ pct(st.maxDd, 1) }}</text>
          <!-- lines -->
          <path :d="line('qqq')" fill="none" stroke="#C9D6CD" stroke-width="1.5" stroke-dasharray="5 4" opacity=".75" />
          <path :d="line('spy')" fill="none" stroke="#C9D6CD" stroke-width="1.6" opacity=".9" />
          <path :d="line('port')" fill="none" stroke="#3ED67A" stroke-width="2.6" stroke-linejoin="round" />
          <circle :cx="x(pts.length - 1)" :cy="y(pts[pts.length - 1].port)" r="4" fill="#3ED67A" stroke="#07110A" stroke-width="2" />
          <!-- dates -->
          <text v-for="k in dateTicks" :key="k" :x="x(k)" :y="H - 4" class="pf-ax" :text-anchor="k === 0 ? 'start' : k === pts.length - 1 ? 'end' : 'middle'">{{ day(pts[k].d) }}</text>
          <!-- hover -->
          <g v-if="hi != null">
            <line :x1="x(hi)" :x2="x(hi)" :y1="T" :y2="DD0 + DDH" stroke="#8FA396" stroke-dasharray="3 3" />
            <circle :cx="x(hi)" :cy="y(pts[hi].port)" r="4" fill="#3ED67A" />
          </g>
        </svg>
        <p v-else class="py-6 text-sm muted">The chart starts after two nightly closes.</p>
        <div v-if="hi != null" class="pf-tip" :style="tipStyle" data-testid="perf-tip">
          <div class="font-semibold">{{ day(pts[hi].d) }}{{ hi === pts.length - 1 && pts[hi].spy == null ? ' · today so far' : '' }}</div>
          <div><span class="pf-sw" style="background:#3ED67A" /> lquid <b :class="tone(pts[hi].port)">{{ pct(pts[hi].port, 2, true) }}</b> · {{ usd(pts[hi].equity, 0) }}</div>
          <div v-if="pts[hi].spy != null"><span class="pf-sw" style="background:#C9D6CD" /> S&amp;P 500 <b :class="tone(pts[hi].spy)">{{ pct(pts[hi].spy, 2, true) }}</b></div>
          <div v-if="pts[hi].qqq != null"><span class="pf-sw dash" /> Nasdaq-100 <b :class="tone(pts[hi].qqq)">{{ pct(pts[hi].qqq, 2, true) }}</b></div>
          <div class="muted">drawdown {{ pct(pts[hi].dd, 1) }}</div>
        </div>
      </div>
      <p class="text-xs muted">Paper results from the nightly close (today's point is the live mark). The indexes are price only, the same days.</p>
    </div>

    <!-- where the result comes from -->
    <div class="card space-y-2" data-testid="perf-contrib">
      <h3 class="card-title !mb-0">Where the result comes from</h3>
      <p class="text-xs muted">Each desk's dollars (closed plus open), its record in R, and whether that record says anything yet: a strategy needs {{ MIN_TRADES }} closed trades before its numbers mean more than luck.</p>
      <div v-if="!contrib.rows.length" class="py-3 text-sm muted">No trades yet.</div>
      <button v-for="r in contrib.rows" :key="r.id" type="button" class="pf-row" :data-testid="'perf-row-' + r.id" @click="emit('pick', r.id)">
        <span class="dx-code" :style="{ borderColor: sleeveColor(r.id) }">{{ strategyCode(r.id) }}</span>
        <span class="min-w-0 truncate text-sm">{{ r.short }}</span>
        <span class="pf-bar" aria-hidden="true">
          <i class="pf-mid" />
          <i class="pf-fill" :class="r.usd >= 0 ? 'up' : 'down'" :style="barStyle(r.usd)" />
        </span>
        <span class="pf-usd tabular-nums" :class="tone(r.usd)">{{ signedUsd(r.usd) }}</span>
        <span class="pf-r tabular-nums muted">{{ r.rCount ? `${rText(r.rTotal, 1)} · avg ${rText(r.avgR ?? 0, 2)}` : r.open ? 'open only' : '—' }}</span>
        <span class="dx-pill pf-v" :class="{ good: r.verdict.tone === 'up', bad: r.verdict.tone === 'down' }">{{ r.verdict.text }}</span>
      </button>
      <div v-if="contrib.other" class="pf-row static" data-testid="perf-other">
        <span class="dx-code" style="border-color:#8FA396">···</span>
        <span class="min-w-0 truncate text-sm muted" title="Desks no longer on the floor, and rounding">Retired desks</span>
        <span class="pf-bar" aria-hidden="true"><i class="pf-mid" /><i class="pf-fill" :class="contrib.other >= 0 ? 'up' : 'down'" :style="barStyle(contrib.other)" /></span>
        <span class="pf-usd tabular-nums" :class="tone(contrib.other)">{{ signedUsd(contrib.other) }}</span>
        <span class="pf-r" /><span class="pf-v" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Strategies → Whole portfolio → Performance (display only): is lquid finding an edge? */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { contributions, MIN_TRADES, perfSeries, perfStats } from '../../lib/perf'
import { sleeveColor, day } from '../../lib/sleeves'
import { strategyCode } from '../../lib/floor/strategyCode'
import { pct, usd } from '../../format'

const props = defineProps<{ pf: any }>()
const emit = defineEmits<{ (e: 'pick', id: string): void }>()

const pts = computed(() => perfSeries(props.pf))
const contrib = computed(() => contributions(props.pf))
const st = computed(() => perfStats(props.pf, pts.value, contrib.value.rows))

const tone = (v: number | null | undefined) => (v == null || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'up' : 'down')
const signedUsd = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${usd(Math.abs(v), 0)}`
const rText = (v: number, d: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}R`
const gap = (idx: number | null) => (idx == null || st.value.ret == null ? null : st.value.ret - idx)
const gapText = (idx: number | null) => { const g = gap(idx); return g == null ? 'no data' : `lquid ${g >= 0 ? 'ahead' : 'behind'} by ${(Math.abs(g) * 100).toFixed(1)} pts` }

// ---- chart geometry (sized to its box) ----
const box = ref<HTMLElement | null>(null)
const W = ref(800)
const H = 280, T = 10, L = 46, R = 12, DDH = 44
const MAINB = H - 22 - DDH - 18 // bottom of the main pane
const DD0 = MAINB + 14 // top of the drawdown pane
let ro: ResizeObserver | null = null
onMounted(() => { if (box.value) { W.value = Math.max(280, box.value.clientWidth); ro = new ResizeObserver(() => { if (box.value) W.value = Math.max(280, box.value.clientWidth) }); ro.observe(box.value) } })
onBeforeUnmount(() => ro?.disconnect())

const range = computed(() => {
  const v = pts.value.flatMap((p) => [p.port, p.spy, p.qqq]).filter((x): x is number => x != null)
  const lo = Math.min(0, ...v), hi = Math.max(0, ...v), pad = Math.max(0.002, (hi - lo) * 0.08)
  return [lo - pad, hi + pad] as const
})
const step = computed(() => { const span = range.value[1] - range.value[0]; return [0.0025, 0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2].find((s) => span / s <= 5) ?? 0.5 })
const ticks = computed(() => { const out: number[] = []; for (let t = Math.ceil(range.value[0] / step.value) * step.value; t <= range.value[1] + 1e-9; t += step.value) out.push(Math.round(t * 1e6) / 1e6); return out })
const x = (i: number) => L + (pts.value.length > 1 ? (i / (pts.value.length - 1)) * (W.value - L - R) : 0)
const y = (v: number) => T + ((range.value[1] - v) / (range.value[1] - range.value[0])) * (MAINB - T)
const line = (k: 'port' | 'spy' | 'qqq') => {
  let d = '', pen = false
  pts.value.forEach((p, i) => { const v = p[k]; if (v == null) { pen = false; return } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true })
  return d
}
const ddMin = computed(() => Math.min(-0.01, ...pts.value.map((p) => p.dd)))
const ddPath = computed(() => {
  const ps = pts.value
  if (!ps.length) return ''
  const yy = (v: number) => DD0 + (v / ddMin.value) * DDH
  return `M${x(0)},${DD0}` + ps.map((p, i) => `L${x(i).toFixed(1)},${yy(p.dd).toFixed(1)}`).join('') + `L${x(ps.length - 1)},${DD0}Z`
})
const dateTicks = computed(() => { const n = pts.value.length; if (n < 2) return []; const k = W.value < 480 ? 2 : 4; return [...new Set(Array.from({ length: k + 1 }, (_, i) => Math.round((i / k) * (n - 1))))] })
const chartLabel = computed(() => `lquid ${pct(st.value.ret, 2, true)} since the start; S&P 500 ${pct(st.value.spy, 2, true)}; Nasdaq-100 ${pct(st.value.qqq, 2, true)}; worst drawdown ${pct(st.value.maxDd, 1)}`)

// ---- hover / tap: the nearest day ----
const hi = ref<number | null>(null)
function onMove(e: PointerEvent) {
  const svg = e.currentTarget as SVGSVGElement, r = svg.getBoundingClientRect()
  const px = ((e.clientX - r.left) / r.width) * W.value
  const n = pts.value.length
  hi.value = Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W.value - L - R)) * (n - 1))))
}
const tipStyle = computed(() => {
  if (hi.value == null) return {}
  const px = x(hi.value), right = px > W.value * 0.6
  return right ? { right: `${W.value - px + 10}px`, top: '8px' } : { left: `${px + 10}px`, top: '8px' }
})

// ---- contribution bars: one scale for every row ----
const maxAbs = computed(() => Math.max(1, ...contrib.value.rows.map((r) => Math.abs(r.usd)), Math.abs(contrib.value.other)))
const barStyle = (v: number) => { const w = (Math.abs(v) / maxAbs.value) * 50; return v >= 0 ? { left: '50%', width: w + '%' } : { left: 50 - w + '%', width: w + '%' } }
</script>

<style scoped>
.pf-tile { cursor: default; }
.pf-tile:hover { border-color: #1C3324; }
.pf-key { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #C9D6CD; }
.pf-sw { display: inline-block; width: 14px; height: 3px; border-radius: 2px; vertical-align: middle; }
.pf-sw.dash { background: repeating-linear-gradient(90deg, #C9D6CD 0 4px, transparent 4px 7px); opacity: .8; }
.pf-ax { font: 500 10.5px Inter, ui-sans-serif, system-ui, sans-serif; fill: #8FA396; }
.pf-tip { position: absolute; z-index: 2; pointer-events: none; background: #0C1810; border: 1px solid #1C3324; border-radius: 10px; padding: 7px 10px; font-size: 12px; line-height: 1.55; box-shadow: 0 8px 22px rgba(0, 0, 0, .4); white-space: nowrap; }
.pf-row { display: grid; grid-template-columns: 52px 130px minmax(80px, 1fr) 64px 150px 190px; align-items: center; gap: 10px; width: 100%; text-align: left; padding: 6px 8px; border-radius: 10px; border: 1px solid transparent; }
.pf-row:not(.static):hover, .pf-row:focus-visible { border-color: #1C3324; background: rgba(16, 31, 21, .7); outline: none; }
.pf-bar { position: relative; height: 10px; border-radius: 5px; background: #15281C; }
.pf-mid { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 1px; background: #2C4A36; }
.pf-fill { position: absolute; top: 0; bottom: 0; border-radius: 5px; }
.pf-fill.up { background: rgba(62, 214, 122, .7); }
.pf-fill.down { background: rgba(251, 113, 133, .6); }
.pf-usd { text-align: right; font-size: 13px; font-weight: 600; }
.pf-r { font-size: 12px; }
.pf-v { justify-self: start; }
@media (max-width: 760px) {
  .pf-row { grid-template-columns: 52px minmax(0, 1fr) 70px; row-gap: 4px; }
  .pf-bar { grid-column: 1 / -1; order: 5; }
  .pf-r { grid-column: 1 / 3; order: 6; }
  .pf-v { grid-column: 1 / -1; order: 7; }
}
</style>
