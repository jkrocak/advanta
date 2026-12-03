<template>
  <div ref="root" class="lf" :class="{ portrait, idleUi }" @mousemove="poke" @touchstart.passive="poke">
    <canvas ref="cv" class="lf-canvas" aria-hidden="true" />

    <header class="lf-top">
      <RouterLink to="/" class="lf-brand" title="Back to Overview"><LquidMark class="h-6 w-6" /><span>lquid</span></RouterLink>
      <span class="lf-live"><i />Live</span>
      <span v-if="preview" class="lf-tag">Preview motion · real data</span>
      <span class="ml-auto lf-clock tabular-nums">{{ clock }}</span>
      <span class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">PAPER</span>
      <button class="lf-fs" :title="fs ? 'Exit full screen' : 'Full screen'" @click="toggleFs">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path v-if="!fs" d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /><path v-else d="M7 3v4H3M17 7h-4V3M13 17v-4h4M3 13h4v4" /></svg>
      </button>
    </header>

    <!-- strategy labels (orbs, paths and flow are on the canvas) -->
    <div v-for="(n, i) in nodes" :key="n.id" class="lf-node" :class="{ lit: n.likely > 0 }" :style="pos(geom?.nodes[i], 0, 16)">
      {{ n.short }}<sup v-if="n.likely">{{ n.likely }}</sup>
    </div>

    <!-- Waiting -->
    <section class="lf-lane lf-wait" :style="laneStyle('wait')" data-testid="live-waiting">
      <h2>Waiting</h2>
      <TransitionGroup name="lfw" tag="div" class="lf-grid" :style="{ gridTemplateColumns: `repeat(${waitCols}, minmax(0, 1fr))` }">
        <div v-for="w in waitShown" :key="w.key" :data-key="w.key" class="lf-item" :class="[w.kind, { hit: hits.has(w.key), incoming: incoming.has(w.key) }]" :title="`${w.symbol} · ${w.short}`">
          <svg viewBox="0 0 32 32" class="lf-drop"><path :d="DROP" /></svg>
          <span>{{ w.symbol }}</span>
        </div>
        <div v-if="waitMore > 0" key="__more" class="lf-more">+{{ waitMore }}</div>
      </TransitionGroup>
    </section>

    <!-- In trades -->
    <section class="lf-lane lf-trades" :style="laneStyle('trades')" data-testid="live-trades">
      <h2>In trades</h2>
      <TransitionGroup name="lft" tag="div" class="lf-cards">
        <article v-for="t in tradesShown" :key="t.key" class="lf-card" :class="t.pnlPct > 0 ? 'up' : t.pnlPct < 0 ? 'down' : ''">
          <div class="flex items-baseline justify-between"><b>{{ t.symbol }}</b><span class="tabular-nums" :class="t.pnlPct > 0 ? 'up' : t.pnlPct < 0 ? 'down' : 'muted'">{{ pct(t.pnlPct, 1, true) }}</span></div>
          <svg viewBox="0 0 120 24" preserveAspectRatio="none" class="lf-spark"><path :d="sparkPath(sparks[t.symbol], t)" /></svg>
          <div v-if="t.stop != null" class="lf-hp" :title="'stop → target'"><i :style="{ width: `${hp(t) * 100}%` }" /></div>
        </article>
        <div v-for="k in emptySlots" :key="'slot' + k" class="lf-slot" />
      </TransitionGroup>
    </section>

    <!-- narration + invested vs cash -->
    <footer class="lf-foot" :style="footStyle">
      <div class="lf-bar" :title="`in trades ${pct(investedPct, 0)} · cap ${pct(capPct, 0)}`">
        <i class="inv" :style="{ width: `${investedPct * 100}%` }" />
        <i class="res" :style="{ left: `${investedPct * 100}%`, width: `${reservedPct * 100}%` }" />
        <b v-for="k in ticks" :key="k" class="tick" :style="{ left: `${k}%` }" />
        <b class="cap" :style="{ left: `${capPct * 100}%` }" />
      </div>
      <Transition name="lfn" mode="out-in"><p :key="line" class="lf-say">{{ line }}</p></Transition>
    </footer>

    <!-- ticker: events flow out of the inlet on the left -->
    <div class="lf-ticker" :style="tickerStyle" data-testid="live-ticker">
      <span class="lf-inlet" />
      <div class="lf-tk-win">
        <div ref="tk" class="lf-tk-row" :class="{ still: reduced }" :style="{ animationDuration: `${tickerDur}s` }">
          <template v-for="copy in (reduced ? 1 : 2)" :key="copy">
            <span v-for="e in events" :key="copy + e.key" class="lf-ev" :class="[e.kind, { fresh: fresh.has(e.key) }]">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path v-if="e.kind === 'entry'" d="M8 13V3M4 7l4-4 4 4" />
                <path v-else-if="e.kind === 'exit'" d="M8 3v10M4 9l4 4 4-4" />
                <path v-else-if="e.kind === 'confirmed'" d="M3.5 8.5l3 3 6-7" />
                <path v-else-if="e.kind === 'not_confirmed'" d="M5 5l6 6M11 5l-6 6" />
                <path v-else-if="e.kind === 'skip' || e.kind === 'veto'" d="M3 8h10" />
                <path v-else d="M8 2.5C8 2.5 12.5 7.2 12.5 10a4.5 4.5 0 0 1-9 0C3.5 7.2 8 2.5 8 2.5z" />
              </svg>
              <b>{{ e.symbol }}</b><span class="muted">{{ e.short }}</span><span class="muted tabular-nums">{{ when(e.at) }}</span>
            </span>
          </template>
          <span v-if="!events.length" class="lf-ev muted">Quiet so far</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import LquidMark from '../components/LquidMark.vue'
import { lquidApi } from '../api'
import { pct } from '../format'
import { LiveEngine, type Geom } from '../lib/live/engine'
import { added, cycleOf, deriveEvents, deriveNodes, deriveTrades, deriveWaiting, type LiveEvent, type TradeItem, type WaitItem } from '../lib/live/model'

const DROP = 'M16 1.85C16.2 2.1 26.9 13.8 26.9 21.2a10.9 10.9 0 0 1-21.8 0C5.1 13.8 15.8 2.1 16 1.85z'
const route = useRoute()
const preview = route.query.preview === '1'
const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const root = ref<HTMLElement>()
const cv = ref<HTMLCanvasElement>()
const prov = shallowRef<any>(null)
const pf = shallowRef<any>(null)
const W = ref(1920), H = ref(1080)
const now = ref(Date.now())
const skew = ref(0)
const hits = reactive(new Set<string>())
const incoming = reactive(new Set<string>())
const fresh = reactive(new Set<string>())
const sparks = reactive<Record<string, number[]>>({})
const fs = ref(false)
const idleUi = ref(false)
let engine: LiveEngine | null = null

const portrait = computed(() => H.value > W.value * 1.1)
const waiting = computed<WaitItem[]>(() => deriveWaiting(prov.value, pf.value))
const trades = computed<TradeItem[]>(() => deriveTrades(pf.value))
const events = computed<LiveEvent[]>(() => deriveEvents(prov.value, pf.value))
const nodes = computed(() => deriveNodes(prov.value, pf.value))

/* ---------- layout (auto-fits, never scrolls) ---------- */
const TOP = 52
const tickerH = computed(() => (portrait.value ? 48 : 56))
const footH = computed(() => (portrait.value ? 64 : 76))
const stage = computed(() => ({ top: TOP, bottom: H.value - tickerH.value - footH.value }))
const geom = computed<Geom | null>(() => {
  const w = W.value, h = H.value, st = stage.value, sh = st.bottom - st.top
  const centerH = portrait.value ? sh * 0.6 : sh
  const s = Math.min(1.25, Math.max(0.55, Math.min(w / 1920, h / 1080) * (portrait.value ? 1.5 : 1)))
  const anchor = { x: w / 2, y: st.top + 22 * s }
  const hub = { x: w / 2, y: st.top + centerH * (portrait.value ? 0.6 : 0.6), r: Math.max(34, 66 * s) }
  const nodeR = portrait.value ? Math.min(w * 0.36, centerH * 0.34) : Math.min(w * 0.19, centerH * 0.37)
  const list = nodes.value
  const ns = list.map((n, i) => {
    const deg = -36 + (252 * i) / Math.max(1, list.length - 1)
    const a = (deg * Math.PI) / 180
    return { x: hub.x + Math.cos(a) * nodeR, y: hub.y + Math.sin(a) * nodeR, lit: n.likely > 0 ? 1 : 0, usage: n.usage }
  })
  return { w, h, anchor, rMax: Math.max(22, 46 * s), ledge: 70 * s, hub, nodes: ns }
})
function laneRect(which: 'wait' | 'trades') {
  const w = W.value, st = stage.value, sh = st.bottom - st.top
  if (portrait.value) {
    const top = st.top + sh * 0.62, hgt = sh * 0.38
    return which === 'wait' ? { left: w * 0.04, top, width: w * 0.44, height: hgt } : { left: w * 0.52, top, width: w * 0.44, height: hgt }
  }
  const width = Math.min(380, w * 0.2)
  const top = st.top + 40, height = sh - 60
  return which === 'wait' ? { left: w * 0.035, top, width, height } : { left: w - w * 0.035 - width, top, width, height }
}
const laneStyle = (k: 'wait' | 'trades') => { const r = laneRect(k); return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' } }
const footStyle = computed(() => ({ top: stage.value.bottom + 'px', height: footH.value + 'px' }))
const tickerStyle = computed(() => ({ height: tickerH.value + 'px' }))
const pos = (p: any, dx = 0, dy = 0) => (p ? { left: p.x + dx + 'px', top: p.y + dy + 'px' } : { display: 'none' })

const cell = computed(() => (portrait.value ? { w: 64, h: 50 } : { w: 72, h: 58 }))
const waitCols = computed(() => Math.max(2, Math.floor(laneRect('wait').width / cell.value.w)))
const waitCap = computed(() => waitCols.value * Math.max(1, Math.floor((laneRect('wait').height - 36) / cell.value.h)))
const waitShown = computed(() => (waiting.value.length > waitCap.value ? waiting.value.slice(0, waitCap.value - 1) : waiting.value))
const waitMore = computed(() => waiting.value.length - waitShown.value.length)
const tradeCap = computed(() => Math.max(1, Math.floor((laneRect('trades').height - 36) / (portrait.value ? 70 : 84))))
const tradesShown = computed(() => trades.value.slice(0, tradeCap.value))
const emptySlots = computed(() => Math.max(0, Math.min(3, tradeCap.value) - tradesShown.value.length))

/* ---------- bar, narration, ticker ---------- */
const equity = computed(() => pf.value?.equity || 1)
const investedPct = computed(() => Math.min(1, (pf.value?.invested ?? 0) / equity.value))
const reservedPct = computed(() => Math.min(1 - investedPct.value, (pf.value?.reserved ?? 0) / equity.value))
const capPct = computed(() => pf.value?.alloc?.maxDeployedPct ?? 0.8)
const ticks = computed(() => { const step = (pf.value?.alloc?.maxPositionPct ?? 0.05) * 100; const out: number[] = []; for (let k = step; k < 100; k += step) out.push(k); return out })
const tickerDur = computed(() => Math.max(30, events.value.length * 6))
const when = (t: number) => { const d = new Date(t); return d.toDateString() === new Date(now.value).toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { weekday: 'short' }) }
const clock = computed(() => new Date(now.value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
const lineIx = ref(0)
const lastSay = ref<string | null>(null)
const lines = computed(() => {
  const out: string[] = []
  if (lastSay.value) out.push(lastSay.value)
  const top = [...nodes.value].sort((a, b) => b.likely - a.likely)[0]
  if (top?.likely) out.push(`${top.short} is watching ${top.likely} ${top.likely === 1 ? 'stock' : 'stocks'}`)
  const n = waiting.value.length
  if (n) out.push(`${n} ${n === 1 ? 'stock is' : 'stocks are'} waiting`)
  const orders = waiting.value.filter((w) => w.kind === 'order').length
  if (orders) out.push(`${orders} ${orders === 1 ? 'order fills' : 'orders fill'} at the next open`)
  out.push(trades.value.length ? `${trades.value.length} open ${trades.value.length === 1 ? 'trade' : 'trades'}` : 'No open trades. All in cash.')
  if (!prov.value?.marketOpen) out.push('Market closed. Tonight’s run settles the list.')
  return out
})
const line = computed(() => lines.value[lineIx.value % Math.max(1, lines.value.length)] ?? '')

/* ---------- sparklines for open trades (cached daily closes + live price) ---------- */
async function loadSpark(sym: string) {
  if (sparks[sym]) return
  sparks[sym] = []
  try {
    const d = (await lquidApi.stock(sym)).data
    sparks[sym] = (d.chart || []).slice(-30).map((b: any) => b.c)
  } catch { /* keep the flat line */ }
}
function sparkPath(series: number[] | undefined, t: TradeItem) {
  const v = [...(series || []), t.price].filter((x) => isFinite(x))
  if (v.length < 2) return `M0 12 L120 12`
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1
  return v.map((x, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * 120).toFixed(1)} ${(22 - ((x - lo) / span) * 20).toFixed(1)}`).join(' ')
}
const hp = (t: TradeItem) => { const top = t.target ?? t.entry * 1.1; return Math.max(0, Math.min(1, (t.price - (t.stop ?? 0)) / (top - (t.stop ?? 0) || 1))) }

/* ---------- motion ---------- */
function rel(el: Element | null) {
  if (!el || !root.value) return null
  const r = el.getBoundingClientRect(), o = root.value.getBoundingClientRect()
  return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height * 0.3 }
}
const itemEl = (key: string) => root.value?.querySelector(`.lf-item[data-key="${CSS.escape(key)}"]`) ?? null
function splashInto(keys: string[]) {
  if (!engine) return
  keys.forEach((k) => incoming.add(k))
  const targets = keys.map((k) => ({ key: k, ...(rel(itemEl(k)) ?? { x: -99, y: -99 }) })).filter((t) => t.x > 0)
  keys.filter((k) => !targets.find((t) => t.key === k)).forEach((k) => incoming.delete(k))
  engine.release(targets, (k) => {
    incoming.delete(k); hits.add(k)
    setTimeout(() => hits.delete(k), 1400)
  }, () => {})
  if (keys.length) lastSay.value = `${keys.length} new since the last check`
}
function dripToTicker(key: string, from: { x: number; y: number }, evKey?: string) {
  if (!engine) return
  const tickerY = H.value - tickerH.value / 2
  engine.drip(from, tickerY, () => {
    if (evKey) { fresh.add(evKey); setTimeout(() => fresh.delete(evKey), 6000) }
  })
}

/* ---------- data ---------- */
let prevWait = new Set<string>()
let prevOpen = new Set<string>()
let lastChecked: string | null = null
let ripeSince = 0
let first = true
async function load() {
  const [a, b] = await Promise.allSettled([lquidApi.provisional(), lquidApi.portfolio()])
  const p = a.status === 'fulfilled' ? a.value.data : prov.value
  const q = b.status === 'fulfilled' ? b.value.data : pf.value
  if (p?.now) skew.value = Date.parse(p.now) - Date.now()
  // where are items that are about to leave (for drips), before the lists change
  const before = new Map<string, { x: number; y: number }>()
  for (const w of waiting.value) { const r = rel(itemEl(w.key)); if (r) before.set(w.key, r) }
  const checkChanged = !first && p?.lastCheckedAt && p.lastCheckedAt !== lastChecked
  prov.value = p; pf.value = q
  const nowWait = deriveWaiting(p, q), nowOpen = deriveTrades(q)
  for (const t of nowOpen) loadSpark(t.symbol)
  if (!first) {
    const newOpen = added(prevOpen, nowOpen)
    for (const k of newOpen) {
      const from = before.get(k) ?? before.get([...before.keys()].find((x) => x.endsWith('|' + k.split('|')[1])) ?? '')
      const ev = events.value.find((e) => e.kind === 'entry' && `${k}`.endsWith('|' + e.symbol))
      if (from) dripToTicker(k, from, ev?.key)
      lastSay.value = `${k.split('|')[1]} moved into a trade`
    }
    if (checkChanged) {
      const fresh_ = added(prevWait, nowWait)
      await new Promise((r) => requestAnimationFrame(r))
      splashInto(fresh_)
      ripeSince = 0
    }
  }
  prevWait = new Set(nowWait.map((w) => w.key)); prevOpen = new Set(nowOpen.map((t) => t.key))
  lastChecked = p?.lastCheckedAt ?? null
  first = false
}

/* ---------- clocks ---------- */
let pollTimer: any, tickTimer: any, sayTimer: any
let previewT0 = performance.now(), previewFired = false, previewDrip = false
function tick() {
  now.value = Date.now() + skew.value
  if (!engine || !prov.value) return
  if (preview) {
    const t = ((performance.now() - previewT0) / 1000) % 26
    const frac = t < 20.5 ? Math.min(1, t / 20) : (t - 20.5) / 26
    engine.setFill(frac, t >= 20 && t < 20.5)
    if (t >= 20.5 && !previewFired) { previewFired = true; splashInto(waiting.value.slice(0, 4).map((w) => w.key)) }
    if (t >= 23.5 && !previewDrip) {
      previewDrip = true
      const w = waiting.value[0]
      const from = w && rel(itemEl(w.key))
      if (from) { dripToTicker(w.key, from, events.value[0]?.key); lastSay.value = `${w.symbol} would drip into the ticker when it fills` }
    }
    if (t < 1) { previewFired = false; previewDrip = false }
    return
  }
  const c = cycleOf(prov.value, now.value)
  const ripe = c.frac >= 1
  engine.setFill(c.frac, ripe)
  if (ripe && !engine.busy) {
    ripeSince ||= now.value
    // market: hang heavy until fresh results land (max 6 min); idle: let it go at the milestone
    if (c.mode === 'idle' || now.value - ripeSince > 6 * 60e3) { engine.release([], () => {}, () => {}); ripeSince = 0 }
  } else if (!ripe) ripeSince = 0
}
function schedule() {
  clearTimeout(pollTimer)
  const c = prov.value ? cycleOf(prov.value, now.value) : null
  const ms = !prov.value?.marketOpen ? 5 * 60e3 : c && c.frac >= 0.97 ? 12e3 : 45e3
  pollTimer = setTimeout(async () => { await load().catch(() => {}); schedule() }, ms)
}

/* ---------- screen ---------- */
let ro: ResizeObserver | null = null
let wake: any = null
function measure() {
  if (!root.value) return
  W.value = root.value.clientWidth; H.value = root.value.clientHeight
  requestAnimationFrame(() => { if (engine && geom.value) engine.setGeom(geom.value) })
}
let idleTimer: any
function poke() { idleUi.value = false; clearTimeout(idleTimer); idleTimer = setTimeout(() => (idleUi.value = true), 3500) }
async function toggleFs() {
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
  else await root.value?.requestFullscreen?.().catch(() => {})
}
const onFs = () => { fs.value = !!document.fullscreenElement; measure() }
async function keepAwake() { try { wake = await (navigator as any).wakeLock?.request('screen') } catch { wake = null } }
function onVis() {
  if (document.hidden) { engine?.stop(); clearTimeout(pollTimer) }
  else { engine?.start(); load().catch(() => {}).finally(schedule); keepAwake() }
}

onMounted(async () => {
  engine = new LiveEngine(cv.value!, !!reduced)
  ro = new ResizeObserver(measure); ro.observe(root.value!)
  measure()
  await load().catch(() => {})
  measure()
  engine.start()
  schedule()
  tickTimer = setInterval(tick, 250)
  sayTimer = setInterval(() => { lineIx.value++; if (lineIx.value % 3 === 0) lastSay.value = null }, 9000)
  document.addEventListener('visibilitychange', onVis)
  document.addEventListener('fullscreenchange', onFs)
  keepAwake(); poke()
})
onBeforeUnmount(() => {
  engine?.stop(); ro?.disconnect()
  clearTimeout(pollTimer); clearInterval(tickTimer); clearInterval(sayTimer); clearTimeout(idleTimer)
  document.removeEventListener('visibilitychange', onVis)
  document.removeEventListener('fullscreenchange', onFs)
  wake?.release?.().catch?.(() => {})
})
</script>

<style scoped>
.lf { position: fixed; inset: 0; overflow: hidden; color: #EDF5EF; user-select: none;
  background: radial-gradient(ellipse 60% 55% at 50% 50%, rgba(22,138,60,0.07), transparent 62%), radial-gradient(ellipse 120% 80% at 50% 110%, rgba(0,0,0,0.4), transparent 55%), #07110A; }
.lf.idleUi { cursor: none; }
.lf-canvas { position: absolute; inset: 0; pointer-events: none; }
.lf-top { position: absolute; top: 0; left: 0; right: 0; height: 52px; display: flex; align-items: center; gap: 14px; padding: 0 24px; z-index: 5; border-bottom: 1px solid rgba(28,51,36,0.7); transition: opacity .8s; }
.idleUi .lf-top { opacity: 0.45; }
.lf-brand { display: flex; align-items: center; gap: 8px; font-weight: 600; letter-spacing: -0.02em; }
.lf-live { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; }
.lf-live i { width: 6px; height: 6px; border-radius: 50%; background: #3ED67A; box-shadow: 0 0 8px #3ED67A; animation: lfpulse 2.4s ease-in-out infinite; }
.portrait .lf-tag, .portrait .lf-clock, .portrait .lf-live { display: none; }
.lf-tag { font-size: 11px; color: #8FA396; border: 1px solid #1C3324; border-radius: 999px; padding: 2px 8px; }
.lf-clock { font-size: 13px; color: #8FA396; }
.lf-fs { width: 30px; height: 30px; display: grid; place-items: center; color: #8FA396; border-radius: 8px; }
.lf-fs:hover { color: #EDF5EF; background: rgba(255,255,255,.05); }
.lf-fs svg { width: 18px; height: 18px; }
.idleUi .lf-fs { opacity: 0; }
.lf-node { position: absolute; transform: translateX(-50%); font-size: 11px; font-weight: 550; letter-spacing: .02em; color: #8FA396; white-space: nowrap; pointer-events: none; }
.lf-node.lit { color: #EDF5EF; }
.lf-node sup { margin-left: 3px; font-size: 9px; color: #3ED67A; font-weight: 700; }
.lf-lane { position: absolute; z-index: 2; display: flex; flex-direction: column; }
.lf-lane h2 { font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; margin-bottom: 14px; text-align: center; }
.lf-grid { display: grid; gap: 4px 6px; align-content: start; }
.lf-item { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; height: 54px; justify-content: center; transition: opacity .6s, transform .6s; }
.portrait .lf-item { height: 46px; }
.lf-item span { font-size: 10px; font-weight: 600; letter-spacing: .05em; color: rgba(237,245,239,.85); }
.lf-drop { width: 22px; height: 22px; overflow: visible; }
.lf-drop path { fill: rgba(31,166,78,.22); stroke: rgba(62,214,122,.55); stroke-width: 1.2; }
.lf-item.confirmed .lf-drop path, .lf-item.order .lf-drop path { fill: #1FA64E; stroke: #3ED67A; filter: drop-shadow(0 0 4px rgba(31,166,78,.6)); }
.lf-item.incoming { opacity: .18; }
.lf-item.hit .lf-drop { animation: lfhit 1.2s cubic-bezier(.2,.8,.2,1); }
.lf-item.hit::after { content: ''; position: absolute; left: 50%; top: 14px; width: 10px; height: 10px; margin: -5px; border-radius: 50%; border: 1.5px solid rgba(62,214,122,.8); animation: lfring 1.2s ease-out forwards; }
.lf-more { display: grid; place-items: center; height: 54px; font-size: 12px; color: #8FA396; }
.lf-cards { display: flex; flex-direction: column; gap: 10px; }
.lf-card { background: rgba(16,31,21,.85); border: 1px solid #1C3324; border-radius: 14px; padding: 10px 12px 9px; font-size: 13px; box-shadow: inset 3px 0 0 #2A4632; }
.lf-card.up { box-shadow: inset 3px 0 0 #168A3C; }
.lf-card.down { box-shadow: inset 3px 0 0 #D98990; }
.lf-card .up { color: #3ED67A; } .lf-card .down { color: #FDA4AF; }
.lf-spark { width: 100%; height: 24px; margin-top: 6px; }
.lf-spark path { fill: none; stroke: rgba(237,245,239,.55); stroke-width: 1.4; vector-effect: non-scaling-stroke; }
.lf-card.up .lf-spark path { stroke: #3ED67A; } .lf-card.down .lf-spark path { stroke: #D98990; }
.lf-hp { margin-top: 6px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.08); overflow: hidden; }
.lf-hp i { display: block; height: 100%; background: rgba(237,245,239,.5); }
.lf-slot { height: 64px; border: 1px dashed rgba(28,51,36,.9); border-radius: 14px; }
.lf-foot { position: absolute; left: 0; right: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; z-index: 2; }
.lf-bar { position: relative; width: min(560px, 60vw); height: 8px; border-radius: 999px; background: #14261A; box-shadow: inset 0 1px 2px rgba(0,0,0,.4); overflow: hidden; }
.lf-bar .inv { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #0B5C28, #168A3C); transition: width 1.2s; }
.lf-bar .res { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(135deg, rgba(62,214,122,.35) 0 3px, transparent 3px 6px); transition: all 1.2s; }
.lf-bar .tick { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(7,17,10,.7); }
.lf-bar .cap { position: absolute; top: -2px; bottom: -2px; width: 2px; background: rgba(237,245,239,.35); }
.lf-say { font-size: 15px; color: #8FA396; letter-spacing: .01em; text-align: center; padding: 0 16px; }
.portrait .lf-say { font-size: 13px; }
.lf-ticker { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: center; border-top: 1px solid rgba(28,51,36,.8); background: linear-gradient(to bottom, rgba(12,24,16,.6), rgba(7,17,10,.95)); z-index: 3; }
.lf-inlet { width: 26px; height: 100%; flex: none; background: radial-gradient(circle at 60% 50%, rgba(62,214,122,.35), transparent 60%); }
.lf-tk-win { flex: 1; overflow: hidden; height: 100%; display: flex; align-items: center; -webkit-mask-image: linear-gradient(90deg, transparent, #000 4%, #000 92%, transparent); mask-image: linear-gradient(90deg, transparent, #000 4%, #000 92%, transparent); }
.lf-tk-row { display: flex; gap: 28px; white-space: nowrap; animation: lftk linear infinite; padding-right: 28px; }
.lf-tk-row.still { animation: none; }
.lf-ev { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; color: #EDF5EF; padding: 4px 10px; border-radius: 999px; transition: background 1s, box-shadow 1s; }
.lf-ev svg { width: 14px; height: 14px; color: #8FA396; }
.lf-ev.likely svg { color: #3ED67A; }
.lf-ev.confirmed svg { color: #3ED67A; }
.lf-ev.not_confirmed { opacity: .6; }
.lf-ev.fresh { background: rgba(31,166,78,.16); box-shadow: 0 0 0 1px rgba(62,214,122,.4); }
.muted { color: #8FA396; }
.lfw-enter-from { opacity: 0; transform: translateY(-8px) scale(.8); }
.lfw-leave-to { opacity: 0; transform: translateY(26px) scale(.6); }
.lfw-leave-active { position: absolute; transition: opacity 1.8s, transform 1.8s cubic-bezier(.5,0,.9,.5); }
.lfw-move { transition: transform .8s; }
.lft-enter-from { opacity: 0; transform: translateY(14px); }
.lft-enter-active, .lft-leave-active { transition: all .8s; }
.lft-leave-to { opacity: 0; }
.lfn-enter-active, .lfn-leave-active { transition: opacity .7s; }
.lfn-enter-from, .lfn-leave-to { opacity: 0; }
@keyframes lftk { from { transform: translateX(-50%); } to { transform: translateX(0); } }
@keyframes lfhit { 0% { transform: scale(1); } 25% { transform: scale(1.35, 1.1); filter: drop-shadow(0 0 8px #3ED67A); } 60% { transform: scale(.92, 1.06); } 100% { transform: scale(1); } }
@keyframes lfring { from { transform: scale(1); opacity: 1; } to { transform: scale(5); opacity: 0; } }
@keyframes lfpulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .lf-item, .lf-live i, .lf-item.hit .lf-drop, .lf-item.hit::after { animation: none !important; transition: none !important; } }
</style>
