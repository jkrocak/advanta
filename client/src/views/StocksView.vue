<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 class="text-2xl font-semibold">Stocks</h1>
      <span class="text-sm muted" data-testid="asof"><span v-if="stale" class="pill mr-1 text-lq-text bg-white/10 ring-white/25">stale</span>{{ rowsAll.length }} stocks · {{ asOfShort }}</span>
    </div>

    <MarketTabs />
    <PageGuide id="stocks" />
    <!-- presets + saved views -->
    <div class="-mx-3 flex items-center gap-2 overflow-x-auto px-3 pb-1 text-sm sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0">
      <span class="muted text-xs uppercase tracking-wider">Views</span>
      <button v-for="p in PRESETS" :key="p.id" :title="p.tip" class="rounded-full px-3 py-1 ring-1 ring-lq-line hover:bg-white/5" :class="isPreset(p) ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" @click="applyQuery(p.q)">{{ p.label }}</button>
      
      <button v-for="v in saved" :key="v.name" class="group rounded-full px-3 py-1 ring-1 ring-white/20 text-lq-text hover:bg-white/5" :title="'Saved view: ' + v.qs" @click="applyQuery(parse(v.qs))">{{ v.name }}<span class="ml-1.5 opacity-40 hover:opacity-100" title="Delete this saved view" @click.stop="delView(v.name)">×</span></button>
      <button class="rounded-full px-3 py-1 text-lq-muted ring-1 ring-dashed ring-lq-line hover:bg-white/5" title="Save the current filters and sort as a view. Stored in this browser only (not synced to other devices)." @click="saveView">＋ Save view</button>
    </div>

    <!-- Top 10 / All, and the sort -->
    <div class="flex flex-wrap items-center gap-2 text-sm" data-testid="viewbar">
      <div class="inline-flex rounded-full p-0.5 ring-1 ring-lq-line" title="Top 10: in a trade first, then closest to a signal">
        <button class="rounded-full px-3 py-1" :class="top ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" data-testid="view-top" @click="setView('')">Top 10</button>
        <button class="rounded-full px-3 py-1" :class="!top ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" data-testid="view-all" @click="setView('all')">All {{ filtered.length }}</button>
      </div>
      <span class="muted text-xs">Sort</span>
      <div class="inline-flex rounded-full p-0.5 ring-1 ring-lq-line">
        <button class="rounded-full px-3 py-1" :class="sortMode === 'closest' ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" data-testid="sort-closest" @click="setSort('closest')">Closest</button>
        <button class="rounded-full px-3 py-1" :class="sortMode === 'az' ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" data-testid="sort-az" @click="setSort('az')">A–Z</button>
      </div>
      <div class="hidden rounded-full p-0.5 ring-1 ring-lq-line sm:inline-flex" title="Cards: one tile per stock. Table: every column, sortable, with CSV export.">
        <button class="rounded-full px-3 py-1" :class="layout === 'cards' ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" data-testid="lay-cards" @click="setLayout('cards')">Cards</button>
        <button class="rounded-full px-3 py-1" :class="layout === 'table' ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" data-testid="lay-table" @click="setLayout('table')">Table</button>
      </div>
    </div>

    <!-- active filters, result count, reset -->
    <div class="flex flex-wrap items-center gap-2 text-sm" data-testid="chips">
      <span class="font-semibold" data-testid="shown">{{ top ? `Top ${shownRows.length}` : filtered.length }} of {{ rowsAll.length }} shown</span>
      <span v-if="activeCount(filters)" class="pill text-lq-soft bg-lq-green/15 ring-lq-green/40" data-testid="active-count">{{ activeCount(filters) }} filter{{ activeCount(filters) > 1 ? 's' : '' }} active</span>
      <button v-for="c in chips" :key="c.key" class="rounded-full bg-white/5 px-2.5 py-0.5 text-xs ring-1 ring-lq-line hover:bg-white/10" :title="'Remove this filter'" @click="set(c.key, '')">{{ c.label }} <span class="opacity-60">×</span></button>
      <button v-if="activeCount(filters)" class="btn-ghost !px-2.5 !py-0.5 text-xs" data-testid="reset-all" @click="applyQuery({})">Reset all filters</button>
    </div>

    <!-- filters -->
    <details class="card !p-3" :open="wide">
      <summary class="cursor-pointer select-none text-sm font-semibold sm:hidden">Filters <span v-if="activeCount(filters)" class="pill ml-1 text-lq-soft bg-lq-green/15 ring-lq-green/40">{{ activeCount(filters) }}</span></summary>
      <div class="mt-3 grid grid-cols-2 gap-2 text-sm sm:mt-0 md:grid-cols-4 xl:grid-cols-6">
        <label class="col-span-2 md:col-span-2">
          <span class="lbl">Search ticker or name <kbd class="ml-1 rounded border border-lq-line px-1 text-[10px]">/</kbd></span>
          <input ref="search" v-model="qText" placeholder="e.g. NVDA or Astera" class="inp" @keydown.esc="qText = ''" />
        </label>
        <label><span class="lbl">Signal</span>
          <select :value="filters.sig || ''" class="inp" @change="set('sig', val($event))"><option value="">Any state</option><option value="any">Any strategy signalling</option><option v-for="s in store.strategies" :key="s.id" :value="s.id">{{ s.short }} signal</option></select></label>
        <label><span class="lbl">News</span>
          <select :value="filters.news || ''" class="inp" @change="set('news', val($event))"><option value="">Any</option><option value="veto">Buy veto (bad news)</option><option value="absorbed">Absorbed bad news</option><option value="bad">Any bad-category news</option><option value="clean">No bad news</option></select></label>
        <label><span class="lbl">Trend (200-day)</span>
          <select :value="filters.trend || ''" class="inp" @change="set('trend', val($event))"><option value="">Any</option><option value="up">Above</option><option value="down">Below</option></select></label>
        <label><span class="lbl">RSI(2) at most</span>
          <input type="number" min="0" max="100" :value="filters.rsi ?? ''" placeholder="e.g. 10" class="inp" @input="set('rsi', val($event))" /></label>
        <label><span class="lbl">Sector</span>
          <select :value="filters.sec || ''" class="inp" @change="set('sec', val($event))"><option value="">All</option><option v-for="s in sectors" :key="s" :value="s">{{ s }}</option></select></label>
        <label><span class="lbl">Size</span>
          <select :value="filters.size || ''" class="inp" @change="set('size', val($event))"><option value="">All</option><option v-for="b in sizes" :key="b[0]" :value="b[0]">{{ b[1] }}</option></select></label>
        <label><span class="lbl">Min $ volume (M/day)</span>
          <input type="number" min="0" :value="filters.adv ?? ''" placeholder="e.g. 500" class="inp" @input="set('adv', val($event))" /></label>
        <label><span class="lbl" :title="T.stage">Stage (draft)</span>
          <select :value="filters.stg || ''" class="inp" @change="set('stg', val($event))"><option value="">All</option><option v-for="(l, k) in STAGE_LABEL" :key="k" :value="k">{{ l }}</option></select></label>
        <label><span class="lbl">Phase</span>
          <select :value="filters.ph || ''" class="inp" @change="set('ph', val($event))"><option value="">All</option><option v-for="p in phases" :key="p" :value="p">{{ p }}</option></select></label>
        <label class="flex items-end gap-2 pb-1.5"><input type="checkbox" :checked="!!filters.held" @change="set('held', ($event.target as HTMLInputElement).checked ? '1' : '')" /> <span>Held</span></label>
        <label class="flex items-end gap-2 pb-1.5"><input type="checkbox" :checked="!!filters.fav" @change="set('fav', ($event.target as HTMLInputElement).checked ? '1' : '')" /> <span>★ Favourites <span class="muted text-[10px]">(this browser only)</span></span></label>
        <div class="relative col-span-2 flex items-end justify-end md:col-span-1">
          <button class="btn-ghost !py-1 text-xs" @click="colMenu = !colMenu">Columns ▾</button>
          <div v-if="colMenu" class="absolute right-0 top-full z-30 mt-1 max-h-80 w-56 overflow-y-auto rounded-xl border border-lq-line bg-lq-deep p-2 shadow-xl">
            <label v-for="c in allCols" :key="c.key" class="flex items-center gap-2 px-2 py-1 text-sm hover:bg-white/5"><input type="checkbox" :checked="visible.has(c.key)" :disabled="c.key === 'symbol'" @change="toggleCol(c.key)" /> {{ c.label }}</label>
            <button class="mt-1 w-full px-2 py-1 text-left text-xs text-lq-muted underline" @click="resetCols">Reset columns</button>
          </div>
        </div>
      </div>
    </details>

    <!-- phone: one tile per stock -->
    <div :class="layout === 'cards' ? 'sv-cards' : 'space-y-2 sm:hidden'" data-testid="stock-tiles">
      <p v-if="!scan && !err" class="card muted text-sm">Loading…</p>
      <p v-else-if="err" class="card text-sm text-rose-300">{{ err }}</p>
      <p v-else-if="!phoneRows.length" class="card text-center text-sm muted">No stocks match these filters.</p>
      <article v-for="r in phoneRows" :key="r.symbol" class="rounded-xl bg-white/[0.03] p-3 ring-1 ring-lq-line" data-testid="stock-tile" @click="openStock(r.symbol, phoneAll)">
        <div class="flex items-center gap-2.5">
          <button class="text-lg leading-none" :class="favs.has(r.symbol) ? 'text-amber-300' : 'text-lq-muted/40'" @click.stop="toggleFav(r.symbol)">{{ favs.has(r.symbol) ? '★' : '☆' }}</button>
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline gap-2"><span class="text-base font-semibold">{{ r.symbol }}</span><span v-if="r.lowConfidence" class="rounded bg-white/10 px-1 text-[10px] muted" title="Under 2 years of history: low confidence">&lt;2y</span><span class="truncate text-xs muted">{{ r.name }}</span></div>
          </div>
          <Sparkline v-if="(spk[r.symbol] || []).length > 2" :points="spk[r.symbol]" :w="84" :h="28" :tone="trendOf(spk[r.symbol])" :title="`Last ${spk[r.symbol].length} closes`" />
          <div class="text-right"><div class="font-semibold tabular-nums">{{ usd(r.close) }}</div><div class="text-xs tabular-nums" :class="r.change1d >= 0 ? 'up' : 'down'">{{ pct(r.change1d, 1, true) }}</div></div>
        </div>
        <div class="mt-2 flex items-center justify-between gap-2">
          <button class="inline-flex min-w-0 items-center gap-2 rounded-full px-2.5 py-1 text-xs ring-1" :class="CHIP_CLASS[chipOf(r).tone]" data-testid="strategy-chip" @click.stop="sheet = r">
            <span v-if="r.inTrade" class="font-semibold">In trade</span>
            <template v-if="r.closest && !r.inTrade || r.inTrade && r.closest"><span class="h-2 w-2 shrink-0 rounded-full" :style="{ background: sleeveColor((r.inTrade ? r.inTrade.sleeves[0] : r.closest.id)) }" /><span class="truncate">{{ shortOf(r.inTrade ? r.inTrade.sleeves[0] : r.closest.id) }}</span></template>
            <ClosenessBar v-if="!r.inTrade && r.closest" :met="r.closest.met" :of="r.closest.of" />
          </button>
          <span v-if="r.stage" class="truncate rounded-full px-2 py-0.5 text-[11px] ring-1" :class="STAGE_CLASS[r.stage]">{{ STAGE_LABEL[r.stage] }}</span>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] muted">
          <span :class="r.aboveSma200 ? 'up' : 'down'" :title="T.trend">{{ r.aboveSma200 ? '▲ above 200-day' : '▼ below 200-day' }}</span>
          <span v-if="r.rsi2 != null" :title="T.rsi2">RSI(2) <b class="text-lq-text" :class="{ up: r.rsi2 < 5 }">{{ num(r.rsi2, 0) }}</b></span>
          <span v-if="r.sector" class="truncate">{{ r.sector }}</span>
          <span v-if="r.news?.veto" class="pill text-rose-300 bg-white/5 ring-white/10">news veto</span>
        </div>
      </article>
      <button v-if="!top && phoneAll.length > phoneMax" class="btn-ghost w-full text-sm" @click="phoneMax += 50">Show 50 more ({{ phoneAll.length - phoneMax }} left)</button>
    </div>

    <div class="card hidden overflow-hidden p-0" :class="{ 'sm:block': layout === 'table' }">
      <DataTable ref="table" :cols="cols" :rows="shownRows" :default-sort="top ? null : { key: 'symbol', dir: 'asc' }" :loading="!scan && !err" :error="err" csv-name="lquid-stocks" :row-key="(r: any) => r.symbol" clickable empty-text="No stocks match these filters. Clear a filter or pick another view." @row="(r: any) => openStock(r.symbol, table?.sorted ?? shownRows)">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'fav'"><button class="text-base leading-none" :class="favs.has(row.symbol) ? 'text-amber-300' : 'text-lq-muted/40 hover:text-amber-200'" :title="favs.has(row.symbol) ? 'Remove from favourites' : 'Add to favourites'" @click.stop="toggleFav(row.symbol)">{{ favs.has(row.symbol) ? '★' : '☆' }}</button></template>
          <template v-else-if="col.key === 'symbol'">{{ row.symbol }}<span v-if="row.added" class="ml-1 text-[10px] font-normal muted" title="Added in universe_v1 (2026-12-02); signals from 2026-12-03 on">new</span><span v-if="held.has(row.symbol)" class="ml-1 text-[10px] font-normal text-lq-text" title="Open position in the paper portfolio">●</span><span v-if="row.lowConfidence" class="ml-1 rounded bg-white/10 px-1 text-[10px] font-normal muted" :title="`Only ${row.historyYears?.toFixed(1)} years of history: low confidence. Cipher reads (monthly/weekly WaveTrend, 3-year shelf) are not trusted and never traded.`">&lt;2y</span></template>
          <template v-else-if="col.key === 'strategy'"><button class="inline-flex items-center gap-2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs ring-1" :class="CHIP_CLASS[chipOf(row).tone]" :title="chipOf(row).title" data-testid="strategy-chip" @click.stop="sheet = row"><template v-if="row.inTrade"><span class="font-semibold">In trade</span><span class="muted">{{ shortOf(row.inTrade.sleeves[0]) }}</span></template><template v-else-if="row.closest"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(row.closest.id) }" />{{ shortOf(row.closest.id) }}<ClosenessBar :met="row.closest.met" :of="row.closest.of" label /></template><template v-else>—</template></button></template>
          <template v-else-if="col.key === 'phase'"><PhasePill :phase="row.phase" /></template>
          <template v-else-if="col.key === 'stage'"><span v-if="row.stage" class="pill whitespace-nowrap" :class="STAGE_CLASS[row.stage]">{{ STAGE_LABEL[row.stage] }}</span><span v-else class="muted">n/a</span></template>
          <template v-else-if="col.key.startsWith('st:')">
            <span v-if="strategyCell(row, col.key.slice(3)).state === 'signal'" class="pill text-lq-soft bg-white/5 ring-lq-green/50">signal</span>
            <span v-else class="muted">{{ strategyCell(row, col.key.slice(3)).text }}</span>
          </template>
          <template v-else-if="col.key === 'chg'"><span :class="row.change1d >= 0 ? 'up' : 'down'">{{ pct(row.change1d, 1, true) }}</span></template>
          <template v-else-if="col.key === 'rsi2'"><span :class="row.rsi2 < 5 ? 'up' : ''">{{ num(row.rsi2, 1) }}</span></template>
          <template v-else-if="col.key === 'trend'"><span :class="row.aboveSma200 ? 'up' : 'down'">{{ row.aboveSma200 ? 'yes' : 'no' }}</span></template>
          <template v-else-if="col.key === 'newsState'">
            <span v-if="row.news?.veto" class="pill text-rose-300 bg-white/5 ring-white/10">veto</span>
            <span v-else-if="row.news?.absorption" class="pill text-lq-text/80 bg-white/5 ring-white/10">absorbed</span>
            <span v-else-if="row.news" class="muted">—</span><span v-else class="muted">n/a</span>
          </template>
          <template v-else-if="col.key === 'name'"><span class="block max-w-[14rem] truncate" :title="row.name">{{ row.name ?? '—' }}</span></template>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>
    <!-- strategy sheet: every strategy's score and what is missing (tap a chip) -->
    <div v-if="sheet" class="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" data-testid="sheet" @click.self="sheet = null">
      <div class="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border border-lq-line bg-lq-deep p-4 sm:max-w-lg sm:rounded-2xl">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-lg font-semibold">{{ sheet.symbol }} <span class="muted text-sm font-normal">{{ sheet.name }}</span></div>
            <div class="muted text-xs">{{ scan?.date }} close · closest first</div>
          </div>
          <button class="btn-ghost !px-2.5 !py-0.5" @click="sheet = null">Close</button>
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5 text-xs">
          <span v-if="sheet.inTrade" class="pill text-lq-soft bg-white/5 ring-lq-green/50">In trade</span>
          <span v-if="sheet.lowConfidence" class="pill text-lq-muted bg-white/5 ring-white/10" title="Cipher reads need more history; never traded">only {{ sheet.historyYears?.toFixed(1) }} y of history · Cipher not trusted</span>
        </div>
        <ul class="mt-3 space-y-2">
          <li v-for="x in sheetRows" :key="x.id" class="rounded-lg bg-white/5 p-2 text-sm">
            <div class="flex items-center justify-between gap-2">
              <span class="flex items-center gap-2"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(x.id) }"></span>{{ x.short }}</span>
              <span class="whitespace-nowrap">
                <span v-if="x.signal" class="pill text-lq-soft bg-white/5 ring-lq-green/50">signal</span>
                <span v-else-if="x.lowConfidence" class="pill text-lq-muted bg-white/5 ring-white/10">low confidence</span>
                <ClosenessBar :met="x.met" :of="x.of" label class="ml-1" />
              </span>
            </div>
            <div v-if="x.missing.length" class="mt-1.5 flex flex-wrap gap-1"><span v-for="(m, k) in x.missing" :key="k" class="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] muted" :title="`${m.rule}: ${m.value}`">✕ {{ shortRule(m.rule) }}</span></div>
            <div v-else-if="!x.signal" class="muted mt-1 text-xs" :title="notSignalWhy(x)">All met · not a paper signal</div>
          </li>
        </ul>
        <button class="btn-ghost mt-3 inline-block text-sm" @click="openStock(sheet.symbol, wide ? (table?.sorted ?? shownRows) : phoneAll)">Open {{ sheet.symbol }} →</button>
      </div>
    </div>
    <details class="text-xs muted"><summary class="cursor-pointer select-none">About this list</summary><p class="mt-2">Chip = closest strategy (most entry conditions met; ties go to the older one). Conditions are counted, not distances. &lt;2y = under 2 years of history. Sector, size and market cap: Nasdaq quote data {{ factsText }}. End-of-day data, not a live feed. Favourites, saved views and column choices stay in this browser.</p></details>
</div>
</template>

<script setup lang="ts">
import PageGuide from '../components/ui/PageGuide.vue'
import Sparkline from '../components/Sparkline.vue'
import MarketTabs from '../components/layout/MarketTabs.vue'
import { computed, onMounted, onBeforeUnmount, ref, watch, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { lquidApi } from '../api'
import DataTable from '../components/DataTable.vue'
import PhasePill from '../components/PhasePill.vue'
import { useLquidStore } from '../stores/lquid'
import { usd, pct, num } from '../format'
import { mergeQuery, pickQuery, type Col } from '../lib/table'
import { METRIC_TIPS as T, PAPER_NOTE } from '../lib/metrics'
import { makeNav } from '../lib/stocknav'
import ClosenessBar from '../components/ClosenessBar.vue'
import { sleeveColor } from '../lib/sleeves'
import { activeCount, CHIP_CLASS, closestChip, COLS_KEY, FAV_KEY, FILTER_KEYS, filterChips, matches, PRESETS, SAVED_KEY, strategyCell, STAGE_CLASS, STAGE_LABEL, type Filters, type Preset } from '../lib/screener'

const store = useLquidStore()
const route = useRoute()
const router = useRouter()
const status = computed(() => store.status)
const scan = ref<any>(null)
const err = ref('')
const search = ref<HTMLInputElement>()
const colMenu = ref(false)
const wide = ref(typeof window === 'undefined' || window.innerWidth >= 640)

const rowsAll = computed<any[]>(() => scan.value?.rows || [])
const filters = computed<Filters>(() => pickQuery(route.query, [...FILTER_KEYS]) as Filters)
const sectors = computed(() => [...new Set(rowsAll.value.map((r) => r.sector).filter(Boolean))].sort() as string[])
const phases = computed(() => [...new Set(rowsAll.value.map((r) => r.phase).filter(Boolean))].sort() as string[])
const sizes: [string, string][] = [['mega', 'Mega (≥ $200B)'], ['large', 'Large (≥ $10B)'], ['mid', 'Mid (≥ $2B)'], ['small', 'Small (≥ $300M)'], ['micro', 'Micro']]

// browser-local state
const load = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d } catch { return d } }
const favs = ref(new Set<string>(load<string[]>(FAV_KEY, [])))
const saved = ref<{ name: string; qs: string }[]>(load(SAVED_KEY, []))
const held = computed(() => new Set<string>([...(store.compare || []).flatMap((r: any) => r.openSymbols || []), ...rowsAll.value.filter((r) => r.inTrade).map((r) => r.symbol)]))
const ctx = computed(() => ({ held: held.value, favs: favs.value }))
function toggleFav(s: string) {
  const n = new Set(favs.value)
  n.has(s) ? n.delete(s) : n.add(s)
  favs.value = n
  localStorage.setItem(FAV_KEY, JSON.stringify([...n]))
}

// open a stock and hand it the list in shown order (filters + sort + page), for Back to list and prev / next
const table = ref<any>(null)
function openStock(sym: string, list: any[]) {
  router.push({ path: `/stocks/${sym}`, state: { lqNav: makeNav(route.query, list.map((r) => r.symbol)) } as any })
}

const filtered = computed(() => rowsAll.value.filter((r) => matches(r, filters.value, ctx.value)))

// Top 10 (default): rows arrive in the fixed closest order (in a trade, fraction met, older strategy, A–Z)
const top = computed(() => route.query.view !== 'all')
const shownRows = computed(() => (top.value ? filtered.value.slice(0, 10) : filtered.value))
const sortMode = computed(() => (route.query.sort === 'symbol' ? 'az' : route.query.sort === 'strategy' || (top.value && !route.query.sort) ? 'closest' : route.query.sort ? 'other' : 'az'))
function setView(v: string) { router.replace({ query: mergeQuery(route.query, { view: v || undefined, page: undefined }) }) }
function setSort(m: 'closest' | 'az') { router.replace({ query: mergeQuery(route.query, m === 'az' ? { sort: 'symbol', dir: 'asc', page: undefined } : { sort: 'strategy', dir: 'desc', page: undefined }) }) }
const shortOf = (id: string) => store.strategies.find((s: any) => s.id === id)?.short ?? (store.compare || []).find((r: any) => r.id === id)?.short ?? id
const chipOf = (row: any) => closestChip(row, shortOf)
const sheet = ref<any>(null)
const shortRule = (r: string) => String(r).replace(/^Daily: /, '').split(/[:(]/)[0].trim().slice(0, 38)
// phone tiles: same order as the table (Top 10 = server order; All = A–Z unless Closest)
const phoneMax = ref(50)
const phoneAll = computed(() => (top.value ? shownRows.value : sortMode.value === 'closest' ? filtered.value : [...filtered.value].sort((a, b) => a.symbol.localeCompare(b.symbol))))
// Cards or Table on wider screens (phones always get cards): Top 10 opens as cards, All as the table; ?lay= overrides
const layout = computed<'cards' | 'table'>(() => (route.query.lay === 'cards' || route.query.lay === 'table' ? (route.query.lay as 'cards' | 'table') : top.value ? 'cards' : 'table'))
function setLayout(v: 'cards' | 'table') { router.replace({ query: mergeQuery(route.query, { lay: v }) }) }
// small price line per card: the last 30 closes, fetched in one batch for the cards on screen
const spk = reactive<Record<string, number[]>>({})
const spkAsked = new Set<string>()
const trendOf = (p: number[]) => (p.length > 1 ? (p[p.length - 1] >= p[0] ? 'up' : 'down') : null)
function loadSpk(syms: string[]) {
  const todo = syms.filter((x) => !spkAsked.has(x))
  if (!todo.length) return
  todo.forEach((x) => spkAsked.add(x))
  lquidApi.sparks(todo, 30).then((r) => Object.assign(spk, r.data || {})).catch(() => todo.forEach((x) => spkAsked.delete(x)))
}
const phoneRows = computed(() => (top.value ? phoneAll.value : phoneAll.value.slice(0, phoneMax.value)))
watch(phoneRows, (rows) => loadSpk(rows.map((r: any) => r.symbol)), { immediate: true })
const sheetRows = computed(() => {
  const r = sheet.value
  if (!r) return []
  return store.strategies
    .map((s: any, k: number) => ({ id: s.id, short: s.short, k, ...(r.strategies?.[s.id] ?? { met: 0, of: 0, missing: [], signal: false }) }))
    .filter((x: any) => x.of > 0)
    .sort((a: any, b: any) => Number(!!a.lowConfidence) - Number(!!b.lowConfidence) || b.met / b.of - a.met / a.of || a.k - b.k)
})
function notSignalWhy(x: any) {
  const s = store.strategies.find((c: any) => c.id === x.id)
  if (x.lowConfidence) return 'low confidence (under 2 years of history)'
  if (s?.startsOn && scan.value?.date < s.startsOn) return `this strategy starts on the ${s.startsOn} close`
  if (sheet.value?.added) return 'stock added in universe_v1; it trades from its effective date'
  return 'a rule outside the checklist (data readiness) is not met'
}
const chips = computed(() => filterChips(filters.value, store.strategies))

// debounced search (150 ms) mirrored to the URL
const qText = ref(String(route.query.q ?? ''))
let qTimer: any
watch(qText, (v) => { clearTimeout(qTimer); qTimer = setTimeout(() => { if ((filters.value.q || '') !== v) set('q', v) }, 150) })
watch(() => route.query.q, (v) => { const n = String(v ?? ''); if (n !== qText.value) qText.value = n })

// data freshness: last scan time, stale when the latest daily run failed or the scan is behind the latest bars
const lastDaily = computed(() => (store.status?.jobs || []).find((j: any) => j.name === 'daily'))
const stale = computed(() => !!scan.value && ((lastDaily.value && lastDaily.value.status !== 'ok' && lastDaily.value.status !== 'running') || (!!store.status?.market?.date && scan.value.date < store.status.market.date)))
const ct = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
const asOfShort = computed(() => (scan.value ? `${new Date(scan.value.date + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' })} close` : 'loading'))
const asOfText = computed(() => {
  if (!scan.value) return 'Loading…'
  const bits = [`Data as of ${scan.value.date} close (end-of-day bars)`, `scan computed ${ct(scan.value.createdAt)}`]
  if (stale.value) bits.push(lastDaily.value && lastDaily.value.status !== 'ok' ? `last nightly run ${lastDaily.value.status}: results may be out of date` : 'scan is older than the latest bars: results may be out of date')
  return bits.join(' · ')
})
const factsText = computed(() => (scan.value?.companyFactsAsOf ? `(as of ${ct(scan.value.companyFactsAsOf)})` : '(date unknown)'))

function set(k: string, v: string) {
  router.replace({ query: mergeQuery(route.query, { [k]: v || undefined, page: undefined }) })
}
const val = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value
function applyQuery(q: Record<string, string | undefined>) {
  const keep = Object.fromEntries(Object.entries(route.query).filter(([k]) => !(FILTER_KEYS as readonly string[]).includes(k) && k !== 'page'))
  router.replace({ query: { ...keep, ...(q as any) } })
}
const parse = (qs: string) => Object.fromEntries(new URLSearchParams(qs)) as Record<string, string>
const isPreset = (p: Preset) => { const f = filters.value as any; const keys = FILTER_KEYS.filter((k) => f[k]); return keys.length === Object.keys(p.q).length && Object.entries(p.q).every(([k, v]) => f[k] === v) }
function saveView() {
  const name = (window.prompt('Name this view (filters + sort are saved in this browser):') || '').trim()
  if (!name) return
  const q = pickQuery(route.query, [...FILTER_KEYS, 'view', 'sort', 'dir', 'ps'])
  const qs = new URLSearchParams(q as any).toString()
  saved.value = [...saved.value.filter((v) => v.name !== name), { name, qs }]
  localStorage.setItem(SAVED_KEY, JSON.stringify(saved.value))
}
function delView(name: string) {
  saved.value = saved.value.filter((v) => v.name !== name)
  localStorage.setItem(SAVED_KEY, JSON.stringify(saved.value))
}

// columns
const stratCols = computed<Col[]>(() =>
  store.strategies.map((s: any) => ({
    key: 'st:' + s.id, label: s.short, tip: T.strategy(s.name), align: 'left',
    get: (r: any) => strategyCell(r, s.id).score,
    csv: (r: any) => strategyCell(r, s.id).text,
  })),
)
const money = (x: number | null) => (x == null ? '—' : x >= 1e12 ? (x / 1e12).toFixed(2) + 'T' : x >= 1e9 ? (x / 1e9).toFixed(1) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(0) + 'M' : x.toFixed(0))
const yn = (v: any) => (v == null ? null : v ? 'yes' : 'no')
const allCols = computed<Col[]>(() => [
  { key: 'fav', label: '★', tip: T.fav, get: (r: any) => favs.value.has(r.symbol), csv: (r: any) => (favs.value.has(r.symbol) ? 'yes' : 'no'), default: true },
  { key: 'symbol', label: 'Stock', tip: T.symbol, get: (r: any) => r.symbol, default: true, sticky: true },
  { key: 'name', label: 'Company', tip: T.name, get: (r: any) => r.name, default: true },
  { key: 'sector', label: 'Sector', tip: T.sector, get: (r: any) => r.sector },
  { key: 'industry', label: 'Industry', tip: T.industry, get: (r: any) => r.industry },
  { key: 'size', label: 'Size', tip: T.size, get: (r: any) => r.sizeBucket },
  { key: 'mcap', label: 'Mkt cap', unit: 'USD', tip: T.mcap, get: (r: any) => r.marketCap, fmt: (v: any) => (v == null ? '—' : '$' + money(v)), align: 'right' },
  { key: 'adv', label: '$ vol/day', unit: 'USD', tip: T.adv, get: (r: any) => r.adv50, fmt: (v: any) => (v == null ? '—' : '$' + money(v)), align: 'right' },
  { key: 'close', label: 'Close', unit: 'USD', tip: T.close, get: (r: any) => r.close, fmt: (v: any) => usd(v), align: 'right', default: true },
  { key: 'chg', label: '1d', unit: '%', tip: T.change1d, get: (r: any) => r.change1d, csv: (r: any) => (r.change1d == null ? null : r.change1d * 100), fmt: (v: any) => pct(v, 1, true), align: 'right', default: true },
  { key: 'phase', label: 'Phase', tip: T.phase, get: (r: any) => r.phase, default: true },
  { key: 'stage', label: 'Stage (draft)', tip: T.stage, get: (r: any) => r.stage ?? null, csv: (r: any) => r.stage ?? null, default: true },
  { key: 'strategy', label: 'Strategy', tip: 'Closest strategy: the one with the highest share of its entry conditions met (ties: older strategy). In a trade comes first. Tap for every strategy and what is missing.', align: 'left', default: true, get: (r: any) => chipOf(r).frac, csv: (r: any) => chipOf(r).label },
  ...stratCols.value,
  { key: 'rsi2', label: 'RSI(2)', tip: T.rsi2, get: (r: any) => r.rsi2, fmt: (v: any) => num(v, 1), align: 'right', default: true },
  { key: 'trend', label: '> 200d', tip: T.trend, get: (r: any) => r.aboveSma200, csv: (r: any) => yn(r.aboveSma200), default: true },
  { key: 'pivot', label: 'To pivot', unit: '%', tip: T.pivot, get: (r: any) => r.distToPivot, csv: (r: any) => (r.distToPivot == null ? null : r.distToPivot * 100), fmt: (v: any) => pct(v, 1, true), align: 'right' },
  { key: 'depth', label: 'Base depth', unit: '%', tip: T.baseDepth, get: (r: any) => r.baseDepth, csv: (r: any) => (r.baseDepth == null ? null : r.baseDepth * 100), fmt: (v: any) => pct(v, 0), align: 'right' },
  { key: 'newsN', label: 'News (3d)', unit: 'stories', tip: T.newsRecent, get: (r: any) => r.news?.recent, align: 'right', default: true },
  { key: 'newsR', label: 'News ×', unit: 'x normal', tip: T.newsRatio, get: (r: any) => r.news?.ratio, fmt: (v: any) => (v == null ? 'n/a' : v.toFixed(1) + '×'), align: 'right' },
  { key: 'newsSent', label: 'Sentiment', unit: '-1..1', tip: T.newsSent, get: (r: any) => r.news?.sentiment, fmt: (v: any) => (v == null ? '—' : v.toFixed(2)), align: 'right' },
  { key: 'newsState', label: 'News flag', tip: T.newsFlag, get: (r: any) => (r.news?.veto ? 'veto' : r.news?.absorption ? 'absorbed' : r.news ? '' : null), default: true },
  { key: 'earn', label: 'Last earnings', tip: T.earnings, get: (r: any) => r.lastEarnings?.date, fmt: (v: any, r: any) => (v ? `${v}${r.lastEarnings?.surprisePct != null ? ` (${num(r.lastEarnings.surprisePct, 0)}%)` : ''}` : '—'), default: true },
  { key: 'earnSurp', label: 'EPS surprise', unit: '%', tip: T.earnings, get: (r: any) => r.lastEarnings?.surprisePct, fmt: (v: any) => (v == null ? '—' : num(v, 1) + '%'), align: 'right' },
  { key: 'relvol', label: 'Rel. vol', unit: 'x 50d avg', tip: T.relVol, get: (r: any) => r.relVol, fmt: (v: any) => num(v, 2) + '×', align: 'right' },
  { key: 'atr', label: 'ATR %', unit: '%', tip: T.atrPct, get: (r: any) => r.atrPct, csv: (r: any) => (r.atrPct == null ? null : r.atrPct * 100), fmt: (v: any) => pct(v, 1), align: 'right' },
])
const visibleKeys = ref<string[] | null>(load<string[] | null>(COLS_KEY, null))
const visible = computed(() => new Set(visibleKeys.value ?? allCols.value.filter((c) => c.default).map((c) => c.key)))
const cols = computed(() => allCols.value.filter((c) => visible.value.has(c.key)))
function toggleCol(k: string) {
  const s = new Set(visible.value)
  s.has(k) ? s.delete(k) : s.add(k)
  s.add('symbol')
  visibleKeys.value = [...s]
  localStorage.setItem(COLS_KEY, JSON.stringify(visibleKeys.value))
}
function resetCols() {
  visibleKeys.value = null
  localStorage.removeItem(COLS_KEY)
}

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(t.tagName)) { e.preventDefault(); search.value?.focus() }
}
function onDoc(e: MouseEvent) { if (colMenu.value && !(e.target as HTMLElement).closest('.relative')) colMenu.value = false }
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onDoc)
  if (!store.status) store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
  try {
    scan.value = (await lquidApi.stocks()).data
  } catch (e: any) {
    err.value = e?.response?.data?.message || 'Could not load the screener (the API did not answer). Retry in a moment.'
  }
})
onBeforeUnmount(() => { clearTimeout(qTimer); window.removeEventListener('keydown', onKey); document.removeEventListener('click', onDoc) })
</script>

<style scoped>
.sv-cards { display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 640px) { .sv-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1100px) { .sv-cards { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1500px) { .sv-cards { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.sv-cards > p, .sv-cards > button { grid-column: 1 / -1; }
.sv-cards > article { cursor: pointer; }
.sv-cards > article:hover { box-shadow: inset 0 0 0 1px #2c5a3c; }
</style>

