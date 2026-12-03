<template>
  <div ref="box" class="tf" :class="{ flat: mode !== '3d' }">
    <div v-show="mode === '3d'" ref="gl" class="tf-gl" />

    <!-- the market wall: Portfolio left, rotating chart centre, Sectors right (live HTML over the wall screen) -->
    <section class="tf-wall" :style="wallStyle" data-testid="market-wall" :data-item="wall.chart?.key ?? (wall.news ? 'news' : 'none')">
      <div class="tw-pf" data-testid="kpis" @click.stop="emit('portfolio')">
        <div class="tw-lbl">Portfolio</div>
        <div class="tw-big tabular-nums">{{ usd0(wall.pf?.equity) }}</div>
        <div class="tw-rows">
          <div><span>Today</span><b class="tabular-nums" :class="tone(wall.pf?.today)">{{ signedUsd(wall.pf?.today) }}<small v-if="wall.pf?.todayPct != null"> ({{ pct(wall.pf.todayPct) }})</small></b></div>
          <div><span>Open P&amp;L</span><b class="tabular-nums" :class="tone(wall.pf?.openPnl)">{{ signedUsd(wall.pf?.openPnl) }}</b></div>
          <div><span>Realized</span><b class="tabular-nums" :class="tone(wall.pf?.realized)">{{ signedUsd(wall.pf?.realized) }}</b></div>
          <div><span>Since start</span><b class="tabular-nums" :class="tone(wall.pf?.returnPct)">{{ wall.pf?.returnPct == null ? '—' : pct(wall.pf.returnPct) }}</b></div>
          <div><span>Invested</span><b class="tabular-nums">{{ usd0(wall.pf?.invested) }}</b></div>
          <div><span>Cash</span><b class="tabular-nums">{{ usd0(wall.pf?.cash) }}</b></div>
        </div>
      </div>
      <div class="tw-mid" @click.stop="wall.chart?.symbol && emit('stock', wall.chart.symbol)">
          <div v-if="wall.news" key="news" class="tw-news">
            <div class="tw-lbl">{{ wall.news.symbol === 'MARKET' ? 'Market news' : wall.news.symbol }} · {{ wall.news.source }} · {{ wall.news.when }}</div>
            <p><svg viewBox="0 0 12 12" class="tw-dir" :class="wall.news.label"><path :d="wall.news.label === 'bullish' ? 'M6 1.5l4.5 6.5h-9z' : 'M6 10.5L1.5 4h9z'" /></svg>{{ wall.news.headline }}</p>
            <div class="tw-lbl">{{ wall.news.label }} · score {{ wall.news.score > 0 ? '+' : '' }}{{ wall.news.score.toFixed(2) }}</div>
          </div>
          <div v-else-if="wall.chart" :key="wall.chart.key" class="tw-chart">
            <div class="tw-ch">
              <b>{{ wall.chart.title }}</b><span class="tw-sub">{{ wall.chart.sub }}</span><span class="tw-tf">{{ wall.chart.tf }}</span>
              <span class="ml-auto tabular-nums tw-px">{{ wall.chart.price != null ? wall.chart.price.toFixed(2) : '' }}</span>
              <span v-if="wall.chart.change != null" class="tabular-nums tw-chg" :class="wall.chart.change >= 0 ? 'up' : 'down'">{{ pct(wall.chart.change) }} {{ wall.chart.change >= 0 ? '▲' : '▼' }}</span>
            </div>
            <canvas ref="cc" class="tw-canvas" />
            <div class="tw-foot"><span class="tw-note">{{ wall.chart.note }}</span><span v-if="wall.status" class="tw-status inl">{{ wall.status }}</span></div>
          </div>
          <div v-else key="none" class="tw-empty" />
        <div v-if="wall.status && (wall.news || !wall.chart)" class="tw-status">{{ wall.status }}</div>
      </div>
      <div class="tw-sec" data-testid="sectors">
        <div class="tw-lbl flex"><span>Sectors · today</span><span class="ml-auto">1 wk</span></div>
        <div v-for="s in (wall.sectors || []).slice(0, rowsFit)" :key="s.sector" class="tw-srow">
          <span class="tw-sn">{{ s.short }}</span>
          <span class="tabular-nums" :class="tone(s.day)">{{ pct(s.day, 1) }}</span>
          <span class="tw-bar"><i :class="s.week >= 0 ? 'up' : 'down'" :style="{ width: Math.min(100, (Math.abs(s.week) / secMax) * 100) + '%' }" /></span>
        </div>
        <div v-if="!wall.sectors?.length" class="tw-lbl">Sectors unavailable</div>
      </div>
    </section>

    <!-- the falling drop, drawn above the HTML wall so it isn't hidden while it passes in front of the screen -->
    <div v-if="dropPx" class="tf-drop" :style="{ left: dropPx.x + 'px', top: dropPx.y + 'px', '--r': dropPx.r + 'px', '--tail': dropPx.tail + 'px' }" />

    <!-- desk labels (3D) or a compact strategy grid (small screens, no WebGL) -->
    <template v-if="mode === '3d'">
      <button v-for="d in desks" :key="d.strategyId" class="tf-tag" :class="[d.status, { hit: hitSet.has(d.strategyId) }]" :style="tagStyle(d.strategyId)"
        :title="`${d.name}: ${d.opportunityCount} potential ${d.opportunityCount === 1 ? 'buy' : 'buys'}`" @click.stop="openDesk(d.strategyId)">
        <span class="tf-strat"><svg viewBox="0 0 16 16" class="ic"><path d="M2 12l4-4 3 3 5-6" /></svg><span class="nm">{{ d.name }}</span><span class="ct tabular-nums">{{ d.opportunityCount }}</span></span>
        <span v-if="cur(d)" class="tf-stock"><i class="lg">{{ cur(d)!.symbol[0] }}</i><b>{{ cur(d)!.symbol }}</b><em v-if="meta(cur(d)!.symbol).sector">{{ meta(cur(d)!.symbol).sector }}</em><span class="ct tabular-nums" :title="`${meta(cur(d)!.symbol).n} ${meta(cur(d)!.symbol).n === 1 ? 'strategy is' : 'strategies are'} watching ${cur(d)!.symbol}`">{{ meta(cur(d)!.symbol).n }}</span></span>
      </button>
    </template>
    <div v-else class="tf-grid" data-testid="desk-grid" :style="{ top: flatWallH + 8 + 'px' }">
      <div class="tf-ring" :title="ringTitle"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" class="bg" /><path :d="ringArc" class="fg" /></svg><span>{{ ringTitle }}</span></div>
      <button v-for="d in gridDesks" :key="d.strategyId" class="tf-cell" :class="[d.status, { hit: hitSet.has(d.strategyId) }]" @click.stop="openDesk(d.strategyId)">
        <div class="flex items-center gap-2"><b>{{ d.name }}</b><span class="ct tabular-nums ml-auto">{{ d.opportunityCount }}</span></div>
        <template v-if="cur(d)">
          <div class="flex items-baseline gap-2"><span class="sym">{{ cur(d)!.symbol }}</span><span class="muted text-xs">{{ cur(d)!.met }}/{{ cur(d)!.of }}</span></div>
          <svg viewBox="0 0 100 24" preserveAspectRatio="none" class="sp"><path :d="spark(cur(d)!.spark)" /></svg>
        </template>
        <div v-else class="muted text-xs">{{ d.status === 'disabled' ? 'inactive' : d.status === 'error' ? 'last known list' : 'no candidates' }}</div>
      </button>
    </div>

    <!-- desk detail: what this strategy is watching -->
    <div v-if="deskOpen" class="tf-dd" @click.stop>
      <div class="flex items-center gap-2"><b class="text-lg">{{ deskOpen.name }}</b><span class="muted text-sm">{{ deskOpen.long }}</span><button class="ml-auto lf-x" title="Close" @click="deskId = null">✕</button></div>
      <div class="muted text-xs mb-2">{{ deskOpen.opportunityCount }} potential {{ deskOpen.opportunityCount === 1 ? 'buy' : 'buys' }} · {{ scanLine }}</div>
      <ul>
        <li v-for="c in deskOpen.candidates" :key="c.symbol" @click="emit('stock', c.symbol)">
          <b>{{ c.symbol }}</b><span class="muted text-xs">{{ c.status }} · {{ c.met }}/{{ c.of }}</span>
          <svg viewBox="0 0 100 24" preserveAspectRatio="none" class="sp"><path :d="spark(c.spark)" /></svg>
          <span class="tabular-nums">{{ c.price?.toFixed(2) ?? '—' }}</span>
        </li>
        <li v-if="!deskOpen.candidates.length" class="muted">Nothing on this strategy's list right now.</li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { DeskState, ScanInfo } from '../../lib/floor/desks'
import { drawDesk, type DeskChart } from '../../lib/floor/monitors'
import type { FloorScene, Projected } from '../../lib/floor/scene'

export interface WallData {
  pf: { equity: number | null; today: number | null; todayPct: number | null; openPnl: number | null; realized: number | null; returnPct: number | null; invested: number | null; cash: number | null } | null
  sectors: { sector: string; short: string; day: number; week: number }[]
  chart: { key: string; symbol: string | null; title: string; sub: string; tf: string; price: number | null; change: number | null; candles: { o: number; h: number; l: number; c: number; v: number }[]; note: string } | null
  news: { symbol: string; headline: string; label: string; score: number; source: string; when: string } | null
  status: string | null
}
const props = defineProps<{ desks: DeskState[]; scan: ScanInfo; wall: WallData; ring: { prog: number; fade: number }; reduced: boolean; flat: boolean; inset?: number; charts: Record<string, DeskChart | undefined>; meta: (sym: string) => { sector: string | null; n: number } }>()
const emit = defineEmits<{ (e: 'desk', id: string): void; (e: 'portfolio'): void; (e: 'stock', sym: string): void; (e: 'need', syms: string[]): void; (e: 'fallback', on: boolean): void }>()

const box = ref<HTMLElement>(), gl = ref<HTMLElement>(), cc = ref<HTMLCanvasElement>()
const scene = shallowRef<FloorScene | null>(null)
const failed = ref(false)
const mode = computed(() => (props.flat || failed.value ? '2d' : '3d'))
watch(failed, (v) => emit('fallback', v), { immediate: true })
const proj = shallowRef<Projected | null>(null)
const size = ref({ w: 1, h: 1 })
const hitSet = ref(new Set<string>())
const deskId = ref<string | null>(null)
const deskOpen = computed(() => props.desks.find((d) => d.strategyId === deskId.value) ?? null)
function openDesk(id: string) { deskId.value = id; emit('desk', id) }

/* ---- formatting ---- */
const usd0 = (v: number | null | undefined) => (v == null ? '—' : `$${Math.round(v).toLocaleString()}`)
const signedUsd = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}$${Math.abs(Math.round(v)).toLocaleString()}`)
const pct = (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(d)}%`
const tone = (v: number | null | undefined) => (v == null || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'up' : 'down')
const secMax = computed(() => Math.max(0.01, ...(props.wall.sectors || []).map((s) => Math.abs(s.week))))
const tm = (t: number | null) => (t == null ? '—' : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
const scanLine = computed(() => (!props.scan.ok ? 'last watch step failed (last known list)' : props.scan.stale ? `delayed · as of ${tm(props.scan.lastAt)}` : `latest list ${tm(props.scan.lastAt)}`))
function spark(v: number[]) { const s = (v || []).filter(isFinite); if (s.length < 2) return 'M0 12 L100 12'; const lo = Math.min(...s), hi = Math.max(...s), sp = hi - lo || 1; return s.map((a, i) => `${i ? 'L' : 'M'}${((i / (s.length - 1)) * 100).toFixed(1)} ${(22 - ((a - lo) / sp) * 20).toFixed(1)}`).join(' ') }

/* ---- desk ranking: the busiest desks sit nearest the big screen; re-ranked only when a new watch step lands ---- */
let rankKey = '', rankIds: string[] = []
function rankedIds() {
  const set = props.desks.map((d) => d.strategyId).sort().join('|'), key = `${set}#${props.scan.lastAt ?? ''}`
  if (key !== rankKey) {
    rankKey = key
    const conf = (d: DeskState) => d.candidates.filter((c) => c.status === 'confirmed').length
    rankIds = props.desks.map((d, i) => ({ d, i })).sort((a, b) => b.d.opportunityCount - a.d.opportunityCount || conf(b.d) - conf(a.d) || (a.d.status === 'disabled' ? 1 : 0) - (b.d.status === 'disabled' ? 1 : 0) || a.i - b.i).map((x) => x.d.strategyId)
  }
  return rankIds
}

const gridDesks = computed(() => rankedIds().map((id) => props.desks.find((d) => d.strategyId === id)!).filter(Boolean))

/* ---- layout ---- */
const wallStyle = computed(() => {
  if (mode.value === '3d' && proj.value) { const r = proj.value.wall; return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', fontSize: Math.max(9, r.height / 15.5) + 'px' } }
  const w = size.value.w, h = flatWallH.value
  return { left: '0px', top: '0px', width: w + 'px', height: h + 'px', fontSize: Math.max(9, Math.min(13, w / 34)) + 'px' }
})
const rowsFit = computed(() => 11)
const flatWallH = computed(() => Math.min(220, Math.max(150, size.value.h * 0.34)))
function tagStyle(id: string) {
  const p = proj.value?.desks[id]
  if (!p) return { display: 'none' }
  const s = Math.max(0.78, Math.min(1.25, p.s * 0.9 * Math.min(1.25, size.value.h / 900)))
  return { left: p.x + 'px', top: p.y + 'px', transform: `translate(-50%, -100%) scale(${s.toFixed(3)})` }
}
const ringTitle = computed(() => (props.ring.fade < 1 ? 'Drop landed' : `Next drop ${Math.round(props.ring.prog * 100)}%`))
const ringArc = computed(() => {
  // the light starts at the back (top) and grows down both sides to meet at the front (bottom)
  const p = Math.min(0.999, props.ring.prog), a = p * Math.PI, r = 16
  const x1 = 20 - r * Math.sin(a), x2 = 20 + r * Math.sin(a), y = 20 - r * Math.cos(a)
  if (p <= 0.001) return ''
  return `M${x1.toFixed(2)} ${y.toFixed(2)} A${r} ${r} 0 ${a > Math.PI / 2 ? 1 : 0} 1 20 4 A${r} ${r} 0 ${a > Math.PI / 2 ? 1 : 0} 1 ${x2.toFixed(2)} ${y.toFixed(2)}`
})

/* ---- desk monitors: each desk rotates through its own list (independent of the wall and of scans) ---- */
const ROT_MS = 7_000
const deskIx = ref<Record<string, number>>({})
const cur = (d: DeskState) => (d.candidates.length ? d.candidates[(deskIx.value[d.strategyId] ?? 0) % d.candidates.length] : null)
let rotTimer: any
const deskPhase: Record<string, number> = {}
/** Each desk turns on its own beat (staggered across the room), so monitors never all change at once. */
function rotate() {
  const n = Math.max(1, props.desks.length), now = Date.now()
  let next: Record<string, number> | null = null
  props.desks.forEach((d, i) => {
    const ph = Math.floor((now + (i * ROT_MS) / n) / ROT_MS)
    if (deskPhase[d.strategyId] === undefined) { deskPhase[d.strategyId] = ph; return }
    if (ph !== deskPhase[d.strategyId]) {
      deskPhase[d.strategyId] = ph
      if (d.candidates.length > 1) { next ??= { ...deskIx.value }; next[d.strategyId] = ((next[d.strategyId] ?? 0) + 1) % d.candidates.length }
    }
  })
  if (next) deskIx.value = next
}
function paint() {
  const s = scene.value
  if (!s) return
  for (const d of props.desks) {
    const cv = s.deskCanvases(d.strategyId)
    if (cv.length) { const c = cur(d); drawDesk(cv, d, deskIx.value[d.strategyId] ?? 0, props.scan, c ? props.charts[c.symbol] ?? null : null); s.markScreens(d.strategyId) }
    s.setDeskLit(d.strategyId, d.status === 'opportunities' ? 1 : 0)
  }
}

/* ---- wall chart (candles + volume) ---- */
function drawChart() {
  const c = cc.value, ch = props.wall.chart
  if (!c || !ch) return
  const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1)
  c.width = Math.max(10, Math.round(r.width * dpr)); c.height = Math.max(10, Math.round(r.height * dpr))
  const x = c.getContext('2d')!, w = c.width, h = c.height, k = ch.candles.slice(-64)
  x.clearRect(0, 0, w, h)
  if (k.length < 2) { x.fillStyle = '#8FA396'; x.font = `${Math.round(h * 0.08)}px Inter, sans-serif`; x.fillText('Chart unavailable', 10, h / 2); return }
  const ph = h * 0.78, lo = Math.min(...k.map((b) => b.l)), hi = Math.max(...k.map((b) => b.h)), sp = hi - lo || 1, vmax = Math.max(...k.map((b) => b.v || 0), 1)
  const bw = w / k.length, y = (v: number) => ph - ((v - lo) / sp) * (ph - 6) - 3
  x.strokeStyle = 'rgba(143,163,150,0.12)'; x.lineWidth = 1
  for (let g = 1; g < 4; g++) { x.beginPath(); x.moveTo(0, (ph * g) / 4); x.lineTo(w, (ph * g) / 4); x.stroke() }
  k.forEach((b, i) => {
    const up = b.c >= b.o, cx = i * bw + bw / 2, col = up ? '#3ED67A' : '#E8858F'
    x.strokeStyle = col; x.fillStyle = col; x.lineWidth = Math.max(1, bw * 0.12)
    x.beginPath(); x.moveTo(cx, y(b.h)); x.lineTo(cx, y(b.l)); x.stroke()
    const top = y(Math.max(b.o, b.c)), bot = y(Math.min(b.o, b.c)); x.fillRect(cx - bw * 0.32, top, bw * 0.64, Math.max(1, bot - top))
    if (b.v) { x.globalAlpha = 0.35; x.fillRect(cx - bw * 0.32, h - (b.v / vmax) * h * 0.18, bw * 0.64, (b.v / vmax) * h * 0.18); x.globalAlpha = 1 }
  })
}
watch(() => props.wall.chart?.key, () => nextTick(drawChart))
watch(() => props.wall.chart?.candles?.length, () => nextTick(drawChart))
watch(cc, () => nextTick(drawChart))

/* ---- scene ---- */
let ro: ResizeObserver | null = null
function measure() {
  const b = box.value; if (!b) return
  size.value = { w: b.clientWidth, h: b.clientHeight }
  if (scene.value) { scene.value.setSize(b.clientWidth, b.clientHeight); proj.value = scene.value.project() }
  nextTick(drawChart)
}
const dropPx = shallowRef<{ x: number; y: number; r: number; tail: number } | null>(null)
async function boot() {
  if (scene.value || mode.value !== '3d' || !gl.value) return
  try {
    const mod = await import('../../lib/floor/scene')
    if (!mod.FloorScene.supported()) { failed.value = true; return }
    const s = new mod.FloorScene(gl.value, props.reduced)
    s.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); failed.value = true; s.stop() })
    scene.value = s
    s.setDesks(rankedIds())
    s.setInset(props.inset ?? 1)
    measure(); paint(); syncRing()
    // the HTML copy of the drop is only needed while it passes in front of the (HTML) wall screen
    s.onFrame = () => { const w = proj.value?.wall; let d = s.dropScreen(); if (d && (!w || d.y > w.top + w.height + d.r || d.x < w.left || d.x > w.left + w.width)) d = null; if (d || dropPx.value) dropPx.value = d }
    if (!document.hidden) s.start()
  } catch { failed.value = true }
}
watch(() => props.inset, (v) => { if (scene.value) { scene.value.setInset(v ?? 1); proj.value = scene.value.project() } })
function syncRing() { scene.value?.setRing(props.ring.prog, props.ring.fade) }
watch(() => [props.ring.prog, props.ring.fade], syncRing)
watch(() => props.desks.map((d) => d.strategyId).join('|') + '#' + (props.scan.lastAt ?? ''), () => { if (scene.value) { scene.value.setDesks(rankedIds()); proj.value = scene.value.project() } paint() })
watch(() => props.desks.map((d) => `${d.strategyId}:${d.status}:${d.candidates.map((c) => `${c.symbol}${c.met}${c.price}`).join(',')}`).join('|'), paint)
watch(deskIx, paint)
// ask for the candles of what each desk shows now and next, and repaint when they arrive
const shownSyms = computed(() => props.desks.flatMap((d) => { const n = d.candidates.length; if (!n) return []; const i = deskIx.value[d.strategyId] ?? 0; return [d.candidates[i % n].symbol, d.candidates[(i + 1) % n].symbol] }))
watch(shownSyms, (v) => emit('need', [...new Set(v)]), { immediate: true })
watch(() => shownSyms.value.map((s) => (props.charts[s] ? s : '')).join(','), paint)
watch(mode, (m) => { if (m === '3d') nextTick(boot); else { scene.value?.dispose(); scene.value = null } nextTick(measure) })
function onVis() { if (document.hidden) scene.value?.stop(); else scene.value?.start() }

/** The drop: falls from the ring to the floor and ripples out; droplets arc to the desks with new opportunities. */
function release(targets: string[], quiet: boolean, hit: (id: string) => void, done: () => void) {
  const mark = (id: string) => { hitSet.value = new Set([...hitSet.value, id]); setTimeout(() => { const n = new Set(hitSet.value); n.delete(id); hitSet.value = n }, 1600); hit(id) }
  if (scene.value) scene.value.release(targets, quiet, mark, done)
  else { if (!quiet) targets.forEach(mark); done() }
}
defineExpose({ release, busy: () => !!scene.value?.busy, frames: () => scene.value?.frames ?? 0, lite: () => !!scene.value?.lite, stats: () => { const r = scene.value?.renderer.info.render; return r ? { calls: r.calls, triangles: r.triangles } : null } })

onMounted(() => {
  ro = new ResizeObserver(measure); ro.observe(box.value!)
  measure(); boot()
  rotTimer = setInterval(() => { if (!document.hidden) rotate() }, 500)
  document.addEventListener('visibilitychange', onVis)
})
onBeforeUnmount(() => { ro?.disconnect(); clearInterval(rotTimer); document.removeEventListener('visibilitychange', onVis); scene.value?.dispose() })
</script>

<style scoped>
.tf { position: absolute; overflow: hidden; }
.tf-gl { position: absolute; inset: 0; }
.tf-gl :deep(.tf-canvas) { display: block; }
.tf-wall { position: absolute; z-index: 2; display: grid; grid-template-columns: 22% 1fr 21%; gap: 0; color: #EDF5EF; overflow: hidden; border-radius: .3em; }
.flat .tf-wall { border: 1px solid rgba(62,214,122,.28); background: linear-gradient(180deg, rgba(8,26,15,.95), rgba(4,14,8,.95)); box-shadow: 0 0 22px rgba(31,166,78,.15); }
.tf-wall > div { padding: .7em .9em; min-width: 0; overflow: hidden; }
.tw-pf, .tw-sec { background: rgba(3,12,7,.55); }
.tw-pf { border-right: 1px solid rgba(62,214,122,.22); cursor: pointer; }
.tw-sec { border-left: 1px solid rgba(62,214,122,.22); }
.tw-lbl { font-size: .72em; letter-spacing: .12em; text-transform: uppercase; color: #8FA396; }
.tw-big { font-size: 2.1em; font-weight: 700; letter-spacing: -.02em; line-height: 1.15; margin: .1em 0 .25em; }
.tw-rows { display: grid; grid-template-columns: 1fr; gap: .18em; font-size: .9em; }
.tw-rows > div { display: flex; justify-content: space-between; gap: .5em; } .tw-rows span { color: #8FA396; } .tw-rows small { font-weight: 400; }
.tw-mid { position: relative; display: flex; flex-direction: column; cursor: pointer; }
.tw-chart { display: flex; flex-direction: column; height: 100%; }
.tw-ch { display: flex; align-items: baseline; gap: .5em; white-space: nowrap; }
.tw-ch b { font-size: 1.6em; letter-spacing: -.01em; } .tw-sub { color: #8FA396; font-size: .9em; overflow: hidden; text-overflow: ellipsis; } .tw-tf { font-size: .72em; color: #8FA396; border: 1px solid rgba(143,163,150,.35); border-radius: .4em; padding: 0 .35em; }
.tw-px { font-size: 1.25em; font-weight: 600; } .tw-chg { font-size: 1.05em; font-weight: 600; }
.tw-canvas { flex: 1; width: 100%; min-height: 0; margin-top: .35em; }
.tw-foot { font-size: .7em; color: #8FA396; margin-top: .2em; display: flex; gap: .6em; align-items: center; min-width: 0; }
.tw-note { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-news p { font-size: 1.35em; line-height: 1.3; margin: .45em 0; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.tw-dir { display: inline-block; width: .7em; height: .7em; margin-right: .4em; vertical-align: .05em; } .tw-dir.bullish { fill: #3ED67A; } .tw-dir.bearish { fill: #E8858F; }
.tw-empty { color: #8FA396; display: grid; place-items: center; height: 100%; }
.tw-status { position: absolute; right: .8em; bottom: .5em; font-size: .72em; color: #E8A0A8; background: rgba(40,8,12,.6); border-radius: .4em; padding: .1em .5em; }
.tw-status.inl { position: static; flex: 0 1 auto; font-size: 1em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 55%; }
.tw-srow { display: grid; grid-template-columns: 1fr auto 2.6em; align-items: center; gap: .5em; font-size: .82em; line-height: 1.38; }
.tw-sn { color: #C9D6CD; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-bar { height: .28em; background: rgba(255,255,255,.06); border-radius: 1em; overflow: hidden; } .tw-bar i { display: block; height: 100%; } .tw-bar i.up { background: #3ED67A; } .tw-bar i.down { background: #E8858F; }
.up { color: #3ED67A; } .down { color: #E8858F; }
/* each new wall item fades in on mount (a CSS animation: nothing to get stuck half-way) */
.tw-news, .tw-chart { animation: twin .5s ease-out both; } @keyframes twin { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .tw-news, .tw-chart { animation: none; } }
.tf-drop { position: absolute; z-index: 3; pointer-events: none; width: calc(var(--r) * 2); height: calc(var(--r) * 2.3); margin: calc(var(--r) * -1.15) 0 0 calc(var(--r) * -1); border-radius: 50% 50% 50% 50% / 60% 60% 40% 40%; background: radial-gradient(circle at 40% 35%, #F2FFF6 0 18%, #9DFFC4 45%, rgba(62,214,122,.5) 75%, transparent 100%); box-shadow: 0 0 calc(var(--r) * 2.5) rgba(110,255,170,.65); }
.tf-drop::before { content: ''; position: absolute; left: 50%; bottom: 50%; width: calc(var(--r) * .7); height: var(--tail); transform: translateX(-50%); background: linear-gradient(to top, rgba(157,255,196,.7), rgba(157,255,196,0)); border-radius: 99px; }
.tf-tag { position: absolute; z-index: 3; display: inline-flex; flex-direction: column; align-items: center; gap: 3px; padding: 0; background: none; border: 0; font-size: 13px; font-weight: 600; white-space: nowrap; color: #EDF5EF; transform-origin: 50% 100%; }
.tf-strat, .tf-stock { display: inline-flex; align-items: center; gap: 7px; padding: 3px 4px 3px 9px; border-radius: 9px; background: rgba(6,18,11,.86); border: 1px solid rgba(62,214,122,.45); box-shadow: 0 0 14px rgba(31,166,78,.22); transition: box-shadow .4s, border-color .4s; }
.tf-strat .ic { width: 14px; height: 14px; fill: none; stroke: #3ED67A; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.tf-stock { font-size: 12px; padding-left: 4px; }
.tf-stock .lg { width: 18px; height: 18px; border-radius: 999px; display: grid; place-items: center; font-style: normal; font-size: 10px; font-weight: 800; color: #04120A; background: linear-gradient(180deg, #8dffb8, #2fbf68); }
.tf-stock em { font-style: normal; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 5px; background: rgba(62,214,122,.12); color: #9fe9bd; }
.tf-tag .ct { min-width: 22px; padding: 0 6px; border-radius: 999px; text-align: center; background: rgba(31,166,78,.9); color: #04120A; font-weight: 700; }
.tf-tag.idle .tf-strat, .tf-tag.disabled .tf-strat { color: #9fb2a6; border-color: rgba(143,163,150,.3); box-shadow: none; } .tf-tag.idle .ct, .tf-tag.disabled .ct { background: rgba(143,163,150,.25); color: #C9D6CD; }
.tf-tag.error .tf-strat { border-color: rgba(232,133,143,.5); }
.tf-tag.hit .tf-strat, .tf-tag.hit .tf-stock, .tf-cell.hit { border-color: #8dffb8; box-shadow: 0 0 0 2px rgba(62,214,122,.5), 0 0 26px rgba(62,214,122,.55); }
.tf-grid { position: absolute; left: 0; right: 0; bottom: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; align-content: start; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.flat .tw-big { font-size: 1.75em; }
.tf-cell { text-align: left; padding: 8px 10px; border-radius: 12px; background: linear-gradient(180deg, rgba(18,42,27,.9), rgba(9,23,14,.9)); border: 1px solid rgba(62,214,122,.2); font-size: 13px; color: #EDF5EF; display: flex; flex-direction: column; gap: 2px; }
.tf-cell .ct { min-width: 22px; padding: 0 6px; border-radius: 999px; text-align: center; background: rgba(31,166,78,.9); color: #04120A; font-weight: 700; }
.tf-cell.idle .ct, .tf-cell.disabled .ct { background: rgba(143,163,150,.25); color: #C9D6CD; } .tf-cell.idle, .tf-cell.disabled { opacity: .75; }
.tf-cell .sym { font-weight: 700; font-size: 15px; }
.sp { width: 100%; height: 20px; } .sp path { fill: none; stroke: #3ED67A; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.tf-ring { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; font-size: 12px; color: #8FA396; }
.tf-ring svg { width: 26px; height: 26px; } .tf-ring .bg { fill: none; stroke: rgba(143,163,150,.25); stroke-width: 3; } .tf-ring .fg { fill: none; stroke: #8dffb8; stroke-width: 3; stroke-linecap: round; }
.tf-dd { position: absolute; z-index: 5; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, 92%); max-height: 80%; overflow: auto; padding: 16px 18px; border-radius: 16px; background: #0C1810; border: 1px solid rgba(62,214,122,.55); box-shadow: 0 0 0 1px rgba(62,214,122,.2), 0 24px 70px rgba(0,0,0,.6); }
.tf-dd ul { display: flex; flex-direction: column; gap: 4px; }
.tf-dd li { display: grid; grid-template-columns: 70px 1fr 110px 70px; align-items: center; gap: 10px; padding: 5px 6px; border-radius: 8px; cursor: pointer; } .tf-dd li:hover { background: rgba(255,255,255,.04); }
.muted { color: #8FA396; }
</style>
