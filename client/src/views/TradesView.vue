<template>
  <div class="mx-auto max-w-6xl space-y-4">
    <div>
      <h1 class="text-2xl font-semibold">Trades</h1>
    </div>
    <div class="flex flex-wrap gap-1.5" role="tablist">
      <RouterLink v-for="t in tabs" :key="t.id" :to="{ query: { ...route.query, tab: t.id } }" class="rounded-lg px-3 py-1.5 text-sm ring-1 ring-lq-line" :class="tab === t.id ? 'bg-white/10 text-lq-text' : 'text-lq-muted hover:text-lq-text'" role="tab" :data-testid="`tab-${t.id}`">{{ t.label }} <span class="muted">{{ t.n }}</span></RouterLink>
    </div>
    <div v-if="sleeve" class="flex items-center gap-2 text-sm">
      <span class="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(sleeve) }" />{{ nameOf(sleeve) }}</span>
      <RouterLink :to="{ query: { ...route.query, sleeve: undefined } }" class="text-xs text-lq-soft hover:underline">show all strategies</RouterLink>
      <RouterLink :to="`/paper?s=${sleeve}`" class="text-xs text-lq-soft hover:underline">strategy detail →</RouterLink>
    </div>
    <div v-if="!pf" class="card muted">Loading…</div>

    <div v-else-if="tab === 'open'" class="card overflow-hidden px-0 pb-0" data-testid="open-table">
      <DataTable :cols="openCols" :rows="bySleeve(pf.open)" prefix="o_" :default-sort="{ key: 'pnl', dir: 'desc' }" csv-name="lquid-open-trades" :row-key="(r: any) => r._id" empty-text="No open trades.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline">{{ row.symbol }}</RouterLink></template>
          <RouterLink v-else-if="col.key === 'sleeve'" :to="`/paper?s=${row.sleeve}`" class="inline-flex items-center gap-1.5 hover:underline"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(row.sleeve) }" />{{ value }}</RouterLink>
          <span v-else-if="col.key === 'pnl'" :class="row.unrealized > 0 ? 'up' : row.unrealized < 0 ? 'down' : 'muted'">{{ usd(row.unrealized) }} <span class="text-xs">({{ pct(row.unrealizedPct, 1, true) }})</span></span>
          <span v-else-if="col.key === 'why'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <ProvisionalList v-else-if="tab === 'pending'" :b="prov" :short-of="shortOf">
      <section class="space-y-2" data-testid="pending-table">
        <div class="flex items-baseline justify-between"><h2 class="card-title !mb-0">Orders for the next open</h2><span class="text-xs muted">{{ bySleeve(pf.pending).length }}</span></div>
        <div v-if="!bySleeve(pf.pending).length" class="card text-center text-sm muted">No orders waiting.</div>
        <div class="grid gap-2 sm:grid-cols-2">
          <article v-for="r in bySleeve(pf.pending)" :key="r._id" class="rounded-xl bg-white/[0.03] p-3 ring-1 ring-lq-line">
            <div class="flex items-center gap-2.5">
              <StatusIcon kind="confirmed" title="Real order" />
              <RouterLink :to="`/stocks/${r.symbol}`" class="text-base font-semibold hover:underline">{{ r.symbol }}</RouterLink>
              <span class="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-xs ring-1 ring-white/10"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(r.strategyId) }" />{{ shortOf(r.strategyId) }}</span>
              <span class="ml-auto font-semibold tabular-nums">{{ usd(r.refPrice) }}</span>
            </div>
            <div class="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span class="rounded-md bg-white/5 px-2 py-1 muted">signal {{ day(r.signalDate) }}</span>
              <span class="rounded-md bg-white/5 px-2 py-1" :class="r.reserved?.shares ? '' : 'muted'">{{ r.reserved?.shares ? `${r.reserved.shares} sh · ${usd(r.reserved.cost, 0)} held` : 'no room held' }}</span>
              <span v-if="r.maxEntry != null" class="rounded-md bg-white/5 px-2 py-1 muted">max {{ usd(r.maxEntry) }}</span>
            </div>
            <SkepticBadge v-if="r.skeptic || skPreview[r._id]" :sk="r.skeptic || skPreview[r._id]" class="mt-2" />
            <p v-else class="mt-2 text-xs muted" data-testid="skeptic-pending">skeptic: checks this order at the open</p>
          </article>
        </div>
      </section>
    </ProvisionalList>

    <div v-else-if="tab === 'skipped'" class="space-y-3" data-testid="skipped">
      <div class="card">
        <div class="card-title">Why signals were skipped (what the limits cost)</div>
        <ul v-if="pf.skipReasons.length" class="space-y-1 text-sm">
          <li v-for="r in pf.skipReasons" :key="r.reason" class="flex justify-between gap-3"><span>{{ r.reason }}</span><b class="tabular-nums">{{ r.n }}</b></li>
        </ul>
        <p v-else class="text-sm muted">Nothing skipped yet. Every signal so far had room.</p>
      </div>
      <div class="card overflow-hidden px-0 pb-0">
        <DataTable :cols="skipCols" :rows="bySleeve(pf.skipped)" prefix="k_" :default-sort="{ key: 'signal', dir: 'desc' }" csv-name="lquid-skipped" :row-key="(r: any) => r._id" empty-text="No skipped signals.">
          <template #cell="{ col, row, value }">
            <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline">{{ row.symbol }}</RouterLink></template>
            <span v-else-if="col.key === 'sleeve'" class="inline-flex items-center gap-1.5"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(row.strategyId) }" />{{ value }}</span>
            <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
          </template>
        </DataTable>
      </div>
    </div>

    <SkepticLog v-else-if="tab === 'skeptic'" />
    <VariantsView v-else-if="tab === 'variants'" />

    <div v-else-if="tab === 'sleeves'" class="card" data-testid="sleeves">
      <div class="card-title">Money by strategy (cap {{ pct(pf.alloc.maxSleevePct, 0) }} of equity each)</div>
      <ul class="space-y-2">
        <li v-for="s in pf.sleeves" :key="s.id">
          <RouterLink :to="`/paper?s=${s.id}`" class="flex items-center gap-3 text-sm hover:underline">
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: sleeveColor(s.id) }" />
            <span class="min-w-0 flex-1 truncate">{{ s.name }} <span class="muted text-xs">{{ s.rung }}</span></span>
            <span class="relative hidden h-1.5 w-32 overflow-hidden rounded bg-white/10 sm:block"><span class="absolute inset-y-0 left-0" :style="{ width: `${Math.min(1, s.pctOfEquity / pf.alloc.maxSleevePct) * 100}%`, background: sleeveColor(s.id) }" /></span>
            <span class="w-24 text-right tabular-nums">{{ usd(s.cost, 0) }}</span>
            <span class="w-16 text-right text-xs muted">{{ s.open }} open</span>
          </RouterLink>
        </li>
      </ul>
    </div>

    <div v-else class="card" data-testid="activity">
      <div class="card-title">Recent entries and exits</div>
      <ul v-if="activity.length" class="space-y-1 text-sm">
        <li v-for="(e, k) in activity" :key="k" class="flex items-start gap-2">
          <span class="mt-1.5 h-2 w-2 shrink-0 rounded-full" :style="{ background: sleeveColor(e.sleeve) }" />
          <span class="w-28 shrink-0 text-xs muted tabular-nums">{{ e.at }}</span>
          <span class="min-w-0"><b class="font-medium" :class="e.kind === 'entry' ? 'text-lq-soft' : ''">{{ e.kind === 'entry' ? 'Bought' : 'Sold' }}</b> <RouterLink :to="`/stocks/${e.symbol}`" class="font-semibold hover:underline">{{ e.symbol }}</RouterLink> <span class="muted">{{ e.shares }} @ {{ usd(e.price) }} · {{ e.memo }}</span></span>
        </li>
      </ul>
      <p v-else class="text-sm muted">No entries or exits yet.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import ProvisionalList from '../components/ProvisionalList.vue'
import StatusIcon from '../components/StatusIcon.vue'
import SkepticBadge from '../components/SkepticBadge.vue'
import SkepticLog from '../components/SkepticLog.vue'
import VariantsView from '../components/VariantsView.vue'
import { lquidApi } from '../api'
import { useRoute } from 'vue-router'
import { useLquidStore } from '../stores/lquid'
import DataTable from '../components/DataTable.vue'
import { usd, pct, r as rr } from '../format'
import type { Col } from '../lib/table'
import { METRIC_TIPS as T } from '../lib/metrics'
import { day, sleeveColor } from '../lib/sleeves'

const store = useLquidStore()
const route = useRoute()
const pf = computed(() => (store.portfolio?.ready ? store.portfolio : null))
const tab = computed(() => String(route.query.tab || 'open'))
const sleeve = computed(() => (route.query.sleeve ? String(route.query.sleeve) : null))
const nameOf = (id: string) => pf.value?.sleeves?.find((s: any) => s.id === id)?.name ?? id
const shortOf = (id: string) => pf.value?.sleeves?.find((s: any) => s.id === id)?.short ?? id
const bySleeve = (rows: any[]) => (sleeve.value ? rows.filter((r) => (r.strategyId ?? r.sleeve) === sleeve.value) : rows)
const activity = computed(() => bySleeve((pf.value?.activity || []).map((e: any) => ({ ...e, strategyId: e.sleeve }))))
const tabs = computed(() => [
  { id: 'open', label: 'Open', n: bySleeve(pf.value?.open || []).length },
  { id: 'pending', label: 'Waiting', n: bySleeve(pf.value?.pending || []).length + (prov.value?.counts?.likely ?? 0) },
  { id: 'skipped', label: 'Skipped', n: (pf.value?.skipReasons || []).reduce((a: number, r: any) => a + r.n, 0) },
  { id: 'skeptic', label: 'Skeptic', n: '' },
  { id: 'variants', label: 'Variants', n: '' },
  { id: 'sleeves', label: 'By strategy', n: '' },
  { id: 'activity', label: 'Activity', n: '' },
])
const R = 'right' as const
const openCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'sleeve', label: 'Strategy', get: (r) => r.sleeveName },
  { key: 'entryDate', label: 'Entered', get: (r) => r.entryDate },
  { key: 'entry', label: 'Entry', unit: 'USD', get: (r) => r.entry, fmt: (v) => usd(v), align: R },
  { key: 'shares', label: 'Shares', get: (r) => r.shares, align: R },
  { key: 'price', label: 'Now', unit: 'USD', tip: 'Latest price: the last 1h close in market hours, else the daily close', get: (r) => r.price, fmt: (v) => usd(v), align: R },
  { key: 'stop', label: 'Stop', unit: 'USD', tip: T.stopPrice, get: (r) => r.stop, fmt: (v) => usd(v), align: R },
  { key: 'target', label: 'Target', unit: 'USD', get: (r) => r.target, fmt: (v, r) => (v ? usd(v) : r.partials?.length ? `half sold ${usd(r.partials[0].price)}` : '—'), align: R },
  { key: 'pnl', label: 'P&L', unit: 'USD', tip: T.openPnl, get: (r) => r.unrealized, fmt: (v) => usd(v), align: R },
  { key: 'r', label: 'R', unit: 'R', tip: T.openR, get: (r) => r.openR, fmt: (v) => rr(v), align: R },
  { key: 'why', label: 'Why', get: (r) => [...(r.notes || []), r.sizing?.binding ? `size: ${r.sizing.binding}` : ''].filter(Boolean).join(' · '), sortable: false },
]
const pendCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'sleeve', label: 'Strategy', get: (r) => shortOf(r.strategyId) },
  { key: 'signal', label: 'Signal', get: (r) => r.signalDate, fmt: (v, r) => `${v} @ ${usd(r.refPrice)}` },
  { key: 'held', label: 'Room held', unit: 'USD', get: (r) => r.reserved?.cost ?? null, fmt: (v, r) => (r.reserved?.shares ? `${r.reserved.shares} sh · ${usd(v, 0)}` : r.reserved ? 'none (no room yet)' : '—'), align: R },
  { key: 'max', label: 'Max fill', unit: 'USD', tip: T.maxFill, get: (r) => r.maxEntry, fmt: (v) => (v != null ? usd(v) : 'any'), align: R },
  { key: 'why', label: 'Why', get: (r) => (r.notes || []).join(' · '), sortable: false },
]
const skipCols: Col[] = [
  { key: 'signal', label: 'Signal', get: (r) => r.signalDate },
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'sleeve', label: 'Strategy', get: (r) => shortOf(r.strategyId) },
  { key: 'reason', label: 'Reason', get: (r) => r.statusReason },
  { key: 'px', label: 'Signal price', unit: 'USD', get: (r) => r.refPrice, fmt: (v) => usd(v), align: R },
]
const skPreview = ref<Record<string, any>>({})
const loadSk = () => lquidApi.skepticPreview().then((r) => (skPreview.value = r.data || {})).catch(() => {})
const prov = ref<any>(null)
const loadProv = () => lquidApi.provisional().then((r) => (prov.value = r.data)).catch(() => { if (!prov.value) prov.value = { board: [], review: [] } })
let poll: any
onMounted(() => {
  store.loadPortfolio().catch(() => {})
  loadProv()
  loadSk()
  poll = setInterval(() => { loadProv(); loadSk() }, 30000)
})
onBeforeUnmount(() => clearInterval(poll))
</script>
