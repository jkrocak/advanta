<template>
  <div class="fl space-y-3" data-testid="flow-view">
    <template v-if="!inPanel">
      <div>
        <h1 class="text-xl font-semibold tracking-tight">Flow</h1>
        <p class="muted text-sm">Order blocks and money flow across the sectors and 37 leading stocks today, from 5-minute bars. Read-only.</p>
      </div>
      <MarketTabs />
    </template>

    <!-- header strip, row 1 -->
    <div class="fl-top">
      <span class="fl-ro" data-testid="flow-readonly">{{ READ_ONLY_PILL }}</span>
      <span v-if="o?.enabled" class="fl-src" :class="{ stale: o?.stale }" data-testid="flow-source">{{ sourceText }}</span>
      <div class="fl-mode" role="group" aria-label="Move measured">
        <button type="button" :class="{ on: mode === 'open' }" :aria-pressed="mode === 'open'" data-testid="flow-mode-open" @click="setMode('open')">Since 9:30 open</button>
        <button type="button" :class="{ on: mode === 'prior' }" :aria-pressed="mode === 'prior'" data-testid="flow-mode-prior" @click="setMode('prior')">Since prior close</button>
      </div>
      <button type="button" class="fl-help" :aria-expanded="help" data-testid="flow-help" @click="help = !help"><span aria-hidden="true">?</span> How to read this</button>
    </div>
    <PageGuide v-if="help" id="flow" force-open />

    <div v-if="err" class="card text-sm" data-testid="flow-error"><span class="down">Could not load Flow:</span> <span class="muted">{{ err }}</span></div>
    <div v-else-if="o && !o.enabled" class="card muted text-sm" data-testid="flow-off">The Flow view is turned off on the server.</div>
    <div v-else-if="!board" class="card muted text-sm" data-testid="flow-loading">{{ loadingText(o) }}</div>
    <template v-else>
      <!-- header strip, row 2 -->
      <div class="fl-strip" data-testid="flow-strip">
        <div class="fl-breadth">
          <div class="fl-bbar" role="img" :aria-label="breadthText(breadth)">
            <span v-for="s in breadthBar(breadth)" :key="s.k" :class="'b-' + s.k" :style="{ width: s.w + '%' }" />
          </div>
          <span class="fl-btext tabular-nums" data-testid="flow-breadth">{{ breadthText(breadth) }}</span>
        </div>
        <span class="fl-ob tabular-nums" data-testid="flow-ob-counter" title="Order-block tests today across the tracked list: first tests that held, and blocks a 5m candle closed past">OB Held {{ board.ob.held }} / Broken {{ board.ob.broken }}</span>
        <span v-if="o?.session?.banner" class="fl-banner" data-testid="flow-banner">{{ o.session.banner }}</span>
      </div>

      <div class="fl-grid">
        <!-- left: sector flow -->
        <section class="card fl-left" data-testid="flow-sectors">
          <div class="card-title !mb-2">Sector flow · {{ mode === 'open' ? 'since 9:30 open' : 'since prior close' }}</div>
          <div class="fl-idx">
            <button v-for="r in board.indexes" :key="r.symbol" type="button" class="fl-irow" @click="openStock(r.symbol)">
              <span class="font-semibold">{{ r.symbol }}</span>
              <span class="tabular-nums" :class="tone(moveOf(r, mode))">{{ pct(moveOf(r, mode)) }}</span>
              <span v-if="mode === 'open'" class="muted text-[11px] tabular-nums">gap {{ pct(r.gapPct) }}</span>
              <span v-if="r.status !== 'ok'" class="fl-st">{{ r.statusText }}</span>
            </button>
          </div>
          <ul class="fl-sectors">
            <li v-for="s in sectorsSorted" :key="s.etf">
              <button type="button" class="fl-srow" :class="{ on: sel === s.etf }" :aria-expanded="sel === s.etf" :data-testid="'flow-sector-' + s.etf" @click="sel = sel === s.etf ? null : s.etf">
                <span class="fl-slabel"><b>{{ s.label }}</b> <span class="muted">{{ s.etf }}</span></span>
                <span class="fl-track"><span class="fl-zero" /><span class="fl-fill" :class="tone(sMove(s))" :style="divStyle(sMove(s))" /></span>
                <span class="fl-sval tabular-nums" :class="tone(sMove(s))">{{ pct(sMove(s)) }}</span>
                <span class="fl-smeta tabular-nums">{{ mode === 'open' ? s.upOpen : s.upPrior }} of {{ s.total }} up<span v-if="mode === 'open'" class="muted"> · gap {{ pct(s.gapPct, 1) }}</span></span>
                <svg class="fl-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="100" y1="12" y2="12" class="fl-sp0" /><polyline :points="sparkPoints(s.spark, sparkMax)" class="fl-sp" /></svg>
              </button>
              <div v-if="sel === s.etf" class="fl-multi" :data-testid="'flow-multiples-' + s.etf">
                <button v-for="r in rowsOf(s)" :key="r.symbol" type="button" class="fl-mcell" @click="openStock(r.symbol)">
                  <span class="flex items-baseline justify-between gap-1"><b>{{ r.symbol }}</b><span class="tabular-nums text-[11px]" :class="tone(moveOf(r, mode))">{{ pct(moveOf(r, mode)) }}</span></span>
                  <span v-if="r.status !== 'ok'" class="fl-st">{{ r.status === 'halted' ? 'Halted' : 'No data' }}</span>
                  <svg class="fl-mspark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="100" y1="12" y2="12" class="fl-sp0" /><polyline :points="sparkPoints(r.spark, multiMax)" class="fl-sp" /></svg>
                </button>
                <p class="muted text-[11px] col-span-full">Same % axis for every stock (±{{ (multiMax * 100).toFixed(1) }}%) · move since the 9:30 open. Cards on the right show this sector only.</p>
              </div>
            </li>
          </ul>
          <p class="muted mt-2 text-[11px]">Tracked: {{ board.universe.size }} symbols (11 sector ETFs, SPY, QQQ and the most traded universe stocks per sector, list frozen {{ board.universe.asOf }}).</p>
        </section>

        <!-- right: top 3 each side -->
        <section class="fl-right" data-testid="flow-cards">
          <div v-for="side in (['bull', 'bear'] as const)" :key="side" class="fl-side">
            <div class="card-title !mb-2">Leaning {{ side === 'bull' ? 'bullish' : 'bearish' }}<template v-if="selLabel"> · {{ selLabel }}</template></div>
            <div class="fl-cards">
              <button v-for="r in tops[side]" :key="r.symbol" type="button" class="fl-card" :class="side" :data-testid="'flow-card-' + r.symbol" @click="openStock(r.symbol)">
                <div class="fl-chead">
                  <span><b class="text-[15px]">{{ r.symbol }}</b> <span class="fl-tag">{{ r.sector }}</span></span>
                  <span class="fl-badge" :class="side">{{ checksBadge(r, side) }}</span>
                </div>
                <div class="fl-cmeta">
                  <span class="tabular-nums" :class="tone(moveOf(r, mode))">{{ pct(moveOf(r, mode)) }}</span>
                  <span v-if="r.zone" class="fl-obpill" :class="[r.zone.state, side]">{{ r.zone.state === 'held' ? 'Held' : 'Untested' }} OB · {{ (r[side].distancePct ?? 0).toFixed(2) }}% away</span>
                  <span v-else class="muted text-[11px]">no active OB</span>
                  <span class="fl-score tabular-nums" :title="SCORE_TIP">{{ scoreText(r, side) }}</span>
                </div>
                <FlowMini :mini="r.mini" :zone="r.zone" :side="side" :label="`${r.symbol} 5-minute chart today`" />
                <div class="fl-chips">
                  <span v-for="c in r.checks" :key="c.key" class="fl-chip" :class="chipClass(c)" :title="CHECK_LABEL[c.key]">{{ c.text }}</span>
                </div>
              </button>
              <div v-for="k in 3 - tops[side].length" :key="'e' + k" class="fl-card empty" :data-testid="'flow-empty-' + side">
                <span v-if="k === 1">{{ emptyText(side) }}</span>
              </div>
            </div>
          </div>
          <p class="muted text-[11px]">{{ SCORE_TIP }}: up to 75 for the three checks lining up, up to 25 for a nearby untested or held order block. Click a card for the chart and the breakdown.</p>
        </section>
      </div>
    </template>

    <!-- detail drawer -->
    <div v-if="drawer" class="fl-dwrap" @click.self="closeStock">
      <aside class="fl-drawer" role="dialog" aria-modal="false" :aria-label="`${drawer} detail`" data-testid="flow-drawer">
        <div class="fl-dhead">
          <div>
            <div class="text-lg font-semibold">{{ drawer }} <span v-if="d" class="fl-tag">{{ d.sector || (d.kind === 'index' ? 'Index ETF' : '') }}</span></div>
            <div v-if="d" class="muted text-xs tabular-nums">{{ price(d.price) }} · {{ pct(d.movePct) }} since 9:30 open · gap {{ pct(d.gapPct) }} <span v-if="d.prevCloseSource">(prior close: {{ d.prevCloseSource }})</span> · as of {{ board?.asOf }} ET</div>
          </div>
          <button type="button" class="fl-x" aria-label="Close" data-testid="flow-drawer-close" @click="closeStock">✕</button>
        </div>
        <div v-if="dErr" class="muted text-sm">Could not load {{ drawer }}: {{ dErr }}</div>
        <div v-else-if="!d" class="muted text-sm">Loading {{ drawer }}…</div>
        <template v-else>
          <div v-if="d.status !== 'ok'" class="fl-banner mb-2" data-testid="flow-drawer-status">{{ d.statusText }}</div>
          <div class="mb-2 flex flex-wrap items-center gap-2">
            <span v-if="dSide" class="fl-badge" :class="dSide">{{ checksBadge(d, dSide) }}</span>
            <span v-if="dSide" class="fl-score tabular-nums" :title="SCORE_TIP">{{ scoreText(d, dSide) }}</span>
            <span v-else class="muted text-xs">Leans neither way (bullish and bearish scores tie)</span>
            <label class="ml-auto flex items-center gap-1.5 text-xs muted"><input v-model="showBroken" type="checkbox" data-testid="flow-show-broken"> Show broken zones</label>
          </div>
          <FlowDetailChart :bars="d.bars" :vwap="d.vwapSeries" :zones="d.zones" :profile="d.profile" :invalidation="d.invalidation" :show-broken="showBroken" />
          <p v-if="d.invalidation" class="fl-inv" data-testid="flow-invalidation">{{ d.invalidation.text }}</p>

          <div class="mt-3">
            <div class="card-title !mb-1">Order blocks (today and the prior session)</div>
            <p v-if="!zonesShown.length" class="muted text-xs">None {{ showBroken ? '' : 'active ' }}right now.</p>
            <ul class="fl-zlist">
              <li v-for="z in zonesShown" :key="z.id" :class="{ prior: z.prior }">
                <span class="fl-obpill" :class="[z.state, z.side]">{{ z.state === 'untested' ? 'Untested' : z.state === 'held' ? 'Held' : 'Broken' }}</span>
                <span>{{ z.side === 'bull' ? 'Bullish' : 'Bearish' }} {{ price(z.low) }}–{{ price(z.high) }}</span>
                <span class="muted tabular-nums">Confirmed {{ z.confirmed }}<template v-if="z.prior"> · prior session</template></span>
              </li>
            </ul>
          </div>

          <details class="fl-why" data-testid="flow-why">
            <summary>Why it scored {{ dSide ? Math.round(d[dSide].total) : `${Math.round(d.bull.total)} / ${Math.round(d.bear.total)}` }}</summary>
            <div v-for="s in (dSide ? [dSide] : (['bull', 'bear'] as const))" :key="s" class="mt-2">
              <div class="text-xs font-semibold">{{ s === 'bull' ? 'Bullish' : 'Bearish' }} score {{ Math.round(d[s].total) }}/100 · {{ SCORE_TIP }}</div>
              <table class="fl-bd">
                <tr v-for="b in breakdown(d[s])" :key="b.label"><td>{{ b.label }}</td><td class="tabular-nums">+{{ b.pts.toFixed(b.pts % 1 ? 1 : 0) }}</td></tr>
              </table>
            </div>
            <ul class="mt-2 space-y-1.5">
              <li v-for="c in (d.checks as Check[])" :key="c.key" class="text-xs"><span class="fl-chip" :class="chipClass(c)">{{ CHECK_LABEL[c.key] }}: {{ c.text }}</span> <span class="muted">{{ explain(c, d) }}</span></li>
            </ul>
          </details>
        </template>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Order Blocks / Flow (Market → Flow, /flow): a read-only watch-and-learn view (docs/FLOW-VIEW.md). No orders, no alerts,
 * no strategy signals. It polls the GET-only API while open; the server refreshes at most once per closed 5m bar.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { lquidApi } from '../api'
import MarketTabs from '../components/layout/MarketTabs.vue'
import PageGuide from '../components/ui/PageGuide.vue'
import FlowMini from '../components/flow/FlowMini.vue'
import FlowDetailChart from '../components/flow/FlowDetailChart.vue'
import {
  READ_ONLY_PILL, SCORE_TIP, CHECK_LABEL, breadthBar, breadthText, breakdown, checksBadge, chipClass, diverging, explain, loadingText, moveOf,
  pct, pollMs, price, rankSide, scoreText, sharedMax, sparkPoints, tone, type Check, type Mode, type Overview, type Row, type SectorRow, type Side,
} from '../lib/flow'

defineProps<{ inPanel?: boolean }>()
const o = ref<Overview | null>(null)
const err = ref('')
const help = ref(false)
const sel = ref<string | null>(null)
const readMode = (): Mode => { try { return window.localStorage.getItem('lq-flow-mode') === 'prior' ? 'prior' : 'open' } catch { return 'open' } }
const mode = ref<Mode>(readMode())
function setMode(m: Mode) { mode.value = m; try { window.localStorage.setItem('lq-flow-mode', m) } catch { /* storage blocked: fine */ } }

const board = computed(() => o.value?.board ?? null)
const breadth = computed(() => (mode.value === 'open' ? board.value!.breadth.sinceOpen : board.value!.breadth.sincePrior))
const sourceText = computed(() => {
  const at = board.value?.asOf ?? o.value?.session?.expectedAsOf ?? '—'
  return o.value?.stale ? `Source: Yahoo 1m/5m · ${o.value.staleText}` : `Source: Yahoo 1m/5m · as of ${at} ET`
})
const sMove = (s: SectorRow) => (mode.value === 'open' ? s.movePct : s.sincePrevPct)
const sectorsSorted = computed(() => [...(board.value?.sectors ?? [])].sort((a, b) => (sMove(b) ?? -Infinity) - (sMove(a) ?? -Infinity)))
const divMax = computed(() => sharedMax((board.value?.sectors ?? []).map(sMove)))
const divStyle = (x: number | null) => { const g = diverging(x, divMax.value); return { left: g.left + '%', width: g.width + '%' } }
const sparkMax = computed(() => sharedMax((board.value?.sectors ?? []).flatMap((s) => s.spark)))
const rowsOf = (s: SectorRow) => (board.value?.rows ?? []).filter((r) => s.stocks.includes(r.symbol))
const multiMax = computed(() => sharedMax(sel.value ? rowsOf(board.value!.sectors.find((s) => s.etf === sel.value)!).flatMap((r) => r.spark) : []))
const selLabel = computed(() => (sel.value ? board.value?.sectors.find((s) => s.etf === sel.value)?.label ?? null : null))
const tops = computed<Record<Side, Row[]>>(() => {
  const b = board.value
  if (!b) return { bull: [], bear: [] }
  if (!sel.value) return { bull: b.bullish, bear: b.bearish }
  const rows = b.rows.filter((r) => r.etf === sel.value)
  return { bull: rankSide(rows, 'bull'), bear: rankSide(rows, 'bear') }
})
function emptyText(side: Side) {
  const n = tops.value[side].length
  const w = side === 'bull' ? 'bullish' : 'bearish'
  return n ? `Only ${n} ${n === 1 ? 'stock leans' : 'stocks lean'} ${w} right now` : `No stock leans ${w} right now`
}

// polling while the view is open and visible
let timer: number | undefined
async function poll() {
  window.clearTimeout(timer)
  try {
    const r = await lquidApi.flowOverview()
    o.value = r.data
    err.value = ''
    if (drawer.value) loadStock(drawer.value)
  } catch (e: any) {
    err.value = e?.response?.data?.message || e?.message || 'network error'
  }
  if (document.visibilityState === 'visible') timer = window.setTimeout(poll, pollMs(o.value))
}
const onVis = () => { if (document.visibilityState === 'visible') poll(); else window.clearTimeout(timer) }

// drawer
const drawer = ref<string | null>(null)
const d = ref<any | null>(null)
const dErr = ref('')
const showBroken = ref(false)
const dSide = computed<Side | null>(() => d.value?.side ?? null)
const zonesShown = computed(() => (d.value?.zones ?? []).filter((z: any) => showBroken.value || z.state !== 'broken'))
async function loadStock(sym: string) {
  try {
    const r = await lquidApi.flowStock(sym)
    if (drawer.value !== sym) return
    d.value = r.data.detail
    dErr.value = ''
  } catch (e: any) {
    dErr.value = e?.response?.data?.message || e?.message || 'network error'
  }
}
function openStock(sym: string) { drawer.value = sym; d.value = null; dErr.value = ''; loadStock(sym) }
function closeStock() { drawer.value = null; d.value = null }
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && drawer.value) closeStock() }
watch(board, (b) => { if (sel.value && b && !b.sectors.some((s) => s.etf === sel.value)) sel.value = null })

onMounted(() => { poll(); document.addEventListener('visibilitychange', onVis); window.addEventListener('keydown', onKey) })
onBeforeUnmount(() => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('keydown', onKey) })
</script>

<style scoped>
.fl-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.fl-ro { font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 99px; border: 1px solid #1C3324; color: #C9D6CD; background: rgba(16, 31, 21, .6); }
.fl-src { font-size: 12px; padding: 3px 10px; border-radius: 99px; color: #8FA396; background: rgba(255, 255, 255, .03); }
.fl-src.stale { color: #FCD34D; background: rgba(252, 211, 77, .1); border: 1px solid rgba(252, 211, 77, .35); }
.fl-mode { display: inline-flex; border: 1px solid #1C3324; border-radius: 99px; overflow: hidden; }
.fl-mode button { font-size: 12px; padding: 3px 10px; color: #8FA396; }
.fl-mode button.on { background: rgba(31, 166, 78, .18); color: #EDF5EF; }
.fl-help { margin-left: auto; font-size: 12px; font-weight: 600; color: #3ED67A; padding: 3px 10px; border-radius: 99px; border: 1px solid #1C3324; }
.fl-help span { display: inline-flex; width: 16px; height: 16px; border-radius: 99px; background: rgba(62, 214, 122, .15); align-items: center; justify-content: center; font-size: 11px; margin-right: 3px; }
.fl-help:focus-visible, .fl-mode button:focus-visible { outline: 2px solid #1FA64E; outline-offset: 1px; }
.fl-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 8px 12px; border: 1px solid #1C3324; border-radius: 14px; background: rgba(16, 31, 21, .5); }
.fl-breadth { display: flex; align-items: center; gap: 10px; flex: 1 1 340px; min-width: 0; }
.fl-bbar { display: flex; height: 10px; flex: 0 0 180px; border-radius: 99px; overflow: hidden; background: #1C3324; }
.fl-bbar .b-up { background: #3ED67A; } .fl-bbar .b-flat { background: #8FA396; } .fl-bbar .b-down { background: #FDA4AF; } .fl-bbar .b-none { background: #2a3a30; }
.fl-btext { font-size: 12.5px; color: #C9D6CD; }
.fl-ob { font-size: 12.5px; color: #C9D6CD; }
.fl-banner { font-size: 12px; font-weight: 600; color: #FCD34D; padding: 2px 10px; border-radius: 99px; background: rgba(252, 211, 77, .08); border: 1px solid rgba(252, 211, 77, .3); }
.fl-grid { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 1024px) { .fl-grid { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); } }
.fl-left { padding: 14px; }
.fl-idx { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.fl-irow { display: inline-flex; gap: 8px; align-items: baseline; font-size: 12.5px; padding: 3px 10px; border: 1px solid #1C3324; border-radius: 99px; }
.fl-sectors { list-style: none; margin: 0; padding: 0; }
.fl-srow { width: 100%; display: grid; grid-template-columns: minmax(96px, 1.1fr) minmax(60px, 1fr) 58px minmax(84px, .9fr) 64px; align-items: center; gap: 8px; padding: 5px 4px; border-radius: 8px; text-align: left; font-size: 12.5px; }
.fl-srow:hover, .fl-srow.on { background: rgba(31, 166, 78, .07); }
.fl-srow:focus-visible, .fl-card:focus-visible, .fl-mcell:focus-visible, .fl-irow:focus-visible { outline: 2px solid #1FA64E; outline-offset: 1px; }
.fl-slabel { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fl-track { position: relative; height: 10px; background: rgba(255, 255, 255, .03); border-radius: 3px; }
.fl-zero { position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: #2c4a36; }
.fl-fill { position: absolute; top: 1px; bottom: 1px; border-radius: 2px; }
.fl-fill.up { background: #3ED67A; } .fl-fill.down { background: #FDA4AF; } .fl-fill.flat { background: #8FA396; }
.fl-sval { text-align: right; }
.fl-smeta { font-size: 11px; color: #C9D6CD; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fl-spark, .fl-mspark { width: 100%; height: 22px; }
.fl-sp { fill: none; stroke: #8FD3FF; stroke-width: 1.2; vector-effect: non-scaling-stroke; }
.fl-sp0 { stroke: #1C3324; stroke-width: 1; vector-effect: non-scaling-stroke; }
.fl-multi { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px; padding: 6px 4px 10px; }
.fl-mcell { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border: 1px solid #1C3324; border-radius: 10px; font-size: 12px; text-align: left; background: rgba(7, 17, 10, .5); }
.fl-st { font-size: 10.5px; font-weight: 600; color: #FCD34D; }
.fl-right { display: flex; flex-direction: column; gap: 12px; }
.fl-cards { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 640px) { .fl-cards { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.fl-card { display: flex; flex-direction: column; gap: 6px; text-align: left; padding: 10px 12px; border-radius: 14px; border: 1px solid #1C3324; background: rgba(16, 31, 21, .8); min-height: 168px; }
.fl-card.bull { border-top: 2px solid rgba(62, 214, 122, .6); } .fl-card.bear { border-top: 2px solid rgba(253, 164, 175, .6); }
.fl-card:not(.empty):hover { border-color: #2c4a36; }
.fl-card.empty { align-items: center; justify-content: center; border-style: dashed; color: #8FA396; font-size: 12px; text-align: center; }
.fl-chead { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
.fl-tag { font-size: 10.5px; color: #8FA396; padding: 1px 6px; border: 1px solid #1C3324; border-radius: 99px; font-weight: 500; }
.fl-badge { font-size: 11.5px; font-weight: 700; padding: 1px 8px; border-radius: 99px; white-space: nowrap; }
.fl-badge.bull { color: #3ED67A; background: rgba(62, 214, 122, .12); } .fl-badge.bear { color: #FDA4AF; background: rgba(253, 164, 175, .12); }
.fl-cmeta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 12px; }
.fl-score { margin-left: auto; font-size: 11.5px; color: #8FA396; font-variant-numeric: tabular-nums; }
.fl-obpill { font-size: 10.5px; font-weight: 600; padding: 0 6px; border-radius: 4px; border: 1px solid; white-space: nowrap; }
.fl-obpill.bull { color: #3ED67A; border-color: rgba(62, 214, 122, .6); } .fl-obpill.bear { color: #FDA4AF; border-color: rgba(253, 164, 175, .6); }
.fl-obpill.held { border-style: dashed; } .fl-obpill.broken { color: #8FA396; border-color: #2c4a36; border-style: dotted; }
.fl-chips { display: flex; flex-direction: column; gap: 3px; }
.fl-chip { font-size: 11px; padding: 1px 7px; border-radius: 6px; width: fit-content; }
.fl-bull { color: #3ED67A; background: rgba(62, 214, 122, .1); } .fl-bear { color: #FDA4AF; background: rgba(253, 164, 175, .1); }
.fl-neutral { color: #C9D6CD; background: rgba(255, 255, 255, .05); } .fl-none { color: #8FA396; background: rgba(255, 255, 255, .03); }
.fl-dwrap { position: fixed; inset: 0; z-index: 60; background: rgba(3, 8, 5, .25); }
.fl-drawer { position: absolute; top: 0; right: 0; bottom: 0; width: 65%; min-width: 320px; max-width: 1200px; overflow-y: auto; padding: 16px 18px; background: #0C1810; border-left: 1px solid #1C3324; box-shadow: -18px 0 40px rgba(0, 0, 0, .45); }
@media (max-width: 760px) { .fl-drawer { width: 100%; min-width: 0; } }
.fl-dhead { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 8px; }
.fl-x { font-size: 16px; padding: 2px 10px; border-radius: 8px; border: 1px solid #1C3324; color: #C9D6CD; }
.fl-inv { font-size: 12px; color: #FDA4AF; margin-top: 4px; }
.fl-zlist { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; font-size: 12px; }
.fl-zlist li { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
.fl-zlist li.prior { opacity: .6; }
.fl-why { margin-top: 12px; border-top: 1px solid #1C3324; padding-top: 8px; }
.fl-why summary { cursor: pointer; font-size: 13px; font-weight: 600; color: #EDF5EF; }
.fl-bd { width: 100%; font-size: 12px; margin-top: 4px; }
.fl-bd td { padding: 2px 0; color: #C9D6CD; } .fl-bd td:last-child { text-align: right; color: #EDF5EF; }
@media (max-width: 640px) { .fl-srow { grid-template-columns: minmax(80px, 1fr) minmax(50px, 1fr) 54px; } .fl-smeta, .fl-spark { display: none; } .fl-bbar { flex-basis: 110px; } }
</style>
