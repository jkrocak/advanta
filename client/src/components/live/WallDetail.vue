<!--
  v9 main-screen detail (Dec 9, Jeremy t2916u): a potential buy, an in-trade or a desk monitor's stock, laid over the main
  wall screen in the wall's own style (container-sized type, green panels). News is not in here: a small news button opens
  the separate news view (LiveView). Display only.
-->
<template>
  <div class="wd" :class="d.kind" data-testid="wall-detail" @click.stop>
    <header class="wd-head">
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
        <button type="button" class="wd-btn" data-testid="wall-detail-close" title="Back to the main screen" aria-label="Back to the main screen" @click="$emit('close')">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" /></svg>
        </button>
      </span>
    </header>
    <div class="wd-body">
      <div class="wd-chart">
        <svg viewBox="0 0 600 260" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" :stop-color="lineCol" stop-opacity=".32" /><stop offset="1" :stop-color="lineCol" stop-opacity="0" /></linearGradient></defs>
          <line v-for="g in [0.25, 0.5, 0.75]" :key="g" x1="0" x2="600" :y1="260 * g" :y2="260 * g" class="wd-grid" />
          <path v-if="area" :d="area" :fill="`url(#${gid})`" />
          <path v-if="line" :d="line" class="wd-line" :style="{ stroke: lineCol }" />
          <line v-if="entryLineY != null" x1="0" x2="600" :y1="entryLineY" :y2="entryLineY" class="wd-entry" vector-effect="non-scaling-stroke" />
        </svg>
        <i v-if="entryDot" class="wd-entry-dot" :style="{ left: entryDot.x + '%', top: entryDot.y + '%' }" aria-hidden="true" />
        <span v-for="l in lvl" :key="l.label" class="wd-lvl" :class="l.cls" :style="{ top: l.top + '%' }"><b>{{ l.label }}</b> {{ l.v.toFixed(2) }}</span>
        <span v-if="!line" class="wd-none">Chart unavailable</span>
      </div>
      <div class="wd-stats">
        <div v-for="s in d.stats" :key="s.k" class="wd-stat" :class="s.tone">
          <span class="wd-k">{{ s.k }}</span>
          <b class="wd-v tabular-nums">{{ s.v }}</b>
          <small v-if="s.sub" class="wd-sub">{{ s.sub }}</small>
        </div>
      </div>
      <div class="wd-side">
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
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { pct } from '../../format'
import { etParts } from '../../lib/live/clock'

export interface WallDetailData {
  kind: 'buy' | 'trade'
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
  newsCount: number
}
const props = defineProps<{ d: WallDetailData; newsOpen?: boolean }>()
defineEmits<{ (e: 'news'): void; (e: 'close'): void }>()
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
</script>

<style scoped>
.wd { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; padding: .5em .7em .55em; box-sizing: border-box; color: #EDF5EF; background: linear-gradient(180deg, rgba(5,18,11,.985), rgba(3,10,6,.985)); box-shadow: inset 0 0 2.4em rgba(62,214,122,.14); animation: wdin .45s ease-out both; container-type: size; }
@keyframes wdin { from { opacity: 0; } }
.wd-head { flex: none; display: flex; align-items: center; gap: .55em; min-width: 0; height: 2.1em; }
.wd-badge { display: inline-flex; align-items: center; gap: .35em; flex: none; font-size: .72em; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; padding: .22em .6em; border-radius: 999px; color: #8FD3FF; border: 1px solid rgba(143,211,255,.45); background: rgba(143,211,255,.08); }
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
.wd-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, .95fr) minmax(0, 1.05fr); gap: .6em; margin-top: .45em; }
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
</style>
