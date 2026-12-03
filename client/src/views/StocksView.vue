<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end gap-3">
      <div>
        <h1 class="text-2xl font-semibold">Stocks</h1>
        <p class="muted text-sm">{{ rowsAll.length }} stocks ({{ status?.universe?.version }}: {{ status?.universe?.original }} original + {{ status?.universe?.added }} added) against every rule set. Bars through {{ scan?.date || '—' }}. Default order: strategy signals first, then most oversold. Click a column to sort.</p>
      </div>
    </div>

    <!-- presets + saved views -->
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <span class="muted text-xs uppercase tracking-wider">Views</span>
      <button v-for="p in PRESETS" :key="p.id" :title="p.tip" class="rounded-full px-3 py-1 ring-1 ring-lq-line hover:bg-white/5" :class="isPreset(p) ? 'bg-white/10 text-lq-text' : 'text-lq-muted'" @click="applyQuery(p.q)">{{ p.label }}</button>
      <button v-for="v in saved" :key="v.name" class="group rounded-full px-3 py-1 ring-1 ring-lq-hi/40 text-lq-soft hover:bg-white/5" :title="'Saved view: ' + v.qs" @click="applyQuery(parse(v.qs))">{{ v.name }}<span class="ml-1.5 opacity-40 hover:opacity-100" title="Delete this saved view" @click.stop="delView(v.name)">×</span></button>
      <button class="rounded-full px-3 py-1 text-lq-muted ring-1 ring-dashed ring-lq-line hover:bg-white/5" title="Save the current filters and sort as a view (stored in this browser)" @click="saveView">＋ Save view</button>
      <button v-if="activeCount(filters)" class="text-xs text-lq-muted underline" @click="applyQuery({})">Clear filters</button>
    </div>

    <!-- filters -->
    <details class="card !p-3" :open="wide">
      <summary class="cursor-pointer select-none text-sm font-semibold sm:hidden">Filters <span v-if="activeCount(filters)" class="pill ml-1 text-lq-soft bg-lq-green/15 ring-lq-green/40">{{ activeCount(filters) }}</span></summary>
      <div class="mt-3 grid grid-cols-2 gap-2 text-sm sm:mt-0 md:grid-cols-4 xl:grid-cols-6">
        <label class="col-span-2 md:col-span-2">
          <span class="lbl">Search ticker or name <kbd class="ml-1 rounded border border-lq-line px-1 text-[10px]">/</kbd></span>
          <input ref="search" :value="filters.q || ''" placeholder="e.g. NVDA or Astera" class="inp" @input="set('q', ($event.target as HTMLInputElement).value)" @keydown.esc="set('q', '')" />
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
        <label><span class="lbl">Phase</span>
          <select :value="filters.ph || ''" class="inp" @change="set('ph', val($event))"><option value="">All</option><option v-for="p in phases" :key="p" :value="p">{{ p }}</option></select></label>
        <label class="flex items-end gap-2 pb-1.5"><input type="checkbox" :checked="!!filters.held" @change="set('held', ($event.target as HTMLInputElement).checked ? '1' : '')" /> <span>Held</span></label>
        <label class="flex items-end gap-2 pb-1.5"><input type="checkbox" :checked="!!filters.fav" @change="set('fav', ($event.target as HTMLInputElement).checked ? '1' : '')" /> <span>★ Favourites</span></label>
        <div class="relative col-span-2 flex items-end justify-end md:col-span-1">
          <button class="btn-ghost !py-1 text-xs" @click="colMenu = !colMenu">Columns ▾</button>
          <div v-if="colMenu" class="absolute right-0 top-full z-30 mt-1 max-h-80 w-56 overflow-y-auto rounded-xl border border-lq-line bg-lq-deep p-2 shadow-xl">
            <label v-for="c in allCols" :key="c.key" class="flex items-center gap-2 px-2 py-1 text-sm hover:bg-white/5"><input type="checkbox" :checked="visible.has(c.key)" :disabled="c.key === 'symbol'" @change="toggleCol(c.key)" /> {{ c.label }}</label>
            <button class="mt-1 w-full px-2 py-1 text-left text-xs text-lq-muted underline" @click="resetCols">Reset columns</button>
          </div>
        </div>
      </div>
    </details>

    <div class="card overflow-hidden p-0">
      <DataTable :cols="cols" :rows="filtered" :loading="!scan && !err" :error="err" csv-name="lquid-stocks" :row-key="(r: any) => r.symbol" clickable empty-text="No stocks match these filters. Clear a filter or pick another view." @row="(r: any) => $router.push(`/stocks/${r.symbol}`)">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'fav'"><button class="text-base leading-none" :class="favs.has(row.symbol) ? 'text-amber-300' : 'text-lq-muted/40 hover:text-amber-200'" :title="favs.has(row.symbol) ? 'Remove from favourites' : 'Add to favourites'" @click.stop="toggleFav(row.symbol)">{{ favs.has(row.symbol) ? '★' : '☆' }}</button></template>
          <template v-else-if="col.key === 'symbol'">{{ row.symbol }}<span v-if="row.added" class="ml-1 text-[10px] font-normal muted" title="Added in universe_v1 (2026-12-02); signals from 2026-12-03 on">new</span><span v-if="held.has(row.symbol)" class="ml-1 text-[10px] font-normal text-lq-soft" title="Open position in a paper account">●</span></template>
          <template v-else-if="col.key === 'phase'"><PhasePill :phase="row.phase" /></template>
          <template v-else-if="col.key.startsWith('st:')">
            <span v-if="row.strategies?.[col.key.slice(3)]?.signal" class="pill text-lq-soft bg-lq-green/15 ring-lq-green/40">signal</span>
            <span v-else class="muted">{{ row.strategies?.[col.key.slice(3)]?.passed }}/{{ row.strategies?.[col.key.slice(3)]?.total }}</span>
          </template>
          <template v-else-if="col.key === 'chg'"><span :class="row.change1d >= 0 ? 'up' : 'down'">{{ pct(row.change1d, 1, true) }}</span></template>
          <template v-else-if="col.key === 'rsi2'"><span :class="row.rsi2 < 5 ? 'up' : ''">{{ num(row.rsi2, 1) }}</span></template>
          <template v-else-if="col.key === 'trend'"><span :class="row.aboveSma200 ? 'up' : 'down'">{{ row.aboveSma200 ? 'yes' : 'no' }}</span></template>
          <template v-else-if="col.key === 'newsState'">
            <span v-if="row.news?.veto" class="pill text-red-200 bg-red-500/10 ring-red-400/30">veto</span>
            <span v-else-if="row.news?.absorption" class="pill text-lq-soft bg-lq-green/15 ring-lq-green/40">absorbed</span>
            <span v-else-if="row.news" class="muted">—</span><span v-else class="muted">n/a</span>
          </template>
          <template v-else-if="col.key === 'name'"><span class="block max-w-[14rem] truncate" :title="row.name">{{ row.name ?? '—' }}</span></template>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>
    <p class="text-xs muted">● = open paper position. ★ favourites, saved views and column choices are stored in this browser only. Sector, size and $ volume come from Nasdaq quote data and the stored bars.</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { lquidApi } from '../api'
import DataTable from '../components/DataTable.vue'
import PhasePill from '../components/PhasePill.vue'
import { useLquidStore } from '../stores/lquid'
import { usd, pct, num } from '../format'
import { mergeQuery, pickQuery, type Col } from '../lib/table'
import { activeCount, COLS_KEY, FAV_KEY, FILTER_KEYS, matches, PRESETS, SAVED_KEY, type Filters, type Preset } from '../lib/screener'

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
const held = computed(() => new Set<string>((store.compare || []).flatMap((r: any) => r.openSymbols || [])))
const ctx = computed(() => ({ held: held.value, favs: favs.value }))
function toggleFav(s: string) {
  const n = new Set(favs.value)
  n.has(s) ? n.delete(s) : n.add(s)
  favs.value = n
  localStorage.setItem(FAV_KEY, JSON.stringify([...n]))
}

const filtered = computed(() => rowsAll.value.filter((r) => matches(r, filters.value, ctx.value)))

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
  const q = pickQuery(route.query, [...FILTER_KEYS, 'sort', 'dir', 'ps'])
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
    key: 'st:' + s.id, label: s.short, tip: `${s.name}: rules met / total, or a signal on the latest close`, align: 'left', default: true,
    get: (r: any) => (r.strategies?.[s.id]?.signal ? 100 : r.strategies?.[s.id] ? (100 * r.strategies[s.id].passed) / r.strategies[s.id].total : null),
    csv: (r: any) => (r.strategies?.[s.id]?.signal ? 'signal' : `${r.strategies?.[s.id]?.passed}/${r.strategies?.[s.id]?.total}`),
  })),
)
const money = (x: number | null) => (x == null ? '—' : x >= 1e12 ? (x / 1e12).toFixed(2) + 'T' : x >= 1e9 ? (x / 1e9).toFixed(1) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(0) + 'M' : x.toFixed(0))
const allCols = computed<Col[]>(() => [
  { key: 'fav', label: '★', tip: 'Favourite (stored in this browser)', get: (r: any) => favs.value.has(r.symbol), csv: (r: any) => (favs.value.has(r.symbol) ? 'yes' : ''), default: true },
  { key: 'symbol', label: 'Stock', tip: 'Ticker. "new" = added in universe_v1; ● = open paper position', get: (r: any) => r.symbol, default: true, sticky: true },
  { key: 'name', label: 'Company', tip: 'Company name from SEC filings', get: (r: any) => r.name, default: true },
  { key: 'sector', label: 'Sector', tip: 'Sector from Nasdaq quote data', get: (r: any) => r.sector },
  { key: 'industry', label: 'Industry', tip: 'Industry from Nasdaq quote data', get: (r: any) => r.industry },
  { key: 'size', label: 'Size', tip: 'Market-cap bucket: mega ≥ $200B, large ≥ $10B, mid ≥ $2B, small ≥ $300M', get: (r: any) => r.sizeBucket },
  { key: 'mcap', label: 'Mkt cap', tip: 'Market capitalisation (Nasdaq quote data, refreshed weekly)', get: (r: any) => r.marketCap, fmt: (v: any) => (v == null ? '—' : '$' + money(v)), align: 'right' },
  { key: 'adv', label: '$ vol/day', tip: '50-day average dollar volume (close × volume) — liquidity', get: (r: any) => r.adv50, fmt: (v: any) => (v == null ? '—' : '$' + money(v)), align: 'right' },
  { key: 'close', label: 'Close', tip: 'Latest completed daily close', get: (r: any) => r.close, fmt: (v: any) => usd(v), align: 'right', default: true },
  { key: 'chg', label: '1d', tip: 'Change vs. previous close', get: (r: any) => r.change1d, fmt: (v: any) => pct(v, 1, true), align: 'right', default: true },
  { key: 'phase', label: 'Phase', tip: 'Wyckoff-style phase read (context only; does not change any rule)', get: (r: any) => r.phase, default: true },
  ...stratCols.value,
  { key: 'rsi2', label: 'RSI(2)', tip: '2-period RSI; the pullback rule needs < 5 above the 200-day average', get: (r: any) => r.rsi2, fmt: (v: any) => num(v, 1), align: 'right', default: true },
  { key: 'trend', label: '> 200d', tip: 'Close above the 200-day average', get: (r: any) => r.aboveSma200, csv: (r: any) => (r.aboveSma200 ? 'yes' : 'no'), default: true },
  { key: 'pivot', label: 'To pivot', tip: 'Distance to the 25-day base high (breakout pivot)', get: (r: any) => r.distToPivot, fmt: (v: any) => pct(v, 1, true), align: 'right' },
  { key: 'depth', label: 'Base depth', tip: '25-day high-to-low range; the breakout rule needs ≤ 15%', get: (r: any) => r.baseDepth, fmt: (v: any) => pct(v, 0), align: 'right' },
  { key: 'newsN', label: 'News (3d)', tip: 'Distinct stories in the last 3 sessions (deduped across outlets)', get: (r: any) => r.news?.recent, align: 'right', default: true },
  { key: 'newsR', label: 'News ×', tip: 'News volume vs. the stock\'s own 30-session normal (n/a until enough history is stored)', get: (r: any) => r.news?.ratio, fmt: (v: any) => (v == null ? 'n/a' : v.toFixed(1) + '×'), align: 'right' },
  { key: 'newsSent', label: 'Sentiment', tip: 'Headline word-list sentiment, −1 to +1 (no ML)', get: (r: any) => r.news?.sentiment, fmt: (v: any) => (v == null ? '—' : v.toFixed(2)), align: 'right' },
  { key: 'newsState', label: 'News flag', tip: 'veto = bad-category news not absorbed (blocks new buys for pullback / cipher / breakout); absorbed = heavy bad news, price held', get: (r: any) => (r.news?.veto ? 'veto' : r.news?.absorption ? 'absorbed' : r.news ? '' : null), default: true },
  { key: 'earn', label: 'Last earnings', tip: 'Latest report date and EPS surprise (Nasdaq earnings calendar)', get: (r: any) => r.lastEarnings?.date, fmt: (v: any, r: any) => (v ? `${v}${r.lastEarnings?.surprisePct != null ? ` (${num(r.lastEarnings.surprisePct, 0)}%)` : ''}` : '—'), default: true },
  { key: 'relvol', label: 'Rel. vol', tip: 'Volume vs. 50-day average', get: (r: any) => r.relVol, fmt: (v: any) => num(v, 2) + '×', align: 'right' },
  { key: 'atr', label: 'ATR %', tip: 'Average true range (14) as % of price', get: (r: any) => r.atrPct, fmt: (v: any) => pct(v, 1), align: 'right' },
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
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); document.removeEventListener('click', onDoc) })
</script>
