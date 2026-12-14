<template>
  <div class="space-y-4" data-testid="strategies">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 class="text-2xl font-semibold">Strategies</h1>
      <span class="text-sm muted">every strategy lquid runs, in plain words, with a picture of the setup and real examples · paper only · rules locked</span>
    </div>

    <!-- overview: one tile per group, click to filter -->
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="sd-tiles">
      <button v-for="t in tiles" :key="t.f" type="button" class="dx-tile" :class="{ on: filter === t.f }" @click="filter = filter === t.f ? 'all' : t.f">
        <span class="dx-tk">{{ t.label }}</span>
        <b class="dx-tv">{{ t.n }}</b>
        <span class="dx-ts">{{ t.sub }}</span>
      </button>
    </div>

    <div v-if="alloc" class="flex flex-wrap gap-1.5 text-xs" data-testid="limits">
      <span class="muted self-center pr-1">Shared portfolio limits:</span>
      <span v-for="c in limits" :key="c.k" class="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/10" :title="c.tip"><span class="muted">{{ c.k }}</span> <b class="font-semibold">{{ c.v }}</b></span>
    </div>

    <div class="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <!-- the list -->
      <aside class="space-y-3" data-testid="sd-list">
        <input v-model="q" type="search" placeholder="Find a strategy (name or code)" class="dx-search" aria-label="Find a strategy" />
        <div class="flex flex-wrap gap-1">
          <button v-for="f in FILTERS" :key="f.k" type="button" class="dx-chip" :class="{ on: filter === f.k }" @click="filter = f.k">{{ f.label }}</button>
        </div>
        <select v-model="selectedId" class="dx-select lg:hidden" aria-label="Choose a strategy">
          <optgroup v-for="g in groups" :key="g.group" :label="g.label">
            <option v-for="it in g.items" :key="it.id" :value="it.id">{{ it.code }} · {{ it.short }}</option>
          </optgroup>
        </select>
        <nav class="hidden max-h-[72vh] space-y-3 overflow-y-auto pr-1 lg:block">
          <p v-if="!catalog.length" class="text-sm muted">Loading strategies…</p>
          <p v-else-if="!groups.length" class="text-sm muted">No strategy matches.</p>
          <div v-for="g in groups" :key="g.group" class="space-y-1">
            <div class="card-title !mb-1">{{ g.label }} <span class="muted">· {{ g.items.length }}</span></div>
            <button v-for="it in g.items" :key="it.id" type="button" class="dx-item" :class="{ on: it.id === selectedId, twin: !!it.parent && it.group === 'bench' }" :data-testid="'sd-item-' + it.id" @click="pick(it.id)">
              <span class="dx-code" :style="{ borderColor: colorOf(it) }">{{ it.code }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ it.short }}</span>
                <span class="block truncate text-[11px] muted">{{ miniLine(it) }}</span>
              </span>
              <span v-if="it.side === 'short'" class="dx-mini short">short</span>
              <span v-if="it.trigger === 'intraday'" class="dx-mini live">live</span>
            </button>
          </div>
        </nav>
      </aside>

      <!-- the detail -->
      <section v-if="sel" class="min-w-0 space-y-4" data-testid="sd-detail">
        <div class="card space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="dx-code lg" :style="{ borderColor: colorOf(sel) }">{{ sel.code }}</span>
            <h2 class="min-w-0 flex-1 basis-48 text-xl font-semibold [overflow-wrap:anywhere]">{{ sel.name }}</h2>
            <span class="dx-pill" :class="sel.group">{{ sel.status }}</span>
          </div>
          <div class="flex flex-wrap gap-1.5 text-xs">
            <span class="dx-badge" :class="sel.side">{{ sel.side === 'short' ? 'Short (bets on a fall)' : 'Long (buys)' }}</span>
            <span class="dx-badge">{{ triggerText(sel) }}</span>
            <span class="dx-badge">{{ sel.timeframe }} bars</span>
            <span class="dx-badge">version {{ sel.version }}</span>
            <span v-if="sel.startsOn" class="dx-badge">forward from {{ day(sel.startsOn) }}</span>
          </div>
          <p v-if="sel.parent && parentItem" class="text-sm">
            <span class="muted">Paired with </span>
            <button type="button" class="dx-link" @click="pick(parentItem.id)">{{ parentItem.code }} · {{ parentItem.short }}</button>
            <span class="muted"> ({{ parentItem.trigger === 'close' ? 'the same rules, decided on the close' : 'its parent' }}), so the two can be compared.</span>
          </p>
          <p v-if="twins.length" class="text-sm">
            <span class="muted">Also runs as: </span>
            <template v-for="(t, k) in twins" :key="t.id"><button type="button" class="dx-link" @click="pick(t.id)">{{ t.code }} · {{ t.short }}</button><span v-if="k < twins.length - 1" class="muted">, </span></template>
          </p>
        </div>

        <div v-if="art" class="card space-y-2" data-testid="sd-art">
          <h3 class="card-title !mb-0">The setup, drawn</h3>
          <StrategyArt :spec="art" />
        </div>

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
            <RouterLink v-if="sel.group === 'portfolio' || sel.group === 'intraday'" :to="`/paper?s=${sel.id}`" class="ml-auto text-xs text-lq-soft hover:underline">Full results →</RouterLink>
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
          <h3 class="card-title !mb-0">Real examples</h3>
          <p v-if="exState === 'loading'" class="text-sm muted">Loading examples…</p>
          <p v-else-if="!examples.length" class="text-sm muted">{{ emptyExamples(sel) }}</p>
          <div v-else class="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            <ExampleCard v-for="e in examples" :key="e.symbol + (e.entryDate ?? '')" :ex="e" />
          </div>
        </div>

        <details class="card" data-testid="sd-rules">
          <summary class="cursor-pointer select-none card-title !mb-0">The exact rules (locked)</summary>
          <div v-if="sel.rulesText" class="mt-3 grid gap-4 md:grid-cols-2">
            <div><div class="dx-sub">Entry</div><ol class="dx-ol"><li v-for="x in sel.rulesText.entry" :key="x">{{ x }}</li></ol></div>
            <div><div class="dx-sub">Exit</div><ul class="list-disc space-y-1.5 pl-5 text-sm"><li v-for="x in sel.rulesText.exit" :key="x">{{ x }}</li></ul></div>
          </div>
          <details class="mt-3 text-xs muted"><summary class="cursor-pointer select-none">Sources and notes</summary>
            <ul class="mt-2 list-disc space-y-1 pl-5"><li v-for="x in [...sel.source, ...(sel.rulesText?.notes || [])]" :key="x">{{ x }}</li></ul>
          </details>
        </details>
      </section>
      <section v-else class="card muted">Pick a strategy on the left.</section>
    </div>

    <details v-if="store.compare?.length" class="card">
      <summary class="cursor-pointer select-none card-title !mb-0">Compare the portfolio desks side by side</summary>
      <div class="mt-3"><CompareTable :rows="store.compare.filter((r: any) => r.sleeve)" /></div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useLquidStore } from '../stores/lquid'
import { lquidApi } from '../api'
import CompareTable from '../components/CompareTable.vue'
import StrategyArt from '../components/strategy/StrategyArt.vue'
import ExampleCard from '../components/strategy/ExampleCard.vue'
import { sleeveColor } from '../lib/sleeves'
import { pct } from '../format'
import { strategyAnchor } from '../lib/stocknav'
import { buildCatalog, filterCatalog, grouped, type CatalogItem, type Filter } from '../lib/strategyGuide'
import { artFor } from '../lib/strategyArt'
import { fromBench, fromShadow, fromSleeve, type Example } from '../lib/strategyExamples'

const store = useLquidStore()
const route = useRoute()
const router = useRouter()
const life = shallowRef<any>(null)
const shadow = shallowRef<any>(null)
const q = ref('')
const filter = ref<Filter>('all')
const selectedId = ref<string>('')

const FILTERS: { k: Filter; label: string }[] = [
  { k: 'all', label: 'All' }, { k: 'portfolio', label: 'Portfolio' }, { k: 'intraday', label: 'Intraday desks' }, { k: 'bench', label: 'Bench' },
  { k: 'intradayTrigger', label: 'Enters during the day' }, { k: 'short', label: 'Shorts' }, { k: 'shadow', label: 'Practice' },
]
const catalog = computed<CatalogItem[]>(() => buildCatalog({ status: store.status, compare: store.compare ?? [], life: life.value, shadow: shadow.value }))
const groups = computed(() => grouped(filterCatalog(catalog.value, filter.value, q.value)))
const sel = computed(() => catalog.value.find((x) => x.id === selectedId.value) ?? null)
const parentItem = computed(() => (sel.value?.parent ? catalog.value.find((x) => x.family === sel.value!.parent && x.group !== 'shadow' && x.id !== sel.value!.id) ?? null : null))
const twins = computed(() => (sel.value ? catalog.value.filter((x) => x.parent === sel.value!.family && x.id !== sel.value!.id) : []))
const art = computed(() => (sel.value?.guide ? artFor(sel.value.guide.art) : null))

const tiles = computed(() => {
  const n = (g: string) => catalog.value.filter((x) => x.group === g).length
  return [
    { f: 'portfolio' as Filter, label: 'Portfolio desks', n: n('portfolio'), sub: 'trade the shared $10,000' },
    { f: 'intraday' as Filter, label: 'Intraday desks', n: n('intraday'), sub: '1h, 4h and futures' },
    { f: 'bench' as Filter, label: 'Bench', n: n('bench'), sub: 'own paper ledger, off the floor' },
    { f: 'shadow' as Filter, label: 'Practice', n: n('shadow'), sub: 'records only, changes nothing' },
  ]
})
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
const tone = (x: number | null) => (x == null ? '' : x > 0 ? 'up' : x < 0 ? 'down' : '')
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
  if (it.examplesFrom === 'session') return 'This desk trades index futures; its days are on the Sleeves page.'
  if (it.startsOn && it.startsOn > new Date().toISOString().slice(0, 10)) return `No trades yet: it starts on ${day(it.startsOn)}. The picture above shows what it looks for.`
  return 'No trades yet. The picture above shows what it looks for.'
}

// selection follows the URL hash (#s-<id>), so links from stock pages keep working
function pick(id: string) {
  selectedId.value = id
  router.replace({ hash: '#' + strategyAnchor(id) }).catch(() => {})
}
watch([() => route.hash, () => catalog.value.length], ([h]) => {
  const id = h && h.startsWith('#s-') ? decodeURIComponent(h.slice(3)) : ''
  if (id && catalog.value.some((x) => x.id === id)) selectedId.value = id
  else if (!selectedId.value && catalog.value.length) selectedId.value = catalog.value[0].id
}, { immediate: true })
watch(selectedId, (id) => { if (id && route.hash !== '#' + strategyAnchor(id)) router.replace({ hash: '#' + strategyAnchor(id) }).catch(() => {}) })

// real examples for the selected strategy
const examples = shallowRef<Example[]>([])
const exState = ref<'idle' | 'loading'>('idle')
let benchRows: Promise<any[]> | null = null
let token = 0
watch(sel, async (it) => {
  const my = ++token
  examples.value = []
  if (!it) return
  exState.value = 'loading'
  try {
    let out: Example[] = []
    if (it.examplesFrom === 'paper') out = fromSleeve((await lquidApi.paper(it.id)).data)
    else if (it.examplesFrom === 'bench') { benchRows ??= lquidApi.lifecycleBench(300).then((r) => r.data ?? []).catch(() => []); out = fromBench(await benchRows, it.family) }
    else if (it.examplesFrom === 'shadow') out = fromShadow((await lquidApi.hi52Shadow(20)).data?.rows ?? [])
    if (my === token) examples.value = out
  } catch { /* quiet: the empty state explains */ }
  if (my === token) exState.value = 'idle'
}, { immediate: true })

onMounted(() => {
  store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
  lquidApi.lifecycle().then((r) => (life.value = r.data)).catch(() => {})
  lquidApi.hi52Intraday().then((r) => (shadow.value = r.data)).catch(() => {})
})
</script>
