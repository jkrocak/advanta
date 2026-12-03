<template>
  <div class="space-y-5">
    <div>
      <h1 class="text-2xl font-semibold">Paper trading</h1>
      <div class="my-3 flex flex-wrap gap-2">
        <RouterLink v-for="x in store.strategies" :key="x.id" :to="`/paper?s=${x.id}`" class="rounded-lg px-3 py-1.5 text-sm ring-1 ring-lq-line" :class="x.id === id ? 'bg-white/10 text-lq-text' : 'text-lq-muted hover:text-lq-text'">{{ x.name }}<span v-if="x.id === store.headline" class="muted"> · headline</span></RouterLink>
        <template v-if="store.status?.ladder?.length">
          <span class="muted basis-full pt-1 text-xs" data-testid="ladder-tabs">Timeframe ladder (1h / 4h bars, forward only):</span>
          <RouterLink v-for="x in store.status.ladder" :key="x.id" :to="`/paper?s=${x.id}`" class="rounded-lg px-3 py-1.5 text-sm ring-1 ring-lq-line" :class="x.id === id ? 'bg-white/10 text-lq-text' : 'text-lq-muted hover:text-lq-text'">{{ x.name }}</RouterLink>
        </template>
      </div>
      <p class="muted text-sm"><span v-if="p?.strategy">{{ p.strategy.key ?? `${p.strategy.id}@${p.strategy.version}` }}{{ p.strategy.rung && p.strategy.rung !== 'daily' ? ` · ${p.strategy.rung} bars` : '' }} · </span>Forward test since {{ p?.account?.startedOn || '—' }} · last processed {{ p?.strategy?.rung && p.strategy.rung !== 'daily' ? 'bar' : 'session' }} {{ p?.account?.lastProcessedDate || '—' }}. Simulated fills only — nothing is sent to a broker.</p>
      <p class="mt-1 inline-block rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-xs text-amber-200" data-testid="paper-note">PAPER · {{ p?.strategy?.rung && p.strategy.rung !== 'daily' ? PAPER_NOTE_INTRADAY : PAPER_NOTE }}</p>
    </div>
    <p v-if="p && !p.account" class="card muted">This account opens on the next daily run.</p>
    <div v-if="p?.account" class="grid gap-4 md:grid-cols-5">
      <div class="card"><div class="card-title">Equity (paper)</div><div class="text-xl font-semibold">{{ usd(p.account.equity) }}</div><div class="text-sm" :class="p.account.returnPct >= 0 ? 'up' : 'down'">{{ pct(p.account.returnPct, 2, true) }}</div></div>
      <div class="card"><div class="card-title">Cash</div><div class="text-xl font-semibold">{{ usd(p.account.cash) }}</div><div class="text-sm muted">in positions {{ usd(p.account.positionsValue) }}</div></div>
      <div class="card"><div class="card-title">Closed trades</div><div class="text-xl font-semibold">{{ p.scorecard.trades }}</div><div class="text-sm muted">{{ p.scorecard.wins }} wins · win rate {{ p.scorecard.winRate == null ? '—' : pct(p.scorecard.winRate, 0) }}</div></div>
      <div class="card"><div class="card-title">Average R</div><div class="text-xl font-semibold">{{ rr(p.scorecard.avgR) }}</div><div class="text-sm muted">total {{ rr(p.scorecard.totalR) }}</div></div>
      <div class="card"><div class="card-title">Max drawdown</div><div class="text-xl font-semibold">{{ pct(p.account.maxDrawdown, 1) }}</div><div class="text-sm muted">{{ num(p.scorecard.maxDrawdownR, 1) }}R in trade terms</div></div>
    </div>

    <div v-if="p?.account" class="card">
      <div class="card-title">Equity curve</div>
      <EquityChart :curve="p.equityCurve || []" />
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Open positions ({{ p.open.length }})</div>
      <DataTable :cols="openCols" :rows="p.open" prefix="o_" :default-sort="{ key: 'pnl', dir: 'desc' }" csv-name="lquid-open-positions" :row-key="(r: any) => r._id" empty-text="No open positions.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline">{{ row.symbol }}</RouterLink></template>
          <span v-else-if="col.key === 'pnl'" :class="row.unrealized >= 0 ? 'up' : 'down'">{{ usd(row.unrealized) }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Pending, fill at next {{ p?.strategy?.rung && p.strategy.rung !== 'daily' ? 'bar\'s open' : 'open' }} ({{ p.pending.length }})</div>
      <DataTable :cols="pendCols" :rows="p.pending" prefix="p_" :default-sort="{ key: 'signal', dir: 'desc' }" :row-key="(r: any) => r._id" empty-text="No pending orders.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline">{{ row.symbol }}</RouterLink></template>
          <span v-else-if="col.key === 'why' || col.key === 'news' || col.key === 'ctx'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Closed trades ({{ p.closed.length }}<template v-if="capped('closed')"> newest of {{ p.totals.closed }}</template>)</div>
      <p v-if="capped('closed')" class="px-4 pb-2 text-xs text-amber-200" data-testid="capped-closed">Showing the newest {{ p.closed.length }} of {{ p.totals.closed }} closed trades. The scorecard, equity and drawdown above use all of them.</p>
      <RowFilters prefix="t" cat-label="Exit reason" :options="reasons" dates :shown="closedF.length" :total="p.closed.length" />
      <DataTable :cols="closedCols" :rows="closedF" prefix="t_" :default-sort="{ key: 'exit', dir: 'desc' }" csv-name="lquid-closed-trades" :row-key="(r: any) => r._id" empty-text="No closed trades match. Win rate and average R appear here as trades close.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline">{{ row.symbol }}</RouterLink></template>
          <span v-else-if="col.key === 'pnl'" :class="row.pnl >= 0 ? 'up' : 'down'">{{ usd(row.pnl) }}</span>
          <span v-else-if="col.key === 'reason'" class="capitalize">{{ value }}</span>
          <span v-else-if="col.key === 'news' || col.key === 'ver' || col.key === 'ctx' || col.key === 'xctx'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Orders: filled and skipped ({{ p.recentOrders.length }}<template v-if="capped('orders')"> newest of {{ p.totals.orders }}</template>)</div>
      <p v-if="capped('orders')" class="px-4 pb-2 text-xs text-amber-200">Showing the newest {{ p.recentOrders.length }} of {{ p.totals.orders }} orders.</p>
      <RowFilters prefix="r" cat-label="Status" :options="statuses" dates :shown="ordersF.length" :total="p.recentOrders.length" />
      <DataTable :cols="orderCols" :rows="ordersF" prefix="r_" :default-sort="{ key: 'signal', dir: 'desc' }" csv-name="lquid-orders" :row-key="(r: any) => r._id" empty-text="No orders match.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline">{{ row.symbol }}</RouterLink></template>
          <span v-else-if="col.key === 'status'" class="capitalize" :class="row.status === 'vetoed' ? 'text-red-300' : ''">{{ value }}</span>
          <span v-else-if="col.key === 'detail' || col.key === 'news'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Ledger, append-only ({{ p.ledger.length }}<template v-if="capped('ledger')"> newest of {{ p.totals.ledger }}</template>)</div>
      <p v-if="capped('ledger')" class="px-4 pb-2 text-xs text-amber-200">Showing the newest {{ p.ledger.length }} of {{ p.totals.ledger }} ledger rows.</p>
      <RowFilters prefix="l" cat-label="Type" :options="kinds" dates :shown="ledgerF.length" :total="p.ledger.length" />
      <DataTable :cols="ledgerCols" :rows="ledgerF" prefix="l_" :default-sort="{ key: 'date', dir: 'desc' }" csv-name="lquid-ledger" :row-key="(r: any) => r._id" empty-text="No ledger rows match.">
        <template #cell="{ col, row, value }">
          <span v-if="col.key === 'kind'" class="capitalize">{{ value }}</span>
          <span v-else-if="col.key === 'memo'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '') }}</template>
        </template>
      </DataTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import DataTable from '../components/DataTable.vue'
const EquityChart = defineAsyncComponent(() => import('../components/EquityChart.vue'))
import RowFilters from '../components/RowFilters.vue'
import { usd, pct, num, r as rr } from '../format'
import { filterRows, type Col } from '../lib/table'
import { METRIC_TIPS as T, PAPER_NOTE, PAPER_NOTE_INTRADAY } from '../lib/metrics'
import { ctxLine } from '../lib/context'

const store = useLquidStore()
const newsLine = (n: any) => (n ? `${n.storiesRecent} stories${n.volumeRatio != null ? `, ${n.volumeRatio.toFixed(1)}× normal` : ''}, sent ${n.sentiment == null ? '—' : n.sentiment.toFixed(2)}${n.bad?.length ? `, bad: ${n.bad.map((b: any) => b.category).join('/')}` : ''}${n.absorption ? ', absorbed' : ''}${n.positiveConfirm ? ', confirms' : ''}` : '—')
const route = useRoute()
const qv = (k: string) => (route.query[k] ? String(route.query[k]) : undefined)
const rf = (p: string) => ({ q: qv(p + '_q'), cat: qv(p + '_cat'), from: qv(p + '_from'), to: qv(p + '_to') })
const uniq = (a: any[]) => [...new Set(a.filter(Boolean))].sort() as string[]
const reasons = computed(() => uniq((p.value?.closed || []).map((x: any) => x.exitReason)))
const statuses = computed(() => uniq((p.value?.recentOrders || []).map((x: any) => x.status)))
const kinds = computed(() => uniq((p.value?.ledger || []).map((x: any) => x.kind)))
const closedF = computed(() => filterRows(p.value?.closed || [], rf('t'), { text: (r: any) => r.symbol, cat: (r: any) => r.exitReason, date: (r: any) => r.exitDate }))
const ordersF = computed(() => filterRows(p.value?.recentOrders || [], rf('r'), { text: (r: any) => r.symbol, cat: (r: any) => r.status, date: (r: any) => r.signalDate }))
const ledgerF = computed(() => filterRows(p.value?.ledger || [], rf('l'), { text: (r: any) => r.symbol || '', cat: (r: any) => r.kind, date: (r: any) => r.date }))
const capped = (k: 'closed' | 'orders' | 'ledger') => !!p.value?.totals && p.value.totals[k] > (k === 'closed' ? p.value.closed : k === 'orders' ? p.value.recentOrders : p.value.ledger).length
const R = 'right' as const
const openCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'entryDate', label: 'Entered', get: (r) => r.entryDate },
  { key: 'entry', label: 'Entry', unit: 'USD', get: (r) => r.entry, fmt: (v) => usd(v), align: R },
  { key: 'shares', label: 'Shares', get: (r) => r.shares, align: R },
  { key: 'last', label: 'Last', unit: 'USD', tip: T.close, get: (r) => r.lastClose, fmt: (v) => usd(v), align: R },
  { key: 'stop', label: 'Stop', unit: 'USD', tip: T.stopPrice, get: (r) => r.stop, fmt: (v) => usd(v), align: R },
  { key: 'target', label: 'Target', unit: 'USD', get: (r) => r.target, fmt: (v, r) => (v ? usd(v) : r.partials?.length ? `half sold ${usd(r.partials[0].price)}` : '—'), align: R },
  { key: 'days', label: 'Days', tip: T.days, get: (r) => r.barsHeld ?? 0, align: R },
  { key: 'pnl', label: 'Open P&L', unit: 'USD', tip: T.openPnl, get: (r) => r.unrealized, fmt: (v) => usd(v), align: R },
  { key: 'r', label: 'R', unit: 'R', tip: T.openR, get: (r) => r.openR, fmt: (v) => rr(v), align: R },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
]
const pendCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'signal', label: 'Signal', tip: 'Signal date', get: (r) => r.signalDate, fmt: (v, r) => `${v} @ ${usd(r.refPrice)}` },
  { key: 'max', label: 'Max paper fill', unit: 'USD', tip: T.maxFill, get: (r) => r.maxEntry, fmt: (v) => (v != null ? usd(v) : 'any'), align: R },
  { key: 'why', label: 'Why', get: (r) => (r.notes || []).join(' · '), sortable: false },
  { key: 'news', label: 'News at signal', get: (r) => newsLine(r.news), sortable: false },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
]
const closedCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'entry', label: 'Entry date', get: (r) => r.entryDate },
  { key: 'entryPx', label: 'Entry price', unit: 'USD', get: (r) => r.entry, fmt: (v) => usd(v), align: R },
  { key: 'exit', label: 'Exit date', get: (r) => r.exitDate },
  { key: 'exitPx', label: 'Exit price', unit: 'USD', tip: 'Average over all exit fills when part of the position was sold at the target', get: (r) => r.exit, fmt: (v) => usd(v), align: R },
  { key: 'reason', label: 'Reason', get: (r) => (r.partials?.length ? `half at target ${r.partials[0].date}, rest ${r.exitReason}` : r.exitReason) },
  { key: 'pnl', label: 'P&L', unit: 'USD', get: (r) => r.pnl, fmt: (v) => usd(v), align: R },
  { key: 'r', label: 'R', unit: 'R', get: (r) => r.r, fmt: (v) => rr(v), align: R },
  { key: 'news', label: 'News at entry', get: (r) => newsLine(r.news), sortable: false },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
  { key: 'xctx', label: 'Context at exit', tip: T.ctx, get: (r) => ctxLine(r.exitContext), sortable: false },
  { key: 'ver', label: 'Version', get: (r) => `${r.strategyId}@${r.strategyVersion}` },
]
const orderCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'signal', label: 'Signal', get: (r) => r.signalDate },
  { key: 'status', label: 'Status', get: (r) => r.status },
  { key: 'detail', label: 'Detail', get: (r) => (r.status === 'filled' ? `${r.shares} @ ${usd(r.fillPrice)} on ${r.fillDate}` : r.statusReason), sortable: false },
  { key: 'news', label: 'News at signal', get: (r) => newsLine(r.news), sortable: false },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
]
const ledgerCols: Col[] = [
  { key: 'date', label: 'Date', get: (r) => r.date },
  { key: 'kind', label: 'Type', get: (r) => r.kind },
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol || '' },
  { key: 'shares', label: 'Shares', get: (r) => r.shares, align: R },
  { key: 'price', label: 'Price', unit: 'USD', get: (r) => r.price, fmt: (v) => (v ? usd(v) : ''), align: R },
  { key: 'amount', label: 'Amount', unit: 'USD', get: (r) => r.amount, fmt: (v) => (v != null ? usd(v) : ''), align: R },
  { key: 'cash', label: 'Cash after', unit: 'USD', get: (r) => r.cashAfter, fmt: (v) => usd(v), align: R },
  { key: 'memo', label: 'Memo', get: (r) => r.memo, sortable: false },
]
const id = computed(() => String(route.query.s || store.headline || 'pullback_rsi2'))
const p = ref<any>(null)
if (!store.status) store.loadStatus().catch(() => {})
watch(
  id,
  async (v) => {
    p.value = null
    try {
      p.value = (await lquidApi.paper(v)).data
    } catch {
      p.value = { account: null }
    }
  },
  { immediate: true },
)
</script>
