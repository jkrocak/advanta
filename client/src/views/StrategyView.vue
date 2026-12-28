<template>
  <div class="space-y-4" data-testid="strategies">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <button v-if="panel" type="button" class="sd-back" data-testid="panel-close" @click="emit('close')">← Floor</button>
      <h1 class="text-2xl font-semibold">Strategies</h1>
      <span class="text-sm muted">every strategy, its trades and its money in one place · forward paper trading only · rules locked</span>
    </div>

    <!-- the portfolio at a glance: click a tile to open that list -->
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" data-testid="sd-kpis">
      <button v-for="k in kpis" :key="k.key" type="button" class="dx-tile" :class="{ on: k.on }" :data-testid="'kpi-' + k.key" @click="k.go()">
        <span class="dx-tk">{{ k.label }}</span>
        <b class="dx-tv" :class="k.tone">{{ k.value }}</b>
        <span class="dx-ts" :class="k.subTone">{{ k.sub }}</span>
      </button>
    </div>

    <div v-if="alloc" class="flex flex-wrap gap-1.5 text-xs" data-testid="limits">
      <span class="muted self-center pr-1">Shared portfolio limits:</span>
      <span v-for="c in limits" :key="c.k" class="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/10" :title="c.tip"><span class="muted">{{ c.k }}</span> <b class="font-semibold">{{ c.v }}</b></span>
    </div>

    <PageGuide id="strategies" />

    <div class="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <!-- the list -->
      <aside class="space-y-3" data-testid="sd-list">
        <input v-model="q" type="search" placeholder="Find a strategy (name or code)" class="dx-search" aria-label="Find a strategy" />
        <div class="flex flex-wrap gap-1">
          <button v-for="f in FILTERS" :key="f.k" type="button" class="dx-chip" :class="{ on: filter === f.k }" @click="filter = f.k">{{ f.n != null ? `${f.label} ${f.n}` : f.label }}</button>
        </div>
        <select :value="pairBase?.id ?? selectedId" class="dx-select lg:hidden" aria-label="Choose a strategy" data-testid="sd-select" @change="pick(($event.target as HTMLSelectElement).value)">
          <option value="all">Whole portfolio (all trades)</option>
          <optgroup v-for="g in groups" :key="g.group" :label="g.label">
            <option v-for="it in g.items" :key="it.id" :value="it.id">{{ it.code }} · {{ it.short }}</option>
          </optgroup>
        </select>
        <nav class="hidden max-h-[74vh] space-y-3 overflow-y-auto pr-1 lg:block">
          <button type="button" class="dx-item" :class="{ on: selectedId === 'all' }" data-testid="sd-item-all" @click="pick('all')">
            <span class="dx-code" style="border-color: #3ED67A">ALL</span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium">Whole portfolio</span>
              <span class="block truncate text-[11px] muted">{{ allLine }}</span>
            </span>
          </button>
          <p v-if="!catalog.length" class="text-sm muted">Loading strategies…</p>
          <p v-else-if="!groups.length" class="text-sm muted">No strategy matches.</p>
          <div v-for="g in groups" :key="g.group" class="space-y-1">
            <div class="card-title !mb-1">{{ g.label }} <span class="muted">· {{ g.items.length }}</span></div>
            <button v-for="it in g.items" :key="it.id" type="button" class="dx-item" :class="{ on: it.id === selectedId || it.id === pairBase?.id }" :data-testid="'sd-item-' + it.id" @click="pick(it.id)">
              <span class="dx-code" :style="{ borderColor: colorOf(it) }">{{ it.code }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ it.short }}</span>
                <span class="block truncate text-[11px] muted">{{ miniLine(it) }}</span>
              </span>
              <span v-if="it.side === 'short'" class="dx-mini short">short</span>
              <span v-if="liveTwinOf(it, catalog)" class="dx-mini live" title="Runs two ways: buys at the next open after the close, and buys during the day when the conditions are met">close + live</span>
              <span v-else-if="it.trigger === 'intraday'" class="dx-mini live">live</span>
              <span v-if="pnlOf(it.id) != null" class="text-[11px] font-semibold tabular-nums" :class="tone(pnlOf(it.id))">{{ signedUsd(pnlOf(it.id)!) }}</span>
            </button>
          </div>
        </nav>
      </aside>

      <!-- the whole portfolio -->
      <section v-if="selectedId === 'all'" class="min-w-0 space-y-4" data-testid="sd-detail">
        <div class="card space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="dx-code lg" style="border-color: #3ED67A">ALL</span>
            <h2 class="min-w-0 flex-1 basis-48 text-xl font-semibold">Whole portfolio</h2>
            <span class="dx-pill good">paper · one shared $10,000</span>
          </div>
          <div class="flex flex-wrap gap-1" role="tablist">
            <button v-for="v in ALL_VIEWS" :key="v.k" type="button" role="tab" class="dx-chip" :class="{ on: view === v.k }" :aria-selected="view === v.k" :data-testid="'view-' + v.k" @click="setView(v.k)">{{ v.label }}</button>
          </div>
        </div>
        <template v-if="view === 'performance'">
          <PerformanceCard v-if="pf" :pf="pf" @pick="pick" />
          <p v-else class="card text-sm muted">Loading…</p>
        </template>
        <TradesView v-else-if="view === 'trades'" embedded />
        <SkippedBuysView v-else-if="view === 'skipped'" />
        <LiquidityView v-else-if="view === 'liquidity'" />
        <div v-else class="card" data-testid="sd-compare">
          <h3 class="card-title">Every portfolio desk side by side</h3>
          <CompareTable v-if="store.compare?.length" :rows="store.compare.filter((r: any) => r.sleeve)" />
          <p v-else class="text-sm muted">Loading…</p>
        </div>
      </section>

      <!-- one strategy -->
      <section v-else-if="sel" class="min-w-0 space-y-4" data-testid="sd-detail">
        <div class="card space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="dx-code lg" :style="{ borderColor: colorOf(sel) }">{{ sel.code }}</span>
            <h2 class="min-w-0 flex-1 basis-48 text-xl font-semibold [overflow-wrap:anywhere]">{{ pair ? pair[0].it.name : sel.name }}</h2>
            <span class="dx-pill" :class="sel.group">{{ sel.status }}</span>
          </div>
          <div class="flex flex-wrap gap-1.5 text-xs">
            <span class="dx-badge" :class="sel.side">{{ sel.side === 'short' ? 'Short (bets on a fall)' : 'Long (buys)' }}</span>
            <span class="dx-badge">{{ triggerText(sel) }}</span>
            <span class="dx-badge">{{ sel.timeframe }} bars</span>
            <span class="dx-badge">version {{ sel.version }}</span>
            <span v-if="sel.startsOn" class="dx-badge">forward from {{ day(sel.startsOn) }}</span>
          </div>
          <div v-if="pair" class="sd-when" role="group" aria-label="When it buys" data-testid="sd-when">
            <span class="dx-sub !mb-0 self-center">When it buys</span>
            <button v-for="w in pair" :key="w.it.id" type="button" class="sd-wbtn" :class="{ on: w.it.id === sel.id }" :aria-pressed="w.it.id === sel.id" :data-testid="'sd-when-' + w.k" @click="pick(w.it.id)">
              <b>{{ w.label }}</b>
              <span>{{ w.sub }}</span>
              <small>{{ miniLine(w.it) }}</small>
            </button>
            <p class="basis-full text-xs muted">Same rules, two entry timings, each on its own paper ledger, so forward results show which timing works better.</p>
          </div>
          <p v-else-if="sel.parent && parentItem" class="text-sm">
            <span class="muted">Paired with </span>
            <button type="button" class="dx-link" @click="pick(parentItem.id)">{{ parentItem.code }} · {{ parentItem.short }}</button>
            <span class="muted"> ({{ parentItem.trigger === 'close' ? 'the same rules, decided on the close' : 'its parent' }}), so the two can be compared.</span>
          </p>
          <p v-if="twins.length && !pair" class="text-sm">
            <span class="muted">Also runs as: </span>
            <template v-for="(t, k) in twins" :key="t.id"><button type="button" class="dx-link" @click="pick(t.id)">{{ t.code }} · {{ t.short }}</button><span v-if="k < twins.length - 1" class="muted">, </span></template>
          </p>
          <div class="flex flex-wrap gap-1" role="tablist">
            <button v-for="v in views" :key="v.k" type="button" role="tab" class="dx-chip" :class="{ on: view === v.k }" :aria-selected="view === v.k" :data-testid="'view-' + v.k" @click="setView(v.k)">{{ v.n ? `${v.label} ${v.n}` : v.label }}</button>
          </div>
        </div>

        <!-- overview: how it works, drawn; results; real examples -->
        <template v-if="view === 'overview'">
          <div v-if="art" class="card space-y-2" data-testid="sd-art">
            <h3 class="card-title !mb-0">The setup, drawn</h3>
            <StrategyArt :spec="art" />
          </div>
          <AlabLadderCard v-if="sel.id === 'alab_channel'" />

          <div v-if="sel.guide" class="card" data-testid="sd-plain">
            <h3 class="card-title">In plain words</h3>
            <div class="grid gap-5 lg:grid-cols-2">
              <div class="space-y-3">
                <p class="text-[15px] leading-relaxed">{{ sel.guide.plain }}</p>
                <div>
                  <div class="dx-sub">What it waits for</div>
                  <ol class="dx-ol"><li v-for="(x, k) in sel.guide.looksFor" :key="k">{{ x }}</li></ol>
                </div>
              </div>
              <div class="space-y-3">
                <div><div class="dx-sub">How a trade ends</div><p class="text-sm">{{ sel.guide.exits }}</p></div>
                <div class="dx-why"><div class="dx-sub">Why it might work</div><p class="text-sm">{{ sel.guide.why }}</p></div>
                <div class="dx-risk"><div class="dx-sub">What can go wrong</div><p class="text-sm">{{ sel.guide.risk }}</p></div>
              </div>
            </div>
          </div>

          <div class="card space-y-3" data-testid="sd-results">
            <div class="flex flex-wrap items-baseline gap-2">
              <h3 class="card-title !mb-0">Results so far (forward paper trades)</h3>
              <button v-if="hasMoney" type="button" class="dx-link ml-auto text-xs" @click="setView('money')">Money and positions →</button>
            </div>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div class="dx-stat"><span>Closed trades</span><b>{{ sel.stats.closed }}</b></div>
              <div class="dx-stat"><span>Win rate</span><b>{{ sel.stats.winRate == null ? '—' : Math.round(sel.stats.winRate * 100) + '%' }}</b></div>
              <div class="dx-stat"><span>Average R</span><b :class="tone(sel.stats.avgR)">{{ sel.stats.avgR == null ? '—' : (sel.stats.avgR > 0 ? '+' : '') + sel.stats.avgR.toFixed(2) }}</b></div>
              <div class="dx-stat"><span>Open now</span><b>{{ sel.stats.open }}</b></div>
              <div class="dx-stat"><span>{{ sel.group === 'shadow' ? 'Would-be entries' : 'Waiting to fill' }}</span><b>{{ sel.stats.pending }}</b></div>
            </div>
            <p class="text-xs muted">{{ resultsNote(sel) }}</p>
          </div>

          <div class="card space-y-3" data-testid="sd-examples">
            <div class="flex flex-wrap items-baseline gap-2">
              <h3 class="card-title !mb-0">Real examples</h3>
              <button v-if="examples.length" type="button" class="dx-link ml-auto text-xs" @click="setView('trades')">Every trade →</button>
            </div>
            <p v-if="exState === 'loading'" class="text-sm muted">Loading examples…</p>
            <p v-else-if="!examples.length" class="text-sm muted">{{ emptyExamples(sel) }}</p>
            <div v-else class="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              <ExampleCard v-for="e in examples" :key="e.symbol + (e.entryDate ?? '')" :ex="e" />
            </div>
          </div>
        </template>

        <!-- trades: the portfolio board for this strategy, or its bench / practice rows drawn -->
        <template v-else-if="view === 'trades'">
          <TradesView v-if="hasMoney" embedded :sleeve-id="sel.id" />
          <div v-else class="card space-y-3" data-testid="sd-bench-trades">
            <h3 class="card-title !mb-0">{{ sel.group === 'shadow' ? 'What it would have bought' : 'Every trade on its own paper ledger' }}</h3>
            <p v-if="allState === 'loading'" class="text-sm muted">Loading trades…</p>
            <p v-else-if="!allTrades.length" class="text-sm muted">{{ emptyExamples(sel) }}</p>
            <template v-else>
              <div class="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                <ExampleCard v-for="e in allTrades.slice(0, shown)" :key="e.symbol + (e.entryDate ?? '') + e.status" :ex="e" />
              </div>
              <button v-if="allTrades.length > shown" type="button" class="btn-ghost text-xs" @click="shown += 12">Show 12 more ({{ allTrades.length - shown }} left)</button>
            </template>
            <p class="text-xs muted">{{ resultsNote(sel) }}</p>
          </div>
        </template>

        <PaperView v-else-if="view === 'money' && hasMoney" embedded />

        <!-- rules -->
        <div v-else class="card space-y-3" data-testid="sd-rules">
          <h3 class="card-title !mb-0">The exact rules (locked)</h3>
          <div v-if="sel.rulesText" class="grid gap-4 md:grid-cols-2">
            <div><div class="dx-sub">Entry</div><ol class="dx-ol"><li v-for="x in sel.rulesText.entry" :key="x">{{ x }}</li></ol></div>
            <div><div class="dx-sub">Exit</div><ul class="list-disc space-y-1.5 pl-5 text-sm"><li v-for="x in sel.rulesText.exit" :key="x">{{ x }}</li></ul></div>
          </div>
          <p v-else class="text-sm muted">The rules text loads from the server.</p>
          <div class="text-xs muted"><div class="dx-sub">Sources and notes</div>
            <ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="x in [...sel.source, ...(sel.rulesText?.notes || [])]" :key="x">{{ x }}</li></ul>
          </div>
        </div>
      </section>

      <!-- an archived or retired account (old links) -->
      <section v-else-if="selectedId && catalog.length" class="min-w-0 space-y-4" data-testid="sd-detail">
        <PaperView embedded />
      </section>
      <section v-else class="card muted">Loading…</section>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * The Strategies hub (Dec 14): every strategy lquid runs with its trades and money in one place. The list on the left
 * (plus "Whole portfolio"), and per strategy: How it works (drawn; results; real examples), Trades (the trade board for
 * that strategy, or its bench rows), Money and positions (the sleeve's positions, orders and ledger) and Exact rules.
 * URL: ?s=<id>&view=<overview|trades|money|rules>; the old /trades and /paper pages redirect here. Display only.
 */
import { computed, defineAsyncComponent, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useLquidStore } from '../stores/lquid'
import { lquidApi } from '../api'
import CompareTable from '../components/CompareTable.vue'
import StrategyArt from '../components/strategy/StrategyArt.vue'
import ExampleCard from '../components/strategy/ExampleCard.vue'
import PageGuide from '../components/ui/PageGuide.vue'
import { sleeveColor } from '../lib/sleeves'
import { pct, usd } from '../format'
import { baseOf, buildCatalog, collapseTwins, filterCatalog, grouped, isLiveTwin, liveTwinOf, type CatalogItem, type Filter } from '../lib/strategyGuide'
import { artFor } from '../lib/strategyArt'
import { fromBench, fromShadow, fromSleeve, type Example } from '../lib/strategyExamples'
const TradesView = defineAsyncComponent(() => import('./TradesView.vue'))
const PaperView = defineAsyncComponent(() => import('./PaperView.vue'))
const PerformanceCard = defineAsyncComponent(() => import('../components/strategy/PerformanceCard.vue'))
const SkippedBuysView = defineAsyncComponent(() => import('../components/SkippedBuysView.vue'))
const LiquidityView = defineAsyncComponent(() => import('../components/LiquidityView.vue'))
const AlabLadderCard = defineAsyncComponent(() => import('../components/strategy/AlabLadderCard.vue'))

type View = 'overview' | 'trades' | 'money' | 'rules' | 'compare' | 'performance' | 'skipped' | 'liquidity'
/** panel: shown over the floor (Dec 14); its URL keys stay next to the floor's own */
const props = defineProps<{ panel?: boolean }>()
const emit = defineEmits<{ (e: 'close'): void }>()
const store = useLquidStore()
const route = useRoute()
const router = useRouter()
const life = shallowRef<any>(null)
const shadow = shallowRef<any>(null)
const q = ref('')
const filter = ref<Filter>('all')

const catalog = computed<CatalogItem[]>(() => buildCatalog({ status: store.status, compare: store.compare ?? [], life: life.value, shadow: shadow.value }))
const groups = computed(() => grouped(collapseTwins(filterCatalog(catalog.value, filter.value, q.value), catalog.value)))
const count = (f: Filter) => filterCatalog(catalog.value, f, '').length
const FILTERS = computed<{ k: Filter; label: string; n?: number }[]>(() => [
  { k: 'all', label: 'All' }, { k: 'portfolio', label: 'Portfolio', n: count('portfolio') }, { k: 'intraday', label: 'Intraday', n: count('intraday') }, { k: 'bench', label: 'Bench', n: count('bench') },
  { k: 'intradayTrigger', label: 'Enters during the day' }, { k: 'short', label: 'Shorts' }, { k: 'shadow', label: 'Practice' },
])

// ---- selection and tab follow the URL (?s=<id>&view=<view>); old #s-<id> links are moved to ?s= ----
const selectedId = computed(() => String(route.query.s || 'all'))
// an exact id, or a floor desk id that names a family (e.g. a desk that merges versions)
const sel = computed(() => catalog.value.find((x) => x.id === selectedId.value) ?? catalog.value.find((x) => x.family === selectedId.value && x.group !== 'shadow') ?? null)
/** the floor's URL keys survive every change made here when the hub is a panel over it */
const base = () => (props.panel ? Object.fromEntries(['panel', 'room', 'roomDay', 'preview', 'floorWorker', 'perf'].filter((k) => route.query[k] != null).map((k) => [k, route.query[k]])) : {})
const go = (query: Record<string, any>) => router.replace({ query: { ...base(), ...query } }).catch(() => {})
const hasMoney = computed(() => !!sel.value && (sel.value.group === 'portfolio' || sel.value.group === 'intraday'))
const views = computed(() => {
  const out: { k: View; label: string; n?: number }[] = [{ k: 'overview', label: 'How it works' }, { k: 'trades', label: 'Trades', n: sel.value ? sel.value.stats.open + sel.value.stats.closed + sel.value.stats.pending : 0 }]
  if (hasMoney.value) out.push({ k: 'money', label: 'Money and positions' })
  out.push({ k: 'rules', label: 'Exact rules' })
  return out
})
const ALL_VIEWS: { k: View; label: string }[] = [{ k: 'performance', label: 'Performance' }, { k: 'trades', label: 'Every trade' }, { k: 'skipped', label: 'Skipped buys' }, { k: 'liquidity', label: 'Liquidity check' }, { k: 'compare', label: 'Desks side by side' }]
const view = computed<View>(() => {
  const v = String(route.query.view || '') as View
  if (selectedId.value === 'all') return v === 'compare' || v === 'trades' || v === 'skipped' || v === 'liquidity' ? v : 'performance' // Dec 14: Performance first
  return views.value.some((x) => x.k === v) ? v : 'overview'
})
function pick(id: string) {
  const keep = route.query.view && id !== 'all' && route.query.view !== 'compare' ? String(route.query.view) : undefined
  go({ s: id, view: keep })
}
function setView(v: View) {
  go({ s: selectedId.value, view: v })
}
watch(() => route.hash, (h) => {
  if (h && h.startsWith('#s-')) router.replace({ query: { ...route.query, s: decodeURIComponent(h.slice(3)) }, hash: '' }).catch(() => {})
}, { immediate: true })

const parentItem = computed(() => (sel.value?.parent ? catalog.value.find((x) => x.family === sel.value!.parent && x.group !== 'shadow' && x.id !== sel.value!.id) ?? null : null))
const twins = computed(() => (sel.value ? catalog.value.filter((x) => x.parent === sel.value!.family && x.id !== sel.value!.id) : []))
const art = computed(() => (sel.value?.guide ? artFor(sel.value.guide.art) : null))
// a bench pair (close-based + its "_live" twin): one list entry, a switch for when it buys
const pairBase = computed(() => (sel.value && isLiveTwin(sel.value) ? baseOf(sel.value, catalog.value) : null))
const pair = computed(() => {
  if (!sel.value) return null
  const base = baseOf(sel.value, catalog.value), live = liveTwinOf(base, catalog.value)
  if (!live) return null
  return [
    { k: 'close', it: base, label: 'After the close', sub: 'decides on the daily close, buys at the next open' },
    { k: 'live', it: live, label: 'During the day', sub: 'buys as soon as the conditions are met' },
  ]
})

// ---- the portfolio at a glance ----
const pf = computed(() => (store.portfolio?.ready ? store.portfolio : null))
const signedUsd = (v: number, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${usd(Math.abs(v), d)}`
const tone = (x: number | null | undefined) => (x == null || x === 0 ? '' : x > 0 ? 'up' : 'down')
const goTrades = (tab?: string) => go({ s: 'all', view: 'trades', tab })
const kpis = computed(() => {
  const p = pf.value
  const openPnl = (p?.open ?? []).reduce((a: number, o: any) => a + (o.unrealized ?? 0), 0)
  const realized = (p?.sleeves ?? []).reduce((a: number, s: any) => a + (s.realized ?? 0), 0)
  const notTaken = (p?.orderCounts?.skipped ?? 0) + (p?.orderCounts?.vetoed ?? 0) + (p?.orderCounts?.cancelled ?? 0)
  const tab = String(route.query.tab || '')
  const onAll = selectedId.value === 'all' && view.value === 'trades'
  return [
    { key: 'equity', label: 'Equity', value: p ? usd(p.equity, 0) : '—', tone: '', sub: p ? `${pct(p.returnPct, 2, true)} since ${p.startedOn ?? 'start'}` : 'loading', subTone: tone(p?.returnPct), on: selectedId.value === 'all' && view.value === 'performance', go: () => go({ s: 'all', view: 'performance' }) },
    { key: 'today', label: 'Today', value: p?.today ? signedUsd(p.today.change) : '—', tone: tone(p?.today?.change), sub: p?.today ? pct(p.today.changePct, 2, true) : 'no change yet', subTone: tone(p?.today?.change), on: false, go: () => goTrades() },
    { key: 'open', label: 'Open trades', value: String(p?.open?.length ?? '—'), tone: '', sub: p ? `open P&L ${signedUsd(openPnl)}` : '', subTone: tone(openPnl), on: onAll && tab === 'open', go: () => goTrades('open') },
    { key: 'pending', label: 'Waiting', value: String(p?.pending?.length ?? '—'), tone: '', sub: 'fill at the next open', subTone: '', on: onAll && tab === 'pending', go: () => goTrades('pending') },
    { key: 'closed', label: 'Closed', value: String(p?.closedTotal ?? '—'), tone: '', sub: p ? `realized ${signedUsd(realized)}` : '', subTone: tone(realized), on: onAll && tab === 'closed', go: () => goTrades('closed') },
    { key: 'skipped', label: 'Not taken', value: p ? String(notTaken) : '—', tone: '', sub: 'skipped, vetoed, cancelled', subTone: '', on: onAll && tab === 'skipped', go: () => goTrades('skipped') },
  ]
})
const allLine = computed(() => (pf.value ? `${pf.value.open?.length ?? 0} open · ${pf.value.pending?.length ?? 0} waiting · ${pf.value.closedTotal ?? 0} closed` : 'every trade, every desk'))
const pnlOf = (id: string): number | null => { const c = (store.compare ?? []).find((r: any) => r.id === id && r.sleeve); return c && typeof c.pnl === 'number' ? c.pnl : null }

const alloc = computed(() => store.status?.alloc)
const limits = computed(() => {
  const a = alloc.value
  if (!a) return []
  return [
    { k: 'per trade', v: pct(a.maxPositionPct, 0), tip: 'Largest single position, share of equity' },
    { k: 'per strategy', v: pct(a.maxSleevePct, 0), tip: 'Largest share of equity one strategy may hold at cost' },
    { k: 'invested', v: `≤ ${pct(a.maxDeployedPct, 0)}`, tip: 'At least 20% always in cash' },
    { k: '1h / 4h', v: `≤ ${pct(a.maxIntradayPct, 0)}`, tip: 'Intraday strategies together' },
    { k: 'per stock', v: pct(a.maxStockPct, 0), tip: 'Across all strategies' },
    { k: 'risk to stops', v: `≤ ${pct(a.maxOpenRiskPct, 0)}`, tip: 'Total open risk' },
    { k: 'pause at', v: `−${pct(a.drawdownPause, 0)}`, tip: 'New entries pause after this drawdown' },
  ]
})

const colorOf = (it: CatalogItem) => sleeveColor(it.group === 'bench' && it.parent ? it.parent : it.id)
const day = (d: string) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(d.slice(0, 10) + 'T12:00:00'))
const triggerText = (it: CatalogItem) => (it.trigger === 'intraday' ? 'Enters during the session' : it.trigger === 'bars' ? `Decides on each ${it.timeframe} bar` : 'Decides on the daily close')
function miniLine(it: CatalogItem) {
  if (it.group === 'shadow') return `${it.stats.pending} would-be entries · practice`
  if (it.stats.closed) return `${it.stats.closed} closed · ${it.stats.avgR == null ? '—' : (it.stats.avgR > 0 ? '+' : '') + it.stats.avgR.toFixed(2) + 'R avg'}${it.stats.open ? ` · ${it.stats.open} open` : ''}`
  if (it.stats.open || it.stats.pending) return `${it.stats.open} open · ${it.stats.pending} waiting`
  return it.startsOn && it.startsOn > new Date().toISOString().slice(0, 10) ? `starts ${day(it.startsOn)}` : 'no trades yet'
}
function resultsNote(it: CatalogItem) {
  if (it.group === 'bench') return 'Bench trades use their own virtual $10,000 per trade, so results compare on R (profit in units of the risk taken). A bench strategy earns a desk on the floor after 30+ closed trades with a good record.'
  if (it.group === 'shadow') return 'Practice only: each row is what the intraday HI52 would have bought, sized against the real portfolio. Nothing is bought; the live HI52 desk keeps trading on the close.'
  return 'R = profit in units of the risk taken (entry to stop). A few trades judge nothing; the lifecycle review needs 30.'
}
function emptyExamples(it: CatalogItem) {
  if (it.examplesFrom === 'session') return 'This desk trades index futures; its days are under Money and positions.'
  if (it.startsOn && it.startsOn > new Date().toISOString().slice(0, 10)) return `No trades yet: it starts on ${day(it.startsOn)}. The picture under How it works shows what it looks for.`
  return 'No trades yet. The picture under How it works shows what it looks for.'
}

// ---- real examples (overview) and every bench / practice trade (trades tab) ----
const examples = shallowRef<Example[]>([])
const exState = ref<'idle' | 'loading'>('idle')
const allTrades = shallowRef<Example[]>([])
const allState = ref<'idle' | 'loading'>('idle')
const shown = ref(12)
let benchRows: Promise<any[]> | null = null
let token = 0
async function examplesFor(it: CatalogItem, max: number): Promise<Example[]> {
  if (it.examplesFrom === 'paper') return fromSleeve((await lquidApi.paper(it.id)).data, max)
  if (it.examplesFrom === 'bench') { benchRows ??= lquidApi.lifecycleBench(300).then((r) => r.data ?? []).catch(() => []); return fromBench(await benchRows, it.family, max) }
  if (it.examplesFrom === 'shadow') return fromShadow((await lquidApi.hi52Shadow(Math.max(20, max))).data?.rows ?? [], max)
  return []
}
watch([sel, view], async ([it, v]) => {
  const my = ++token
  examples.value = []
  allTrades.value = []
  shown.value = 12
  if (!it || (v !== 'overview' && v !== 'trades')) return
  const forAll = v === 'trades'
  if (forAll && hasMoney.value) return // the trade board loads its own data
  const st = forAll ? allState : exState
  st.value = 'loading'
  try {
    const out = await examplesFor(it, forAll ? 300 : 3)
    if (my === token) (forAll ? allTrades : examples).value = out
  } catch { /* quiet: the empty state explains */ }
  if (my === token) st.value = 'idle'
}, { immediate: true })

onMounted(() => {
  store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
  store.loadPortfolio().catch(() => {})
  lquidApi.lifecycle().then((r) => (life.value = r.data)).catch(() => {})
  lquidApi.hi52Intraday().then((r) => (shadow.value = r.data)).catch(() => {})
})
</script>

<style scoped>
.sd-back { font-size: 13px; padding: 4px 12px; border-radius: 99px; border: 1px solid #1C3324; color: #C9D6CD; align-self: center; }
.sd-back:hover, .sd-back:focus-visible { border-color: #1FA64E; color: #EDF5EF; outline: none; }
.sd-when { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; }
.sd-wbtn { flex: 1 1 220px; text-align: left; display: flex; flex-direction: column; gap: 1px; padding: 8px 12px; border-radius: 12px; border: 1px solid #1C3324; background: rgba(7, 17, 10, .5); }
.sd-wbtn b { font-size: 13.5px; color: #EDF5EF; }
.sd-wbtn span { font-size: 12px; color: #C9D6CD; }
.sd-wbtn small { font-size: 11px; color: #8FA396; }
.sd-wbtn:hover, .sd-wbtn:focus-visible { border-color: #2c5a3c; outline: none; }
.sd-wbtn.on { border-color: rgba(31, 166, 78, .7); background: rgba(31, 166, 78, .1); }
</style>
