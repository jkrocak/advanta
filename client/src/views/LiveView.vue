<template>
  <div ref="root" class="lf" :class="{ portrait, idleUi }" @mousemove="poke" @touchstart.passive="poke" @click="closeEx">
    <canvas ref="cv" class="lf-canvas" aria-hidden="true" />

    <header class="lf-top">
      <RouterLink to="/" class="lf-brand" title="Back to Overview"><LquidMark class="h-6 w-6" /><span>lquid</span></RouterLink>
      <span class="lf-live"><i />Live</span>
      <span v-if="mood" class="lf-mood" :title="`S&P 500 ${mood.up ? 'above' : 'below'} its 200-day average`">
        <svg viewBox="0 0 12 12" :class="mood.up ? 'up' : 'down'"><path :d="mood.up ? 'M6 2l4 6H2z' : 'M6 10L2 4h8z'" /></svg>S&amp;P 500
      </span>
      <span v-if="preview" class="lf-tag">{{ portrait ? 'Preview' : 'Preview motion · real data' }}</span>
      <span class="ml-auto lf-clock tabular-nums">{{ clock }}</span>
      <span class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">PAPER</span>
      <button v-if="!snd.chosen" class="lf-enable" @click.stop="soundSet(true)">Enable sound</button>
      <div class="lf-sndw" @click.stop>
        <button class="lf-fs" :class="{ on: snd.on }" :title="snd.on ? 'Sound on' : 'Sound off'" @click="sndOpen = !sndOpen">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8v4h3l4 3V5L6 8H3z" /><path v-if="snd.on" d="M13 7.5a3.5 3.5 0 010 5M15.2 5.5a6.5 6.5 0 010 9" /><path v-else d="M13.5 8l4 4M17.5 8l-4 4" /></svg>
        </button>
        <div v-if="sndOpen" class="lf-snd">
          <label class="flex items-center gap-2"><input type="checkbox" :checked="snd.on" @change="soundSet(($event.target as HTMLInputElement).checked)" /> Sound</label>
          <label class="flex items-center gap-2 text-xs muted">Volume <input type="range" min="0" max="1" step="0.05" :value="snd.vol" :disabled="!snd.on" @input="soundVol(+($event.target as HTMLInputElement).value)" /></label>
          <div class="lbl mt-1">Test (demo only, not real)</div>
          <div class="flex flex-wrap gap-1.5">
            <button v-for="t in tests" :key="t.id" class="lf-tb" @click="runTest(t.id)">{{ t.label }}</button>
          </div>
        </div>
      </div>
      <button class="lf-fs" :title="fs ? 'Exit full screen' : 'Full screen'" @click.stop="toggleFs">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path v-if="!fs" d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /><path v-else d="M7 3v4H3M17 7h-4V3M13 17v-4h4M3 13h4v4" /></svg>
      </button>
    </header>

    <!-- hub mark (crisp DOM over the canvas pool) and strategy labels -->
    <div v-if="geom" class="lf-hubmark" :style="{ left: geom.hub.x + 'px', top: geom.hub.y + 'px', width: geom.hub.r * 0.62 + 'px', height: geom.hub.r * 0.62 + 'px' }"><LquidMark class="h-full w-full" /></div>
    <div v-for="(n, i) in nodes" :key="n.id" class="lf-node" :class="{ lit: n.likely > 0 }" :style="pos(geom?.nodes[i], 0, 14)">
      {{ n.short }}<sup v-if="n.likely">{{ n.likely }}</sup>
    </div>

    <!-- news flows top-down through the center -->
    <div v-if="!portrait" class="lf-feed" aria-live="off">
      <div v-for="f in feed" :key="f.id" :ref="(el) => feedRef(f.id, el)" class="lf-fi" :class="[f.kind, { hang: f.state === 'hang' }]" :style="{ left: feedX + 'px', width: feedW + 'px' }" @click.stop="openEx({ kind: 'news', symbol: f.symbol, side: 'center', headline: f.headline }, $event)">
        <b v-if="f.symbol !== 'MARKET'" class="lf-chip">{{ f.symbol }}</b>
        <svg v-if="f.label !== 'neutral'" viewBox="0 0 12 12" class="lf-dir" :class="f.label"><path :d="f.label === 'bullish' ? 'M6 2l4 6H2z' : 'M6 10L2 4h8z'" /></svg>
        <span>{{ f.headline }}</span>
      </div>
    </div>

    <!-- LEFT: potential buys -->
    <section class="lf-lane" :style="laneStyle('wait')" data-testid="live-waiting" @mouseenter="hold.wait = true" @mouseleave="hold.wait = false" @touchstart.passive="touchHold('wait')">
      <h2>Potential buys <span class="muted">{{ waiting.length || '' }}</span></h2>
      <Transition name="pg" mode="out-in">
        <div :key="wPage.page" class="lf-cards">
          <article v-for="w in wPage.shown" :key="w.key" :data-key="w.key" class="lf-wc" :class="[w.kind, { hit: hits.has(w.key), incoming: incoming.has(w.key), pinned: isPinnedW(w) }]" @click.stop="openEx({ kind: 'stock', symbol: w.symbol, side: 'left' }, $event)">
            <svg viewBox="0 0 32 32" class="lf-ring" :title="`${w.met} of ${w.of} conditions`">
              <circle cx="16" cy="16" r="13" class="bg" />
              <circle cx="16" cy="16" r="13" class="fg" :stroke-dasharray="81.7" :stroke-dashoffset="81.7 * (1 - (w.of ? w.met / w.of : 1))" />
              <circle cx="16" cy="16" r="4" :fill="sleeveColor(w.strategyId)" />
            </svg>
            <div class="lf-wc-id">
              <div><b>{{ w.symbol }}</b><span class="lf-tf">{{ tfLabel(w.tf) }}</span><svg v-if="w.kind !== 'likely'" viewBox="0 0 16 16" class="lf-ok"><path d="M3.5 8.5l3 3 6-7" /></svg></div>
              <span class="muted lf-name">{{ names[w.symbol] || w.short }}<template v-if="names[w.symbol]"> · {{ w.short }}</template></span>
            </div>
            <svg v-if="!portrait" viewBox="0 0 100 28" preserveAspectRatio="none" class="lf-wc-spark">
              <line v-if="w.firstPrice && w.spark.length > 1" x1="0" x2="100" :y1="yOf(w.spark, w.firstPrice)" :y2="yOf(w.spark, w.firstPrice)" class="lvl" />
              <path :d="sparkD(w.spark, 100, 28)" />
            </svg>
            <span v-if="w.price" class="lf-px tabular-nums">{{ w.price.toFixed(2) }}</span>
            <NewsDrop v-if="news[w.symbol]" :d="news[w.symbol]" :arriving="arriving.has(w.symbol)" @open="openEx({ kind: 'stock', symbol: w.symbol, side: 'left' }, $event)" />
          </article>
        </div>
      </Transition>
      <div v-if="wPage.pages > 1" class="lf-dots"><i v-for="k in wPage.pages" :key="k" :class="{ on: k - 1 === wPage.page }" /></div>
    </section>

    <!-- RIGHT: trades we are in -->
    <section class="lf-lane" :style="laneStyle('trades')" data-testid="live-trades" @mouseenter="hold.trades = true" @mouseleave="hold.trades = false" @touchstart.passive="touchHold('trades')">
      <h2>In trades <span class="muted">{{ trades.length || '' }}</span></h2>
      <Transition name="pg" mode="out-in">
        <div :key="tPage.page" class="lf-cards">
          <article v-for="t in tPage.shown" :key="t.key" :data-key="t.key" class="lf-tc" :class="[t.pnlPct > 0 ? 'up' : t.pnlPct < 0 ? 'down' : '', { incoming: incoming.has(t.key) }]" @click.stop="openEx({ kind: 'stock', symbol: t.symbol, side: 'right' }, $event)">
            <div class="flex items-baseline gap-2"><b>{{ t.symbol }}</b><span class="muted text-xs lf-name">{{ names[t.symbol] ? names[t.symbol] + ' · ' : '' }}{{ t.short }}</span><span class="tabular-nums text-xs">{{ t.price.toFixed(2) }}</span><span class="ml-auto tabular-nums" :class="t.pnlPct > 0 ? 'up' : t.pnlPct < 0 ? 'down' : 'muted'">{{ pct(t.pnlPct, 1, true) }}</span></div>
            <svg viewBox="0 0 120 24" preserveAspectRatio="none" class="lf-spark"><path :d="sparkD([...(sparks[t.symbol] || []), t.price], 120, 24)" /></svg>
            <div v-if="t.stop != null" class="lf-hp" title="stop → target"><i :style="{ width: `${hp(t) * 100}%` }" /></div>
            <NewsDrop v-if="news[t.symbol]" :d="news[t.symbol]" :arriving="arriving.has(t.symbol)" @open="openEx({ kind: 'stock', symbol: t.symbol, side: 'right' }, $event)" />
          </article>
          <div v-for="k in emptySlots" :key="'slot' + k" :data-slot="k" class="lf-slot" :class="{ glow: slotGlow && k === 1 }" />
        </div>
      </Transition>
      <div v-if="tPage.pages > 1" class="lf-dots"><i v-for="k in tPage.pages" :key="k" :class="{ on: k - 1 === tPage.page }" /></div>
    </section>

    <!-- narration + invested vs cash (the river is drawn on the canvas below this) -->
    <footer class="lf-foot" :style="footStyle">
      <div class="lf-bar" :title="`in trades ${pct(investedPct, 0)} · cap ${pct(capPct, 0)}`">
        <i class="inv" :style="{ width: `${investedPct * 100}%` }" />
        <i class="res" :style="{ left: `${investedPct * 100}%`, width: `${reservedPct * 100}%` }" />
        <b v-for="k in ticks" :key="k" class="tick" :style="{ left: `${k}%` }" />
        <b class="cap" :style="{ left: `${capPct * 100}%` }" />
      </div>
      <Transition name="lfn" mode="out-in"><p :key="line" class="lf-say">{{ line }}</p></Transition>
    </footer>

    <!-- event pop-ups: real fills only (plus clearly labelled tests); newest first; never cover the lists -->
    <TransitionGroup name="lf-pop" tag="div" class="lf-pops" :style="popsStyle">
      <div v-for="a in alerts.slice(0, portrait ? 1 : 3)" :key="a.id" class="lf-pop" :class="a.kind" @click.stop>
        <div class="flex items-center gap-2">
          <span class="lf-pk">{{ a.kind === 'buy' ? 'Bought' : 'Closed' }}</span><b class="text-lg">{{ a.symbol }}</b>
          <span class="lf-sc"><i :style="{ background: sleeveColor(a.strategyId) }" />{{ a.short }}</span>
          <span v-if="a.test" class="lf-test">TEST</span>
          <button class="ml-auto lf-x" title="Dismiss" @click="dismiss(a.id)">✕</button>
        </div>
        <div v-if="a.kind === 'buy'" class="lf-pg">
          <div><span>Fill</span><b class="tabular-nums">{{ a.price?.toFixed(2) ?? '—' }}</b></div>
          <div><span>Size</span><b class="tabular-nums">{{ a.shares ?? '—' }} sh</b></div>
          <div><span>Stop</span><b class="tabular-nums">{{ a.stop?.toFixed(2) ?? '—' }}</b></div>
        </div>
        <div v-else class="lf-pg">
          <div><span>P&amp;L</span><b class="tabular-nums" :class="(a.pnl ?? 0) >= 0 ? 'up' : 'down'">{{ money(a.pnl) }}</b></div>
          <div><span>Return</span><b class="tabular-nums" :class="(a.pnlPct ?? 0) >= 0 ? 'up' : 'down'">{{ a.pnlPct == null ? '—' : pct(a.pnlPct, 1, true) }}</b></div>
          <div><span>Held</span><b class="tabular-nums">{{ heldLabel(a.heldMs) }}</b></div>
        </div>
        <i class="lf-pbar" :style="{ animationDuration: '30s' }" />
      </div>
      <div v-if="alerts.length > (portrait ? 1 : 3)" key="more" class="lf-pmore">+{{ alerts.length - (portrait ? 1 : 3) }} more</div>
    </TransitionGroup>

    <!-- a card (or headline) expands in place toward the center; tap away or ✕ to return -->
    <div v-if="ex" class="lf-ex" :class="{ open: ex.open }" :style="exStyle" @click.stop>
      <div class="lf-ex-in">
        <div class="flex items-center gap-3">
          <b class="text-2xl">{{ ex.symbol === 'MARKET' ? 'Market' : ex.symbol }}</b>
          <span v-if="names[ex.symbol]" class="muted">{{ names[ex.symbol] }}</span>
          <span v-if="exPrice" class="tabular-nums text-lg">{{ exPrice.toFixed(2) }}</span>
          <span v-if="news[ex.symbol]" class="lf-pdir" :class="news[ex.symbol].dir">{{ news[ex.symbol].dir === 'bull' ? 'Bullish' : 'Bearish' }} news</span>
          <button class="ml-auto lf-x" title="Close" @click="closeEx">✕</button>
        </div>
        <p v-if="ex.headline" class="lf-ex-head">{{ ex.headline }}</p>
        <div v-if="ex.symbol !== 'MARKET'" class="lf-ex-grid">
          <div>
            <svg viewBox="0 0 600 200" preserveAspectRatio="none" class="lf-big">
              <path :d="exSeries.map((x, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, exSeries.length - 1)) * 600).toFixed(1)} ${yIn(exSeries, x, 200).toFixed(1)}`).join(' ')" />
              <g v-for="l in exLines" :key="l.label">
                <line x1="0" x2="600" :y1="yIn(exSeries, l.v, 200)" :y2="yIn(exSeries, l.v, 200)" :class="l.cls" />
                <text x="596" :y="Math.max(12, yIn(exSeries, l.v, 200) - 4)" text-anchor="end" :class="l.cls">{{ l.label }} {{ l.v.toFixed(2) }}</text>
              </g>
            </svg>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <span v-for="w in exRows" :key="w.key" class="lf-sc"><i :style="{ background: sleeveColor(w.strategyId) }" />{{ w.short }} <span class="muted">{{ tfLabel(w.tf) }}</span></span>
              <span v-if="exTrade" class="lf-sc"><i :style="{ background: sleeveColor(exTrade.strategyId) }" />{{ exTrade.short }} <span class="muted">open</span></span>
            </div>
          </div>
          <div class="lf-ex-side">
            <template v-for="r in exBoard" :key="r._id">
              <div class="lbl">{{ shortOf(r.strategyId) }} · {{ r.met ?? '?' }} of {{ r.of ?? '?' }} conditions</div>
              <ul class="lf-check">
                <li class="ok"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg>{{ r.trigger }}</li>
                <li v-for="m in r.missingNow || []" :key="m" class="no"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="4.5" /></svg>{{ m }}</li>
              </ul>
            </template>
            <div v-if="exTrade" class="lbl">Entry {{ exTrade.entry.toFixed(2) }} · <span :class="exTrade.pnlPct >= 0 ? 'up' : 'down'">{{ pct(exTrade.pnlPct, 1, true) }}</span></div>
          </div>
        </div>
        <div class="lbl mt-1">News</div>
        <ul class="lf-plist">
          <li v-for="(h, k) in exNews" :key="k">
            <div class="flex items-center gap-2 text-xs muted">
              <svg v-if="h.label !== 'neutral'" viewBox="0 0 12 12" class="lf-dir" :class="h.label"><path :d="h.label === 'bullish' ? 'M6 2l4 6H2z' : 'M6 10L2 4h8z'" /></svg>
              <span>{{ h.source }}</span><span>·</span><span>{{ stamp(h.publishedAt) }}</span><span class="ml-auto tabular-nums">{{ h.label === 'neutral' ? 'neutral' : (h.score > 0 ? '+' : '') + h.score.toFixed(2) }}</span>
            </div>
            <p>{{ h.headline }}</p>
          </li>
          <li v-if="!exNews.length" class="muted text-sm">No headlines in the last 3 days.</li>
        </ul>
        <p class="text-[11px] muted">News direction comes from the record-only headline scorer (sentiment_dir@1.0.0). Nothing here trades.</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import LquidMark from '../components/LquidMark.vue'
import { lquidApi } from '../api'
import api from '../api/axios'
import { pct } from '../format'
import { sleeveColor } from '../lib/sleeves'
import { LiveEngine, type Geom } from '../lib/live/engine'
import { Drips, type Cue } from '../lib/live/sound'
import { tradeAlerts, heldLabel, type Alert } from '../lib/live/model'
import { added, closeness, cycleOf, deriveNodes, deriveTrades, deriveWaiting, moveOf, newsDrops, pageOf, type Headline, type NewsDrop as ND, type TradeItem, type WaitItem } from '../lib/live/model'

/** Hanging news droplet: color = direction, size = importance, tremble = heat. */
const NewsDrop = defineComponent({
  props: { d: { type: Object as () => ND, required: true }, arriving: Boolean },
  emits: ['open'],
  setup(p, { emit }) {
    return () => {
      const s = 10 + 12 * p.d.importance
      return h('button', {
        class: ['lf-nd', p.d.dir, `heat${p.d.heat}`, { arriving: p.arriving }],
        style: { width: s + 'px', height: s * 1.25 + 'px' },
        title: `${p.d.dir === 'bull' ? 'Bullish' : 'Bearish'} news · tap for headlines`,
        onClick: (e: MouseEvent) => { e.stopPropagation(); emit('open', e) },
      }, [h('svg', { viewBox: '0 0 32 40' }, [h('path', { d: 'M16 39C7.5 39 3 33 3 26.5 3 18 16 1 16 1s13 17 13 25.5C29 33 24.5 39 16 39z' })])])
    }
  },
})

const route = useRoute()
const preview = route.query.preview === '1'
const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const root = ref<HTMLElement>()
const cv = ref<HTMLCanvasElement>()
const prov = shallowRef<any>(null)
const pf = shallowRef<any>(null)
const status = shallowRef<any>(null)
const newsRows = shallowRef<Headline[]>([])
const marketRows = shallowRef<Headline[]>([])
const W = ref(1920), H = ref(1080)
const now = ref(Date.now())
const skew = ref(0)
const hits = reactive(new Set<string>())
const incoming = reactive(new Set<string>())
const arriving = reactive(new Set<string>())
const sparks = reactive<Record<string, number[]>>({})
const hold = reactive({ wait: false, trades: false })
const pages = reactive({ wait: 0, trades: 0 })
const fs = ref(false)
const idleUi = ref(false)
const slotGlow = ref(false)
let engine: LiveEngine | null = null

const portrait = computed(() => H.value > W.value * 1.1)
const waiting = computed<WaitItem[]>(() => deriveWaiting(prov.value, pf.value))
const trades = computed<TradeItem[]>(() => deriveTrades(pf.value))
const nodes = computed(() => deriveNodes(prov.value, pf.value))
const mood = computed(() => (status.value?.market ? { up: !!status.value.market.uptrend } : null))
const moves = computed(() => {
  const m: Record<string, number | null> = {}
  for (const w of waiting.value) m[w.symbol] = moveOf(w.spark)
  for (const t of trades.value) m[t.symbol] = moveOf([...(sparks[t.symbol] || []), t.price])
  return m
})
const news = computed(() => newsDrops(newsRows.value, moves.value, now.value))

/* ---------- layout (auto-fits, never scrolls) ---------- */
const TOP = 52
const riverH = computed(() => (portrait.value ? 40 : 52))
const footH = computed(() => (portrait.value ? 62 : 72))
const stage = computed(() => ({ top: TOP, bottom: H.value - riverH.value - footH.value }))
const S = computed(() => Math.min(1.25, Math.max(0.55, Math.min(W.value / 1920, H.value / 1080) * (portrait.value ? 1.5 : 1))))
const laneW = computed(() => (portrait.value ? W.value * 0.45 : Math.min(420, W.value * 0.22)))
const geom = computed<Geom | null>(() => {
  const w = W.value, st = stage.value, sh = st.bottom - st.top, s = S.value
  const centerH = portrait.value ? sh * 0.55 : sh
  const anchor = { x: w / 2, y: st.top + 46 * s }
  const hub = { x: w / 2, y: st.top + centerH * (portrait.value ? 0.62 : 0.64), r: Math.max(34, 62 * s) }
  const nodeR = portrait.value ? Math.min(w * 0.34, centerH * 0.3) : Math.min(w * 0.17, centerH * 0.33)
  const list = nodes.value
  const ns = list.map((n, i) => {
    const a = ((-36 + (252 * i) / Math.max(1, list.length - 1)) * Math.PI) / 180
    return { x: hub.x + Math.cos(a) * nodeR, y: hub.y + Math.sin(a) * nodeR, lit: n.likely > 0 ? 1 : 0, usage: n.usage }
  })
  const pad = w * 0.025
  return { w, h: H.value, anchor, rMax: Math.max(20, 40 * s), ledge: 70 * s, hub, nodes: ns, river: { x0: pad, x1: w - pad, y: H.value - riverH.value / 2 } }
})
function laneRect(which: 'wait' | 'trades') {
  const w = W.value, st = stage.value, sh = st.bottom - st.top
  if (portrait.value) {
    const top = st.top + sh * 0.57, hgt = sh * 0.43
    return which === 'wait' ? { left: w * 0.03, top, width: laneW.value, height: hgt } : { left: w * 0.52, top, width: laneW.value, height: hgt }
  }
  const top = st.top + 14, height = sh - 14
  return which === 'wait' ? { left: w * 0.025, top, width: laneW.value, height } : { left: w - w * 0.025 - laneW.value, top, width: laneW.value, height }
}
const laneStyle = (k: 'wait' | 'trades') => { const r = laneRect(k); return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' } }
const footStyle = computed(() => ({ top: stage.value.bottom + 'px', height: footH.value + 'px' }))
const pos = (p: any, dx = 0, dy = 0) => (p ? { left: p.x + dx + 'px', top: p.y + dy + 'px' } : { display: 'none' })
const cardH = computed(() => (portrait.value ? 50 : 62))
const capOf = (k: 'wait' | 'trades') => Math.max(1, Math.floor((laneRect(k).height - 52) / (cardH.value + 8)))
const isPinnedW = (w: WaitItem) => w.kind !== 'likely' || closeness(w) >= 1 || (news.value[w.symbol]?.heat ?? 0) >= 2
const wPage = computed(() => pageOf(waiting.value, capOf('wait'), pages.wait, isPinnedW))
const tPage = computed(() => pageOf(trades.value, capOf('trades'), pages.trades, (t) => (news.value[t.symbol]?.heat ?? 0) >= 2))
const emptySlots = computed(() => (trades.value.length ? 0 : Math.min(3, capOf('trades'))))
const tfLabel = (tf: string) => ({ daily: '1D', weekly: '1W', '1h': '1H', '4h': '4H' } as Record<string, string>)[tf] ?? tf

/* ---------- bar, narration ---------- */
const equity = computed(() => pf.value?.equity || 1)
const investedPct = computed(() => Math.min(1, (pf.value?.invested ?? 0) / equity.value))
const reservedPct = computed(() => Math.min(1 - investedPct.value, (pf.value?.reserved ?? 0) / equity.value))
const capPct = computed(() => pf.value?.alloc?.maxDeployedPct ?? 0.8)
const ticks = computed(() => { const step = (pf.value?.alloc?.maxPositionPct ?? 0.05) * 100; const out: number[] = []; for (let k = step; k < 100; k += step) out.push(k); return out })
const clock = computed(() => new Date(now.value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
const stamp = (x: string) => { const d = new Date(x); return d.toDateString() === new Date(now.value).toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) }
const lineIx = ref(0)
const lastSay = ref<string | null>(null)
const lines = computed(() => {
  const out: string[] = []
  if (lastSay.value) out.push(lastSay.value)
  const top = [...nodes.value].sort((a, b) => b.likely - a.likely)[0]
  if (top?.likely) out.push(`${top.short} is watching ${top.likely} ${top.likely === 1 ? 'stock' : 'stocks'}`)
  const ready = waiting.value.filter((w) => w.kind === 'likely' && closeness(w) >= 1).length
  if (ready) out.push(`${ready} ${ready === 1 ? 'stock meets' : 'stocks meet'} every condition right now`)
  const orders = waiting.value.filter((w) => w.kind === 'order').length
  if (orders) out.push(`${orders} ${orders === 1 ? 'order fills' : 'orders fill'} at the next open`)
  const hot = Object.values(news.value).filter((d) => d.heat >= 2 && (waiting.value.some((w) => w.symbol === d.symbol) || trades.value.some((t) => t.symbol === d.symbol)))
  if (hot.length) out.push(`${hot[0].symbol} has ${hot[0].dir === 'bull' ? 'bullish' : 'bearish'} news`)
  out.push(trades.value.length ? `${trades.value.length} open ${trades.value.length === 1 ? 'trade' : 'trades'}` : 'No open trades. All in cash.')
  if (!prov.value?.marketOpen) out.push('Market closed. Tonight’s run settles the list.')
  return out
})
const line = computed(() => lines.value[lineIx.value % Math.max(1, lines.value.length)] ?? '')

/* ---------- sparks ---------- */
async function loadSpark(sym: string) {
  if (sparks[sym]) return
  sparks[sym] = []
  try { sparks[sym] = ((await lquidApi.stock(sym)).data.chart || []).slice(-30).map((b: any) => b.c) } catch { /* flat */ }
}
function sparkD(series: number[] | undefined, w: number, hh: number) {
  const v = (series || []).filter((x) => isFinite(x))
  if (v.length < 2) return `M0 ${hh / 2} L${w} ${hh / 2}`
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1
  return v.map((x, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * w).toFixed(1)} ${(hh - 2 - ((x - lo) / span) * (hh - 4)).toFixed(1)}`).join(' ')
}
const yOf = (series: number[], x: number) => { const lo = Math.min(...series, x), hi = Math.max(...series, x), span = hi - lo || 1; return 26 - ((x - lo) / span) * 24 }
const hp = (t: TradeItem) => { const top = t.target ?? t.entry * 1.1; return Math.max(0, Math.min(1, (t.price - (t.stop ?? 0)) / (top - (t.stop ?? 0) || 1))) }

/* ---------- news feed (top-down through the center) ---------- */
interface FeedItem { id: number; symbol: string; headline: string; label: string; kind: 'stock' | 'market'; y: number; state: 'fall' | 'hang' | 'collapse'; hangLeft: number; el?: HTMLElement | null }
const feed = ref<FeedItem[]>([])
const feedW = computed(() => Math.min(380, (geom.value?.hub.r ?? 60) * 6))
const feedX = computed(() => W.value / 2 - feedW.value / 2)
const feedTop = computed(() => (geom.value ? geom.value.anchor.y + (geom.value.rMax * 2.6) : 160))
const feedBottom = computed(() => (geom.value ? geom.value.hub.y - geom.value.hub.r - 26 : 500))
const feedEls = new Map<number, HTMLElement>()
const feedRef = (id: number, el: any) => { if (el) feedEls.set(id, el as HTMLElement); else feedEls.delete(id) }
let feedId = 0, feedIx = 0, feedSpawn = 0, feedPaused = 0, feedHold = false
const onCards = () => new Set([...wPage.value.shown.map((w) => w.symbol), ...tPage.value.shown.map((t) => t.symbol)])
function feedQueue(): Headline[] {
  const rel = newsRows.value.filter((r) => r.headline && onCards().has(r.symbol)).slice(0, 12)
  const mkt = marketRows.value.filter((r) => r.headline).slice(0, 10)
  const out: Headline[] = []
  for (let k = 0; k < Math.max(rel.length, mkt.length); k++) { if (rel[k]) out.push(rel[k]); if (mkt[k]) out.push(mkt[k]) }
  return out
}
function feedStep(dt: number) {
  if (portrait.value || reduced) return
  const span = feedBottom.value - feedTop.value
  if (span < 80 || feedHold) return
  const speed = span / 13 // ~13 s from top to bottom
  if (feedPaused > 0) feedPaused -= dt
  feedSpawn -= dt
  const q = feedQueue()
  const topY = Math.min(9999, ...feed.value.filter((f) => f.state === 'fall').map((f) => f.y))
  if (feedSpawn <= 0 && feedPaused <= 0 && topY > 120 && q.length && feed.value.length < 4) {
    const h_ = q[feedIx++ % q.length]
    feed.value = [...feed.value, { id: ++feedId, symbol: h_.symbol, headline: h_.headline, label: h_.label, kind: h_.symbol === 'MARKET' ? 'market' : 'stock', y: 0, state: 'fall', hangLeft: 0 }]
    feedSpawn = 4.2
  }
  let changed = false
  for (const f of feed.value) {
    const el = feedEls.get(f.id)
    if (f.state === 'fall') {
      if (feedPaused <= 0) f.y += speed * dt
      // a stock headline about a card on screen hangs mid-way, the feed pauses, then it collapses into the card's droplet
      if (f.kind === 'stock' && f.y > span * 0.42 && !f.hangLeft && news.value[f.symbol]) { f.state = 'hang'; f.hangLeft = 3.5; feedPaused = 3.5; changed = true }
      if (f.y > span) { f.state = 'collapse'; f.hangLeft = -1 }
      if (el) { const a = Math.min(1, f.y / 40, (span - f.y) / 50); el.style.opacity = String(Math.max(0, a) * (f.kind === 'market' ? 0.5 : 0.9)); el.style.transform = `translateY(${feedTop.value + f.y}px)` }
    } else if (f.state === 'hang') {
      f.hangLeft -= dt
      if (f.hangLeft <= 0) { f.state = 'collapse'; changed = true; collapseTo(f, el) }
    }
  }
  const before = feed.value.length
  const keep = feed.value.filter((f) => !(f.state === 'collapse' && f.hangLeft === -1 && (f.y > span || !f.el)))
  if (keep.length !== before || changed) feed.value = keep.filter((f) => !(f.state === 'collapse' && f.hangLeft < -0.5))
}
function collapseTo(f: FeedItem, el?: HTMLElement | null) {
  const card = root.value?.querySelector(`[data-key$="|${CSS.escape(f.symbol)}"]`)
  if (!el || !card || !root.value) { f.hangLeft = -1; return }
  const o = root.value.getBoundingClientRect(), r = card.getBoundingClientRect(), e = el.getBoundingClientRect()
  const tx = r.left - o.left + 14 - (e.left - o.left + e.width / 2), ty = r.bottom - o.top - (e.top - o.top + e.height / 2)
  el.style.transition = 'transform .9s cubic-bezier(.5,0,.2,1), opacity .9s'
  el.style.transform = `translateY(${feedTop.value + f.y}px) translate(${tx}px, ${ty}px) scale(.06)`
  el.style.opacity = '0'
  setTimeout(() => { arriving.add(f.symbol); setTimeout(() => arriving.delete(f.symbol), 1600); f.hangLeft = -1; feed.value = feed.value.filter((x) => x.id !== f.id) }, 900)
}
let feedRaf = 0, feedLast = 0
function feedLoop(t: number) { feedRaf = requestAnimationFrame(feedLoop); const dt = Math.min(0.1, (t - (feedLast || t)) / 1000); feedLast = t; feedStep(dt) }

/* ---------- sound + pop-ups ---------- */
const drips = new Drips(reduced)
const snd = reactive({ on: drips.on, vol: drips.vol, chosen: drips.chosen })
const sndOpen = ref(false)
function soundSet(on: boolean) { drips.set(on); Object.assign(snd, { on: drips.on, vol: drips.vol, chosen: true }); if (on) setTimeout(() => drips.play('confirm'), 60) }
function soundVol(v: number) { drips.set(drips.on, v); snd.vol = v }
const unlockOnce = () => drips.unlock() // a remembered "on" still needs one tap after reload (browser rule)
const alerts = ref<Alert[]>([])
const alertTimers = new Map<string, any>()
function pushAlert(a: Alert) {
  if (alerts.value.some((x) => x.id === a.id)) return
  alerts.value = [a, ...alerts.value]
  drips.play(a.kind === 'buy' ? 'buy' : a.kind)
  arm(a.id, 30000)
}
// while a card is expanded (and covers the pop-ups) their 30 s clock waits
function arm(id: string, ms: number) { clearTimeout(alertTimers.get(id)); alertTimers.set(id, setTimeout(() => (ex.value ? arm(id, 5000) : dismiss(id)), ms)) }
function dismiss(id: string) { clearTimeout(alertTimers.get(id)); alertTimers.delete(id); alerts.value = alerts.value.filter((x) => x.id !== id) }
const money = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: 0 })}`)
const popsStyle = computed(() => {
  if (portrait.value) return { left: '10px', right: '10px', bottom: '56px' }
  const pad = W.value * 0.025, lw = laneW.value, w = Math.min(380, W.value - 2 * (pad + lw + 40))
  return { left: (W.value - w) / 2 + 'px', width: w + 'px', top: TOP + 8 + 'px' }
})
const tests = [
  { id: 'buy', label: 'Bought' }, { id: 'win', label: 'Closed +' }, { id: 'loss', label: 'Closed −' },
  { id: 'newsBull', label: 'Bullish news' }, { id: 'newsBear', label: 'Bearish news' }, { id: 'confirm', label: 'Confirmed' },
] as const
let testN = 0
function runTest(id: string) {
  drips.unlock()
  if (id === 'newsBull' || id === 'newsBear' || id === 'confirm') { drips.play(id as Cue); return }
  const w = waiting.value.find((x) => x.price) // real symbol and price for realism; values are labelled TEST
  const px = w?.price ?? 100, sym = w?.symbol ?? 'TEST'
  const base = { symbol: sym, strategyId: w?.strategyId ?? '', short: w?.short ?? 'Strategy', at: Date.now(), shares: 40, entry: px, test: true }
  if (id === 'buy') pushAlert({ ...base, id: `test${++testN}`, kind: 'buy', price: px, stop: +(px * 0.93).toFixed(2) })
  else { const out = id === 'win' ? px * 1.062 : px * 0.955; pushAlert({ ...base, id: `test${++testN}`, kind: id as 'win' | 'loss', price: out, stop: null, pnl: (out - px) * 40, pnlPct: out / px - 1, heldMs: (id === 'win' ? 4.2 : 1.6) * 86400000 }) }
}
let prevOpenRaw: any[] | null = null, prevConfirmed: Set<string> | null = null, prevNewsKeys: Set<string> | null = null

/* ---------- in-place expansion ---------- */
const names = ref<Record<string, string>>({})
const bigCharts = reactive<Record<string, number[]>>({})
const ex = ref<{ kind: 'stock' | 'news'; symbol: string; side: string; headline?: string; from: { left: number; top: number; width: number; height: number }; open: boolean } | null>(null)
let exTimer: any
const shortOf = (id: string) => pf.value?.sleeves?.find((x: any) => x.id === id)?.short ?? id
function openEx(o: { kind: 'stock' | 'news'; symbol: string; side: string; headline?: string }, e: MouseEvent) {
  const el = (e.currentTarget as HTMLElement) ?? null
  const r0 = root.value!.getBoundingClientRect(), r = el?.getBoundingClientRect() ?? { left: W.value / 2, top: H.value / 2, width: 10, height: 10 } as DOMRect
  ex.value = { ...o, from: { left: r.left - r0.left, top: r.top - r0.top, width: r.width, height: r.height }, open: false }
  requestAnimationFrame(() => requestAnimationFrame(() => { if (ex.value) ex.value.open = true }))
  feedHold = true
  if (o.symbol !== 'MARKET' && !bigCharts[o.symbol]) lquidApi.stock(o.symbol).then((x) => (bigCharts[o.symbol] = (x.data.chart || []).slice(-90).map((b: any) => b.c))).catch(() => {})
  clearTimeout(exTimer); exTimer = setTimeout(closeEx, 120000) // an unattended screen never stays frozen
}
function closeEx() { clearTimeout(exTimer); if (!ex.value) return; ex.value.open = false; setTimeout(() => { ex.value = null; feedHold = false }, 420) }
const exStyle = computed(() => {
  const e = ex.value
  if (!e) return {}
  if (!e.open) return { left: e.from.left + 'px', top: e.from.top + 'px', width: e.from.width + 'px', height: e.from.height + 'px' }
  if (portrait.value) return { left: '10px', top: TOP + 8 + 'px', width: W.value - 20 + 'px', height: H.value - TOP - 18 + 'px' }
  const pad = W.value * 0.025, lw = laneW.value
  const left = e.side === 'right' ? pad + lw + 24 : e.side === 'left' ? pad + 0 : pad + lw + 24
  const width = e.side === 'center' ? W.value - 2 * (pad + lw + 24) : W.value - 2 * pad - lw - 24
  return { left: left + 'px', top: TOP + 14 + 'px', width: width + 'px', height: stage.value.bottom - TOP - 14 + 'px' }
})
const exRows = computed(() => (ex.value ? waiting.value.filter((w) => w.symbol === ex.value!.symbol) : []))
const exTrade = computed(() => (ex.value ? trades.value.find((t) => t.symbol === ex.value!.symbol) ?? null : null))
const exBoard = computed(() => (ex.value ? (prov.value?.board || []).filter((r: any) => r.symbol === ex.value!.symbol && (r.status === 'likely' || r.status === 'confirmed')) : []))
const exPrice = computed(() => exTrade.value?.price ?? exRows.value[0]?.price ?? null)
const exSeries = computed(() => { const sym = ex.value?.symbol ?? ''; const b = bigCharts[sym] || exRows.value[0]?.spark || []; return exPrice.value ? [...b, exPrice.value] : b })
const exLines = computed(() => {
  const out: { label: string; v: number; cls: string }[] = []
  const w = exRows.value[0]
  if (w?.firstPrice) out.push({ label: 'flagged at', v: w.firstPrice, cls: 'l-flag' })
  const t = exTrade.value
  if (t) { out.push({ label: 'entry', v: t.entry, cls: 'l-entry' }); if (t.stop) out.push({ label: 'stop', v: t.stop, cls: 'l-stop' }); if (t.target) out.push({ label: 'target', v: t.target, cls: 'l-flag' }) }
  return out
})
const exNews = computed(() => { const sym = ex.value?.symbol; if (!sym) return []; return sym === 'MARKET' ? marketRows.value.slice(0, 8) : newsRows.value.filter((r) => r.symbol === sym).slice(0, 8) })
const yIn = (series: number[], x: number, hh: number) => { const v = [...series, ...exLines.value.map((l) => l.v)]; const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1; return hh - 2 - ((x - lo) / span) * (hh - 4) }
const SMALL = new Set(['of', 'and', 'the', 'for', '&'])
function niceName(x: string) {
  let t = x.replace(/\s*\/[A-Z]{2,3}\/?\s*$/, '').replace(/\s+/g, ' ').trim()
  if (t === t.toUpperCase()) t = t.toLowerCase().split(' ').map((w, i) => (i && SMALL.has(w) ? w : w.length <= 3 && !/[aeiou]/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ')
  return t
}
const decode = (x: string) => { const t = document.createElement('textarea'); t.innerHTML = x; return t.value }

/* ---------- motion ---------- */
function rel(el: Element | null | undefined, fy = 0.5) {
  if (!el || !root.value) return null
  const r = el.getBoundingClientRect(), o = root.value.getBoundingClientRect()
  return { x: r.left - o.left + 18, y: r.top - o.top + r.height * fy }
}
const cardEl = (key: string) => root.value?.querySelector(`[data-key="${CSS.escape(key)}"]`) ?? null
function splashInto(keys: string[]) {
  if (!engine) return
  const targets = keys.map((k) => ({ key: k, ...(rel(cardEl(k)) ?? { x: -99, y: -99 }) })).filter((t) => t.x > 0)
  targets.forEach((t) => incoming.add(t.key))
  engine.release(targets, (k) => { incoming.delete(k); hits.add(k); setTimeout(() => hits.delete(k), 1400) }, () => {})
  if (keys.length) lastSay.value = `${keys.length} new since the last check`
}
function tradesLanding() {
  const r = laneRect('trades')
  const first = root.value?.querySelector('[data-testid=live-trades] .lf-tc, [data-testid=live-trades] .lf-slot')
  return rel(first, 0.5) ?? { x: r.left + 18, y: r.top + 60 }
}
function riverTrade(key: string, from: { x: number; y: number } | null) {
  if (!engine) return
  const r = laneRect('wait')
  incoming.add(key)
  engine.riverDrip(from ?? { x: r.left + r.width / 2, y: r.top + r.height - 20 }, tradesLanding(), () => { incoming.delete(key) })
}

/* ---------- data ---------- */
let prevWait = new Set<string>(), prevOpen = new Set<string>()
let lastChecked: string | null = null, ripeSince = 0, first = true
async function load() {
  const [a, b] = await Promise.allSettled([lquidApi.provisional(), lquidApi.portfolio()])
  const p = a.status === 'fulfilled' ? a.value.data : prov.value
  const q = b.status === 'fulfilled' ? b.value.data : pf.value
  if (p?.now) skew.value = Date.parse(p.now) - Date.now()
  const before = new Map<string, { x: number; y: number }>()
  for (const w of wPage.value.shown) { const r = rel(cardEl(w.key)); if (r) before.set(w.key, r) }
  const checkChanged = !first && p?.lastCheckedAt && p.lastCheckedAt !== lastChecked
  prov.value = p; pf.value = q
  const nowWait = deriveWaiting(p, q), nowOpen = deriveTrades(q)
  for (const t of nowOpen) loadSpark(t.symbol)
  if (!first) {
    await new Promise((r) => requestAnimationFrame(r))
    for (const k of added(prevOpen, nowOpen)) { riverTrade(k, before.get(k) ?? null); lastSay.value = `${k.split('|')[1]} moved into a trade` }
    if (checkChanged) { splashInto(added(prevWait, nowWait)); ripeSince = 0 }
  }
  if (b.status === 'fulfilled') {
    for (const a of tradeAlerts(prevOpenRaw, q?.open || [], q?.activity || [], shortOf)) pushAlert(a)
    prevOpenRaw = q?.open || []
  }
  const conf = new Set(nowWait.filter((w) => w.kind === 'confirmed').map((w) => w.key))
  if (prevConfirmed && [...conf].some((k) => !prevConfirmed!.has(k))) drips.play('confirm')
  prevConfirmed = conf
  prevWait = new Set(nowWait.map((w) => w.key)); prevOpen = new Set(nowOpen.map((t) => t.key))
  lastChecked = p?.lastCheckedAt ?? null
  first = false
}
async function loadSlow() {
  const syms = [...new Set([...waiting.value.map((w) => w.symbol), ...trades.value.map((t) => t.symbol)])]
  const [n, s] = await Promise.allSettled([api.get('/lquid/news/live', { params: { symbols: syms.join(','), hours: 72 } }), lquidApi.status()])
  if (n.status === 'fulfilled') { const fix = (r: Headline) => ({ ...r, headline: decode(r.headline || '') }); newsRows.value = (n.value.data.stocks || []).map(fix); marketRows.value = (n.value.data.market || []).map(fix); names.value = Object.fromEntries(Object.entries(n.value.data.names || {}).map(([k, v]) => [k, niceName(String(v))]))
    const strong = Object.values(news.value).filter((d) => d.heat >= 2)
    const keys = new Set(strong.map((d) => `${d.symbol}|${d.dir}|${d.items[0]?.publishedAt}`))
    if (prevNewsKeys) { const fresh = strong.filter((d) => !prevNewsKeys!.has(`${d.symbol}|${d.dir}|${d.items[0]?.publishedAt}`)); if (fresh.length) drips.play(fresh.some((d) => d.dir === 'bear') ? 'newsBear' : 'newsBull') }
    prevNewsKeys = keys
  }
  if (s.status === 'fulfilled') status.value = s.value.data
}

/* ---------- clocks ---------- */
let pollTimer: any, slowTimer: any, tickTimer: any, sayTimer: any, pageTimer: any
const touchUntil = { wait: 0, trades: 0 }
const touchHold = (k: 'wait' | 'trades') => { touchUntil[k] = Date.now() + 30000 }
let pv0 = performance.now(), pvSplash = false, pvRiver = false
function tick() {
  now.value = Date.now() + skew.value
  if (!engine || !prov.value) return
  if (preview) {
    const t = ((performance.now() - pv0) / 1000) % 30
    engine.setFill(t < 18.5 ? Math.min(1, t / 18) : (t - 18.5) / 30, t >= 18 && t < 18.5)
    if (t >= 18.5 && !pvSplash) { pvSplash = true; splashInto(wPage.value.shown.slice(0, 4).map((w) => w.key)) }
    if (t >= 22.5 && !pvRiver) {
      pvRiver = true
      const w = wPage.value.shown[0]
      if (w && engine) {
        lastSay.value = `${w.symbol} shows how a fill would travel (preview)`
        engine.riverDrip(rel(cardEl(w.key)) ?? { x: 100, y: 300 }, tradesLanding(), () => { slotGlow.value = true; setTimeout(() => (slotGlow.value = false), 1500) })
      }
    }
    if (t < 1) { pvSplash = false; pvRiver = false }
    return
  }
  const c = cycleOf(prov.value, now.value)
  const ripe = c.frac >= 1
  engine.setFill(c.frac, ripe)
  if (ripe && !engine.busy) {
    ripeSince ||= now.value
    if (c.mode === 'idle' || now.value - ripeSince > 6 * 60e3) { engine.release([], () => {}, () => {}); ripeSince = 0 }
  } else if (!ripe) ripeSince = 0
}
function turnPages() {
  const t = Date.now()
  if (!hold.wait && t > touchUntil.wait && wPage.value.pages > 1) pages.wait++
  if (!hold.trades && t > touchUntil.trades && tPage.value.pages > 1) pages.trades++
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
async function toggleFs() { if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); else await root.value?.requestFullscreen?.().catch(() => {}) }
const onFs = () => { fs.value = !!document.fullscreenElement; measure() }
async function keepAwake() { try { wake = await (navigator as any).wakeLock?.request('screen') } catch { wake = null } }
function onVis() {
  if (document.hidden) { engine?.stop(); cancelAnimationFrame(feedRaf); clearTimeout(pollTimer) }
  else { engine?.start(); feedLast = 0; feedRaf = requestAnimationFrame(feedLoop); load().catch(() => {}).finally(schedule); keepAwake() }
}

onMounted(async () => {
  window.addEventListener('pointerdown', unlockOnce, { passive: true })
  engine = new LiveEngine(cv.value!, reduced)
  ro = new ResizeObserver(measure); ro.observe(root.value!)
  measure()
  await load().catch(() => {})
  await loadSlow().catch(() => {})
  measure()
  engine.start()
  feedRaf = requestAnimationFrame(feedLoop)
  schedule()
  slowTimer = setInterval(() => { if (!document.hidden) loadSlow().catch(() => {}) }, 5 * 60e3)
  tickTimer = setInterval(tick, 250)
  pageTimer = setInterval(turnPages, 15000)
  sayTimer = setInterval(() => { lineIx.value++; if (lineIx.value % 3 === 0) lastSay.value = null }, 9000)
  document.addEventListener('visibilitychange', onVis)
  document.addEventListener('fullscreenchange', onFs)
  keepAwake(); poke()
})
onBeforeUnmount(() => {
  engine?.stop(); ro?.disconnect(); cancelAnimationFrame(feedRaf)
  for (const t of [pollTimer, exTimer, idleTimer]) clearTimeout(t)
  for (const t of alertTimers.values()) clearTimeout(t)
  window.removeEventListener('pointerdown', unlockOnce)
  for (const t of [slowTimer, tickTimer, sayTimer, pageTimer]) clearInterval(t)
  document.removeEventListener('visibilitychange', onVis)
  document.removeEventListener('fullscreenchange', onFs)
  wake?.release?.().catch?.(() => {})
})
</script>

<style scoped>
.lf { position: fixed; inset: 0; overflow: hidden; color: #EDF5EF; user-select: none;
  background: radial-gradient(ellipse 55% 55% at 50% 52%, rgba(22,138,60,0.07), transparent 62%), radial-gradient(ellipse 120% 80% at 50% 110%, rgba(0,0,0,0.4), transparent 55%), #07110A; }
.lf.idleUi { cursor: none; }
.lf-canvas { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
.lf-top { position: absolute; top: 0; left: 0; right: 0; height: 52px; display: flex; align-items: center; gap: 14px; padding: 0 24px; z-index: 10; border-bottom: 1px solid rgba(28,51,36,0.7); transition: opacity .8s; }
.idleUi .lf-top { opacity: 0.45; }
.lf-brand { display: flex; align-items: center; gap: 8px; font-weight: 600; letter-spacing: -0.02em; }
.lf-live { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; }
.lf-live i { width: 6px; height: 6px; border-radius: 50%; background: #3ED67A; box-shadow: 0 0 8px #3ED67A; animation: lfpulse 2.4s ease-in-out infinite; }
.lf-mood { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: #8FA396; }
.lf-mood svg { width: 10px; height: 10px; } .lf-mood svg.up { fill: #3ED67A; } .lf-mood svg.down { fill: #E8A0A8; }
.lf-tag { font-size: 11px; color: #8FA396; border: 1px solid #1C3324; border-radius: 999px; padding: 2px 8px; white-space: nowrap; }
.lf-clock { font-size: 13px; color: #8FA396; }
.lf-fs { width: 30px; height: 30px; display: grid; place-items: center; color: #8FA396; border-radius: 8px; }
.lf-fs:hover { color: #EDF5EF; background: rgba(255,255,255,.05); }
.lf-fs svg { width: 18px; height: 18px; }
.idleUi .lf-fs { opacity: 0; }
.portrait .lf-top { gap: 10px; padding: 0 14px; }
.portrait .lf-live, .portrait .lf-clock, .portrait .lf-mood { display: none; }
.portrait .lf-tag { font-size: 10px; padding: 1px 6px; }
.lf-hubmark { position: absolute; transform: translate(-50%, -50%); z-index: 2; opacity: .85; pointer-events: none; }
.lf-node { position: absolute; transform: translateX(-50%); font-size: 11px; font-weight: 550; letter-spacing: .02em; color: #8FA396; white-space: nowrap; pointer-events: none; z-index: 2; }
.lf-node.lit { color: #EDF5EF; }
.lf-node sup { margin-left: 3px; font-size: 9px; color: #3ED67A; font-weight: 700; }
.lf-feed { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
.lf-fi { position: absolute; top: 0; display: flex; align-items: flex-start; gap: 7px; font-size: 13px; line-height: 1.35; color: #C9D6CD; opacity: 0; will-change: transform; }
.lf-fi.market { color: #8FA396; font-size: 12px; }
.lf-fi span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.lf-fi.hang { color: #EDF5EF; }
.lf-fi.hang .lf-chip { box-shadow: 0 0 0 1px rgba(62,214,122,.6), 0 0 14px rgba(62,214,122,.35); }
.lf-chip { flex: none; font-size: 10px; font-weight: 700; letter-spacing: .05em; padding: 2px 6px; border-radius: 6px; background: rgba(255,255,255,.07); color: #EDF5EF; transition: box-shadow .5s; }
.lf-dir { flex: none; width: 9px; height: 9px; margin-top: 4px; } .lf-dir.bullish { fill: #3ED67A; } .lf-dir.bearish { fill: #E8A0A8; }
.lf-lane { position: absolute; z-index: 3; display: flex; flex-direction: column; }
.lf-lane h2 { font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; margin-bottom: 12px; }
.lf-cards { display: flex; flex-direction: column; gap: 8px; }
.lf-wc, .lf-tc { position: relative; height: 62px; background: rgba(16,31,21,.82); border: 1px solid #1C3324; border-radius: 14px; transition: opacity .6s, box-shadow .6s, border-color .6s; }
.portrait .lf-wc, .portrait .lf-tc { height: 50px; border-radius: 12px; }
.lf-wc { display: flex; align-items: center; gap: 10px; padding: 0 12px; }
.lf-wc.pinned { border-color: rgba(62,214,122,.28); }
.lf-wc.incoming, .lf-tc.incoming { opacity: .2; }
.lf-wc.hit { box-shadow: 0 0 0 1px rgba(62,214,122,.65), 0 0 22px rgba(31,166,78,.35); animation: lfhit 1.1s cubic-bezier(.2,.8,.2,1); }
.lf-ring { width: 30px; height: 30px; flex: none; transform: rotate(-90deg); }
.lf-ring .bg { fill: none; stroke: rgba(255,255,255,.08); stroke-width: 2.5; }
.lf-ring .fg { fill: none; stroke: rgba(237,245,239,.75); stroke-width: 2.5; stroke-linecap: round; transition: stroke-dashoffset 1s; }
.lf-wc.order .lf-ring .fg, .lf-wc.confirmed .lf-ring .fg { stroke: #3ED67A; }
.lf-wc-id { min-width: 0; flex: 1; line-height: 1.2; }
.lf-wc-id b { font-size: 14px; }
.lf-wc-id .muted { font-size: 11px; }
.lf-tf { margin-left: 6px; font-size: 9px; font-weight: 700; letter-spacing: .06em; padding: 1px 4px; border-radius: 4px; background: rgba(255,255,255,.06); color: #8FA396; vertical-align: 2px; }
.lf-ok { display: inline; width: 12px; height: 12px; margin-left: 4px; fill: none; stroke: #3ED67A; stroke-width: 2; vertical-align: -1px; }
.lf-wc-spark { width: 96px; height: 28px; flex: none; }
.lf-wc-spark path { fill: none; stroke: rgba(237,245,239,.6); stroke-width: 1.3; vector-effect: non-scaling-stroke; }
.lf-wc-spark .lvl { stroke: rgba(62,214,122,.45); stroke-dasharray: 3 3; stroke-width: 1; vector-effect: non-scaling-stroke; }
.lf-tc { padding: 9px 12px 8px; font-size: 13px; box-shadow: inset 3px 0 0 #2A4632; }
.lf-tc.up { box-shadow: inset 3px 0 0 #168A3C; } .lf-tc.down { box-shadow: inset 3px 0 0 #D98990; }
.lf-tc .up { color: #3ED67A; } .lf-tc .down { color: #FDA4AF; }
.lf-spark { width: 100%; height: 22px; margin-top: 3px; }
.lf-spark path { fill: none; stroke: rgba(237,245,239,.55); stroke-width: 1.4; vector-effect: non-scaling-stroke; }
.lf-tc.up .lf-spark path { stroke: #3ED67A; } .lf-tc.down .lf-spark path { stroke: #D98990; }
.lf-hp { margin-top: 2px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.08); overflow: hidden; }
.lf-hp i { display: block; height: 100%; background: rgba(237,245,239,.5); }
.lf-slot { height: 62px; border: 1px dashed rgba(28,51,36,.95); border-radius: 14px; transition: box-shadow .6s, border-color .6s; }
.portrait .lf-slot { height: 50px; }
.lf-slot.glow { border-color: rgba(62,214,122,.6); box-shadow: 0 0 18px rgba(31,166,78,.3); }
.lf-dots { display: flex; gap: 5px; justify-content: center; margin-top: 10px; }
.lf-dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(255,255,255,.15); transition: background .6s; }
.lf-dots i.on { background: rgba(237,245,239,.7); }
:deep(.lf-nd) { position: absolute; left: 12px; bottom: 0; transform: translateY(78%); transform-origin: 50% 0; z-index: 4; padding: 0; cursor: pointer; }
:deep(.lf-nd svg) { width: 100%; height: 100%; overflow: visible; }
:deep(.lf-nd.bull path) { fill: #2FBF68; filter: drop-shadow(0 0 4px rgba(47,191,104,.55)); }
:deep(.lf-nd.bear path) { fill: #D9707E; filter: drop-shadow(0 0 4px rgba(217,112,126,.5)); }
:deep(.lf-nd.heat1) { animation: lfsway 3.2s ease-in-out infinite; }
:deep(.lf-nd.heat2) { animation: lfshake 0.9s ease-in-out infinite; --amp: 5deg; }
:deep(.lf-nd.heat3) { animation: lfshake 0.45s ease-in-out infinite; --amp: 9deg; }
:deep(.lf-nd.arriving) { animation: lfarrive 1.2s cubic-bezier(.2,.9,.3,1.4); }
.lf-foot { position: absolute; left: 0; right: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; z-index: 2; }
.lf-bar { position: relative; width: min(560px, 60vw); height: 8px; border-radius: 999px; background: #14261A; box-shadow: inset 0 1px 2px rgba(0,0,0,.4); overflow: hidden; }
.lf-bar .inv { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #0B5C28, #168A3C); transition: width 1.2s; }
.lf-bar .res { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(135deg, rgba(62,214,122,.35) 0 3px, transparent 3px 6px); transition: all 1.2s; }
.lf-bar .tick { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(7,17,10,.7); }
.lf-bar .cap { position: absolute; top: -2px; bottom: -2px; width: 2px; background: rgba(237,245,239,.35); }
.lf-say { font-size: 15px; color: #8FA396; letter-spacing: .01em; text-align: center; padding: 0 16px; }
.portrait .lf-say { font-size: 13px; }
.portrait .lf-enable { display: none; }
.portrait .lf-snd { right: -40px; }
.lf-enable { white-space: nowrap; font-size: 12px; padding: 4px 10px; border-radius: 999px; color: #3ED67A; background: rgba(62,214,122,.08); border: 1px solid rgba(62,214,122,.25); }
.lf-sndw { position: relative; }
.lf-fs.on { color: #3ED67A; }
.lf-snd { position: absolute; right: 0; top: 38px; z-index: 12; width: 250px; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 14px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 40px rgba(0,0,0,.5); font-size: 13px; }
.lf-snd input[type=range] { flex: 1; accent-color: #3ED67A; }
.lf-snd input[type=checkbox] { accent-color: #3ED67A; }
.lf-tb { font-size: 11px; padding: 3px 8px; border-radius: 8px; background: rgba(255,255,255,.05); color: #C9D6CD; } .lf-tb:hover { background: rgba(255,255,255,.1); }
.lf-pops { position: absolute; z-index: 8; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
.lf-pop { pointer-events: auto; position: relative; overflow: hidden; padding: 12px 14px 14px; border-radius: 14px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 44px rgba(0,0,0,.5); display: flex; flex-direction: column; gap: 8px; }
.lf-pop.win { border-color: rgba(62,214,122,.35); } .lf-pop.loss { border-color: rgba(253,164,175,.3); }
.lf-pk { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #8FA396; }
.lf-test { font-size: 10px; font-weight: 700; letter-spacing: .1em; padding: 1px 6px; border-radius: 5px; color: #FCD34D; background: rgba(245,158,11,.12); }
.lf-pg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.lf-pg div { display: flex; flex-direction: column; } .lf-pg span { font-size: 11px; color: #8FA396; }
.lf-pbar { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: rgba(62,214,122,.45); transform-origin: left; animation: lf-pbar linear forwards; }
@keyframes lf-pbar { to { transform: scaleX(0); } }
.lf-pmore { pointer-events: none; text-align: center; font-size: 12px; color: #8FA396; }
.lf-pop-enter-active, .lf-pop-leave-active { transition: transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s; }
.lf-pop-leave-active { pointer-events: none; }
.lf-pop-enter-from { transform: translateY(-14px) scale(.96); opacity: 0; } .lf-pop-leave-to { opacity: 0; transform: scale(.96); }
@media (prefers-reduced-motion: reduce) { .lf-pbar { animation: none; } .lf-pop-enter-active, .lf-pop-leave-active { transition: opacity .2s; } }
.lf-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; max-width: 100%; }
.lf-px { font-size: 13px; color: #EDF5EF; width: 62px; text-align: right; flex: none; }
.lf-wc, .lf-tc { cursor: pointer; }
.lf-fi { pointer-events: auto; cursor: pointer; }
.lf-ex { position: absolute; z-index: 9; border-radius: 18px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 24px 70px rgba(0,0,0,.55); overflow: hidden; transition: left .45s cubic-bezier(.2,.8,.2,1), top .45s cubic-bezier(.2,.8,.2,1), width .45s cubic-bezier(.2,.8,.2,1), height .45s cubic-bezier(.2,.8,.2,1), opacity .3s; opacity: .6; user-select: text; }
.lf-ex.open { opacity: 1; }
.lf-ex-in { padding: 18px 22px; display: flex; flex-direction: column; gap: 12px; height: 100%; opacity: 0; transition: opacity .3s .15s; overflow: hidden; }
.lf-ex.open .lf-ex-in { opacity: 1; }
.lf-x { width: 32px; height: 32px; border-radius: 10px; color: #8FA396; } .lf-x:hover { background: rgba(255,255,255,.06); color: #EDF5EF; }
.lf-ex-head { font-size: 18px; line-height: 1.35; }
.lf-ex-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 18px; }
.portrait .lf-ex-grid { grid-template-columns: 1fr; }
.lf-big { width: 100%; height: 200px; background: rgba(255,255,255,.02); border-radius: 10px; }
.lf-big path { fill: none; stroke: rgba(237,245,239,.75); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.lf-big line { stroke-width: 1; stroke-dasharray: 4 4; vector-effect: non-scaling-stroke; }
.lf-big text { font-size: 11px; }
.lf-big .l-flag { stroke: rgba(62,214,122,.6); fill: rgba(62,214,122,.8); }
.lf-big .l-entry { stroke: rgba(237,245,239,.5); fill: rgba(237,245,239,.7); }
.lf-big .l-stop { stroke: rgba(232,160,168,.55); fill: rgba(232,160,168,.8); }
.lf-sc { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; padding: 3px 9px; border-radius: 999px; background: rgba(255,255,255,.05); }
.lf-sc i { width: 7px; height: 7px; border-radius: 50%; }
.lf-ex-side { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.lbl { font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: #8FA396; }
.lf-check li { display: flex; gap: 7px; align-items: flex-start; line-height: 1.35; margin: 3px 0; }
.lf-check svg { width: 14px; height: 14px; flex: none; margin-top: 2px; fill: none; stroke-width: 1.8; stroke-linecap: round; }
.lf-check .ok svg { stroke: #3ED67A; } .lf-check .no svg { stroke: #8FA396; } .lf-check .no { color: #8FA396; }
.up { color: #3ED67A; } .down { color: #FDA4AF; }
.lf-panel { position: absolute; z-index: 8; max-height: 420px; overflow: hidden; display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 16px; background: rgba(12,24,16,.97); border: 1px solid #1C3324; box-shadow: 0 20px 60px rgba(0,0,0,.5); user-select: text; }
.lf-pdir { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,.06); }
.lf-pdir.bull { color: #3ED67A; } .lf-pdir.bear { color: #F0A3AE; }
.lf-pchart { width: 100%; height: 60px; } .lf-pchart path { fill: none; stroke: rgba(237,245,239,.6); stroke-width: 1.4; vector-effect: non-scaling-stroke; }
.lf-plist { overflow: hidden; display: flex; flex-direction: column; gap: 8px; }
.lf-plist p { font-size: 13px; line-height: 1.35; margin-top: 2px; }
.muted { color: #8FA396; }
.pg-enter-active, .pg-leave-active { transition: opacity .7s, transform .7s cubic-bezier(.3,.7,.2,1); }
.pg-enter-from { opacity: 0; transform: translateY(24px); } .pg-leave-to { opacity: 0; transform: translateY(-24px); }
.pl-enter-active, .pl-leave-active, .pr-enter-active, .pr-leave-active { transition: opacity .35s, transform .45s cubic-bezier(.2,.8,.2,1); }
.pl-enter-from, .pl-leave-to { opacity: 0; transform: translateX(-30px); } .pr-enter-from, .pr-leave-to { opacity: 0; transform: translateX(30px); }
.lfn-enter-active, .lfn-leave-active { transition: opacity .7s; } .lfn-enter-from, .lfn-leave-to { opacity: 0; }
@keyframes lfhit { 0% { transform: scale(1); } 25% { transform: scale(1.025); } 100% { transform: scale(1); } }
@keyframes lfpulse { 50% { opacity: .35; } }
@keyframes lfsway { 0%, 100% { transform: translateY(78%) rotate(-3deg); } 50% { transform: translateY(78%) rotate(3deg); } }
@keyframes lfshake { 0%, 100% { transform: translateY(78%) rotate(0); } 25% { transform: translateY(78%) rotate(var(--amp)); } 75% { transform: translateY(78%) rotate(calc(-1 * var(--amp))); } }
@keyframes lfarrive { 0% { transform: translateY(40%) scale(.2); } 70% { transform: translateY(85%) scale(1.15, .9); } 100% { transform: translateY(78%) scale(1); } }
@media (prefers-reduced-motion: reduce) { .lf-live i, .lf-wc.hit, :deep(.lf-nd) { animation: none !important; } .pg-enter-active, .pg-leave-active { transition: opacity .4s; } }
</style>
