<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-semibold">Overview</h1>
      <p class="muted text-sm">{{ store.strategies.length || '…' }} locked daily rule sets, plus the 1h / 4h timeframe-ladder accounts, each forward paper-traded in its own simulated $10k account. Forward paper results are the only scorecard.</p>
      <p class="mt-1 inline-block rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-xs text-amber-200" data-testid="paper-note">PAPER · {{ PAPER_NOTE }}</p>
      <p class="mt-1 text-xs" :class="staleRun ? 'text-amber-200' : 'muted'" data-testid="asof"><span v-if="staleRun" class="pill mr-1 text-amber-200 bg-amber-500/10 ring-amber-400/30">stale</span>Data as of {{ status?.market?.date || '—' }} close (end-of-day bars) · last nightly run {{ lastDaily ? `${lastDaily.status} ${ct(lastDaily.finishedAt || lastDaily.startedAt)}` : '—' }}</p>
    </div>

    <div v-if="head" class="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
      <div class="card">
        <div class="card-title">Headline · {{ head.name }}</div>
        <div class="text-2xl font-semibold tabular-nums">{{ usd(head.equity) }}</div>
        <div class="text-sm" :class="(head.returnPct ?? 0) >= 0 ? 'up' : 'down'">{{ pct(head.returnPct, 2, true) }} since {{ head.startedOn || '—' }}</div>
      </div>
      <div class="card">
        <div class="card-title">Headline trades closed</div>
        <div class="text-2xl font-semibold tabular-nums">{{ head.scorecard?.trades ?? 0 }}</div>
        <div class="text-sm muted">win rate {{ head.scorecard?.winRate == null ? '—' : pct(head.scorecard.winRate, 0) }} · avg {{ rr(head.scorecard?.avgR) }}</div>
      </div>
      <div class="card">
        <div class="card-title">All accounts</div>
        <div class="text-2xl font-semibold tabular-nums">{{ usd(total, 0) }}</div>
        <div class="text-sm muted">{{ openTotal }} open · {{ pendingTotal }} pending</div>
      </div>
      <div class="card" data-testid="veto-card">
        <div class="card-title">News vetoes{{ vetoes?.date ? ` · ${vetoes.date}` : '' }}</div>
        <div class="text-2xl font-semibold tabular-nums">{{ vetoes ? vetoes.buysBlocked : '—' }}</div>
        <div class="text-sm muted">paper buys blocked on that signal date · {{ vetoes ? vetoes.stocksFlagged : '—' }} stocks flagged now</div>
        <RouterLink to="/stocks?news=veto" class="text-xs text-lq-soft hover:underline">see flagged stocks →</RouterLink>
      </div>
      <div class="card">
        <div class="card-title">Market filter</div>
        <div class="text-2xl font-semibold" :class="status?.market?.uptrend ? 'up' : 'down'">{{ status?.market?.uptrend ? 'Uptrend' : 'Not in uptrend' }}</div>
        <div class="text-sm muted">SPY {{ num(status?.market?.close) }} vs 200d {{ num(status?.market?.sma200) }}</div>
      </div>
    </div>

    <MarketArrows :ctx="status?.marketContext" />

    <div>
      <h2 class="mb-3 text-lg font-semibold">Side by side (forward paper results only)</h2>
      <CompareTable v-if="rows.length" :rows="rows" :headline="store.headline" />
      <div v-else class="card muted">Loading…</div>
    </div>

    <div class="card" data-testid="exposure-card">
      <div class="card-title">Combined exposure across all paper accounts (record only)</div>
      <template v-if="expo">
        <p class="text-sm">{{ expo.accounts }} accounts · combined equity {{ usd(expo.combinedEquity, 0) }} · invested {{ usd(expo.invested, 0) }} ({{ pct(expo.combinedEquity ? expo.invested / expo.combinedEquity : 0, 1) }}) · open risk to stops {{ usd(expo.openRisk, 0) }} = {{ pct(expo.openRiskPct, 2) }} <span class="muted">(ladder limit 4%)</span></p>
        <div v-if="expo.rows.length" class="mt-2 overflow-x-auto">
          <table class="w-full text-xs tabular-nums">
            <thead class="muted text-left"><tr><th class="py-0.5 pr-3 font-normal">Stock</th><th class="pr-3 text-right font-normal">Value</th><th class="pr-3 text-right font-normal">% of combined</th><th class="pr-3 text-right font-normal">Risk to stops</th><th class="font-normal">Accounts</th></tr></thead>
            <tbody><tr v-for="r in expo.rows" :key="r.symbol" class="border-t border-lq-line/60"><td class="py-0.5 pr-3"><RouterLink :to="`/stocks/${r.symbol}`" class="font-semibold hover:underline">{{ r.symbol }}</RouterLink></td><td class="pr-3 text-right">{{ usd(r.value, 0) }}</td><td class="pr-3 text-right" :class="r.overCap ? 'text-amber-200' : ''">{{ pct(r.pctOfCombined, 1) }}</td><td class="pr-3 text-right">{{ usd(r.risk, 0) }}</td><td class="whitespace-nowrap">{{ r.accounts.map((x: any) => `${x.account} ${x.shares}`).join(' · ') }}</td></tr></tbody>
          </table>
        </div>
        <p v-else class="muted text-xs">No open positions in any account.</p>
        <p class="muted mt-1 text-xs">Each account enforces its own caps. These combined numbers (15% per stock across rungs, 4% total open risk) are reported, not enforced.</p>
      </template>
      <p v-else class="muted text-sm">{{ expoErr || 'Loading…' }}</p>
    </div>

    <div v-for="r in rows.filter((x) => x.paused)" :key="r.id" class="card border-amber-500/40 text-amber-200">
      {{ r.name }}: new entries paused after a 10% drawdown.
      <button class="btn-ghost ml-3" @click="resume(r.id)">Review done — resume</button>
    </div>

    <div class="grid gap-5 lg:grid-cols-3">
      <div class="card lg:col-span-2">
        <div class="card-title">Paper signals for the next open ({{ pendingF.length }}<template v-if="pendingF.length !== pending.length"> of {{ pending.length }}</template>)<span v-if="pendingF.length !== pending.length" class="pill ml-2 normal-case tracking-normal text-lq-soft bg-lq-green/15 ring-lq-green/40" data-testid="signals-filtered">filtered</span></div>
        <template v-if="pending.length">
          <RowFilters prefix="s" cat-label="Strategy" :options="shorts" :shown="pendingF.length" :total="pending.length" />
          <div class="-mx-5 -mb-5 overflow-hidden rounded-b-2xl">
            <DataTable :cols="sigCols" :rows="pendingF" prefix="s_" :default-sort="{ key: 'signal', dir: 'desc' }" csv-name="lquid-signals" :row-key="(r: any) => r._id" empty-text="No signals match this filter.">
              <template #cell="{ col, row, value }">
                <RouterLink v-if="col.key === 'symbol'" :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline">{{ row.symbol }}</RouterLink>
                <span v-else-if="col.key === 'strategy' || col.key === 'why'" class="muted text-xs">{{ value }}</span>
                <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
              </template>
            </DataTable>
          </div>
        </template>
        <p v-else class="muted text-sm">No paper signals on the latest close in any account.</p>
      </div>
      <div class="card">
        <div class="card-title">Data &amp; jobs</div>
        <dl class="grid grid-cols-2 gap-y-1 text-sm">
          <dt class="muted">Prices</dt><dd>{{ status?.dataSource }}</dd>
          <dt class="muted">Earnings</dt><dd>Nasdaq calendar ({{ status?.earningsReports ?? 0 }})</dd>
          <dt class="muted">News</dt><dd>{{ newsOk }}</dd>
          <dt class="muted">Bars through</dt><dd>{{ status?.market?.date }}</dd>
          <dt class="muted">Universe</dt><dd>{{ status?.universeSize }} stocks <span class="muted text-xs">({{ status?.universe?.version }})</span></dd>
          <dt class="muted">Price bars</dt><dd>{{ barsLine }}</dd>
          <dt class="muted">Last run</dt><dd>{{ lastJob ? `${lastJob.key} · ${lastJob.status}` : '—' }}</dd>
          <dt class="muted">Alpaca</dt><dd>{{ status?.alpacaConfigured ? 'connected (paper)' : 'not configured' }}</dd>
        </dl>
        <p class="mt-2 text-xs muted">Runs automatically after 5 PM ET on weekdays. {{ status?.universe?.original }} original + {{ status?.universe?.added }} added names; additions can signal from {{ status?.universe?.effectiveFrom }} on.</p>
      </div>
    </div>

    <div>
      <div class="mb-3 flex items-center gap-3">
        <h2 class="text-lg font-semibold">ALAB — current paper read</h2>
        <RouterLink to="/stocks/ALAB" class="text-sm text-lq-soft hover:underline">open</RouterLink>
      </div>
      <StockRead v-if="alab" :a="alab" :headline="store.headline" :charts="false" />
      <div v-else class="card muted">{{ alabErr || 'Loading…' }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import StockRead from '../components/StockRead.vue'
import CompareTable from '../components/CompareTable.vue'
import DataTable from '../components/DataTable.vue'
import RowFilters from '../components/RowFilters.vue'
import MarketArrows from '../components/MarketArrows.vue'
import { useRoute } from 'vue-router'
import { METRIC_TIPS as T, PAPER_NOTE } from '../lib/metrics'
import { filterRows, type Col } from '../lib/table'
import { usd, pct, num, r as rr } from '../format'

const store = useLquidStore()
const status = computed(() => store.status)
const rows = computed<any[]>(() => store.compare || [])
const head = computed(() => rows.value.find((r) => r.id === store.headline) || rows.value[0])
const total = computed(() => rows.value.reduce((a, r) => a + (r.equity ?? 0), 0))
const openTotal = computed(() => rows.value.reduce((a, r) => a + r.open, 0))
const pendingTotal = computed(() => rows.value.reduce((a, r) => a + r.pending, 0))
const pending = computed(() => rows.value.flatMap((r) => (r.pendingOrders || []).map((o: any) => ({ ...o, short: r.short }))))
const newsOk = computed(() => { const s = store.status?.newsSources || {}; const ok = Object.entries(s).filter(([, v]: any) => /^(ok|partial)/.test(v)).map(([k]) => k); return ok.length ? ok.join(', ') : 'not fetched yet' })
const barsLine = computed(() => { const sm = store.status?.jobs?.[0]?.summary; if (!sm) return '—'; const f = sm.failed?.length ?? 0; return `${sm.refreshed ?? '—'} ok${f ? ` · ${f} failed (${sm.failed.slice(0, 4).map((x: any) => x.symbol).join(', ')}${f > 4 ? '…' : ''})` : ''}` })
const lastJob = computed(() => store.status?.jobs?.[0])
const route = useRoute()
const shorts = computed(() => [...new Set(pending.value.map((o: any) => o.short))].sort() as string[])
const sq = (k: string) => (route.query['s_' + k] ? String(route.query['s_' + k]) : undefined)
const pendingF = computed(() => filterRows(pending.value, { q: sq('q'), cat: sq('cat') }, { text: (r: any) => r.symbol, cat: (r: any) => r.short }))
const sigCols: Col[] = [
  { key: 'strategy', label: 'Strategy', get: (r) => r.short },
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'signal', label: 'Signal close', get: (r) => r.signalDate, fmt: (v, r) => `${usd(r.refPrice)} ${v}` },
  { key: 'max', label: 'Max paper fill', unit: 'USD', tip: T.maxFill, get: (r) => r.maxEntry, fmt: (v) => (v != null ? usd(v) : 'any'), align: 'right' },
  { key: 'why', label: 'Why', get: (r) => (r.notes || []).join(' · '), sortable: false },
]
const vetoes = computed(() => store.status?.vetoes)
const lastDaily = computed(() => (store.status?.jobs || []).find((j: any) => j.name === 'daily'))
const staleRun = computed(() => !!lastDaily.value && lastDaily.value.status !== 'ok' && lastDaily.value.status !== 'running')
const ct = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
const expo = ref<any>(null)
const expoErr = ref('')
const alab = ref<any>(null)
const alabErr = ref('')
onMounted(async () => {
  store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
  lquidApi.exposure().then((r) => (expo.value = r.data)).catch(() => (expoErr.value = 'Exposure report unavailable right now.'))
  try {
    alab.value = (await lquidApi.stock('ALAB')).data
  } catch (e: any) {
    alabErr.value = e?.response?.data?.message || 'Data not loaded yet.'
  }
})
async function resume(id: string) {
  await lquidApi.resume(id)
  await store.loadCompare()
}
</script>
