<template>
  <div class="mx-auto max-w-5xl space-y-4">
    <!-- (a) headline: total equity, today, since start vs the market -->
    <section v-if="pf?.ready" class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2" data-testid="headline">
      <div>
        <div class="text-xs uppercase tracking-wide muted">Paper portfolio · one account for all strategies</div>
        <div class="text-4xl font-semibold tabular-nums" data-testid="equity">{{ usd(pf.equity) }}</div>
        <div class="mt-0.5 text-sm">
          <span :class="tone(pf.today?.change)" data-testid="today">Today {{ signed(pf.today?.change, (v) => usd(v)) }} ({{ pct(pf.today?.changePct, 2, true) }})</span>
          <span class="muted">&nbsp;·&nbsp;since {{ day(pf.startedOn) }}&nbsp;</span><span :class="tone(pf.returnPct)">{{ pct(pf.returnPct, 2, true) }}</span>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 text-xs" data-testid="bench">
        <span v-for="b in pf.benchmarks" :key="b.symbol" class="rounded-full bg-white/5 px-2.5 py-1" :title="`${b.symbol} close ${b.from} → ${b.to}`">{{ b.symbol === 'SPY' ? 'S&P 500' : 'Nasdaq-100' }} <span :class="tone(b.returnPct)">{{ pct(b.returnPct, 2, true) }}</span></span>
        <span class="rounded-full bg-white/5 px-2.5 py-1">Portfolio <span :class="tone(pf.returnPct)">{{ pct(pf.returnPct, 2, true) }}</span></span>
      </div>
    </section>
    <div v-else class="card muted">{{ pfErr || 'Loading…' }}</div>

    <!-- (d) one plain status line + at most a few attention items -->
    <section v-if="pf?.ready" class="card flex items-start gap-3 py-3" data-testid="status-line">
      <span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" :class="attention.length ? 'bg-amber-400' : 'bg-lq-soft'" />
      <div class="min-w-0 text-sm">
        <p>{{ statusLine }}</p>
        <RouterLink v-if="prov" to="/trades?tab=pending" class="mt-0.5 inline-block text-xs text-lq-soft hover:underline" data-testid="waiting-count">Waiting: {{ prov.counts.likely }} likely (provisional), {{ prov.counts.confirmed }} confirmed{{ prov.counts.notConfirmed ? `, ${prov.counts.notConfirmed} didn't confirm` : '' }} →</RouterLink>
        <ul v-if="attention.length" class="mt-1 space-y-0.5 text-amber-200">
          <li v-for="a in attention.slice(0, 3)" :key="a.text">
            {{ a.text }}
            <button v-if="a.resume" class="btn-ghost ml-2 text-xs" @click="resume">Review done, resume</button>
            <button v-else-if="a.details" class="ml-1 text-xs underline" @click="openDetails">details</button>
          </li>
        </ul>
      </div>
    </section>

    <!-- (b) open trades and (c) money in use vs cash -->
    <div v-if="pf?.ready" class="grid gap-4 md:grid-cols-2">
      <AllocationCard :pf="pf" />
      <OpenTradesCard :pf="pf" />
    </div>

    <!-- (e) what happened today -->
    <section v-if="pf?.ready" class="card" data-testid="today-card">
      <div class="flex items-baseline justify-between gap-2">
        <div class="card-title">What happened · {{ day(pf.session) }}</div>
        <RouterLink to="/trades?tab=activity" class="text-xs text-lq-soft hover:underline">all activity →</RouterLink>
      </div>
      <ul v-if="happened.length" class="mt-1 space-y-1.5 text-sm">
        <li v-for="(e, k) in happened" :key="k" class="flex items-center gap-2.5">
          <StatusIcon :kind="e.kind === 'entry' ? 'filled' : e.kind === 'exit' ? 'confirmed' : e.kind === 'veto' ? 'missed' : 'skipped'" :title="verb(e)" />
          <RouterLink :to="`/stocks/${e.symbol}`" class="font-semibold hover:underline">{{ e.symbol }}</RouterLink>
          <span class="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-xs ring-1 ring-white/10"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(e.sleeve) }" />{{ shortName(e.sleeve) }}</span>
          <span class="ml-auto truncate text-xs muted" :title="e.memo">{{ e.kind === 'entry' || e.kind === 'exit' ? `${verb(e)} ${e.shares} @ ${usd(e.price)}` : verb(e) }}</span>
        </li>
      </ul>
      <p v-else class="mt-1 text-sm muted">Nothing yet{{ pf.pending.length ? ` · ${pf.pending.length} waiting` : '' }}</p>
    </section>

    <!-- details: everything that used to be on this page, one click away -->
    <details ref="det" class="card" data-testid="details" :open="detailsOpen" @toggle="onToggle">
      <summary class="cursor-pointer select-none text-sm font-semibold">Details <span class="font-normal muted">· strategies side by side, signals, controls, market, data &amp; jobs, ALAB</span></summary>
      <div v-if="detailsOpen" class="mt-4 space-y-5">
        <p class="text-xs muted">Data as of {{ status?.market?.date || '—' }} close (end-of-day bars) · 1h bars through {{ pf?.intradayThrough?.range_reversion_1h?.slice(0, 10) || '—' }} · last nightly run {{ lastDaily ? `${lastDaily.status} ${ct(lastDaily.finishedAt || lastDaily.startedAt)}` : '—' }}</p>

        <div>
          <h2 class="mb-2 text-base font-semibold">Strategies side by side (sleeves of the one portfolio)</h2>
          <CompareTable v-if="sleeveRows.length" :rows="sleeveRows" :headline="store.headline" />
          <div v-else class="muted text-sm">Loading…</div>
        </div>

        <div>
          <h2 class="mb-1 text-base font-semibold">Shadow benchmarks: random-entry controls</h2>
          <p class="mb-2 text-xs muted">Comparison accounts with their own $10,000 each, not part of the portfolio's money. Each one buys a random stock whenever its strategy signals, with the same stop and target shape, to test whether the strategy picks better stocks than chance.</p>
          <div class="overflow-x-auto">
            <table class="w-full text-sm tabular-nums">
              <thead class="text-left text-xs muted"><tr><th class="py-1 pr-3 font-normal">Control</th><th class="pr-3 text-right font-normal">Equity</th><th class="pr-3 text-right font-normal">Return</th><th class="pr-3 text-right font-normal">Open</th><th class="pr-3 text-right font-normal">Closed</th><th class="text-right font-normal">Avg R</th></tr></thead>
              <tbody><tr v-for="c in pf?.controls || []" :key="c.id" class="border-t border-lq-line/60"><td class="py-1 pr-3"><RouterLink :to="`/paper?s=${c.id}`" class="hover:underline">{{ c.name }}</RouterLink></td><td class="pr-3 text-right">{{ usd(c.equity, 0) }}</td><td class="pr-3 text-right" :class="tone(c.returnPct)">{{ pct(c.returnPct, 2, true) }}</td><td class="pr-3 text-right">{{ c.open }}</td><td class="pr-3 text-right">{{ c.closed }}</td><td class="text-right">{{ rr(c.avgR) }}</td></tr></tbody>
            </table>
          </div>
        </div>

        <div class="card bg-white/[0.02]" data-testid="exposure-card">
          <div class="card-title">Exposure against the caps (enforced on every entry)</div>
          <template v-if="expo">
            <p class="text-sm">In trades {{ usd(expo.invested, 0) }} · held for next open {{ usd(expo.reserved, 0) }} · 1h / 4h strategies {{ usd(expo.intradayCost, 0) }} of {{ pct(expo.limits.intradayPct, 0) }} · risk to stops {{ pct(expo.openRiskPct, 2) }} of {{ pct(expo.limits.totalOpenRiskPct, 0) }}</p>
            <div v-if="expo.rows.length" class="mt-2 overflow-x-auto">
              <table class="w-full text-xs tabular-nums">
                <thead class="muted text-left"><tr><th class="py-0.5 pr-3 font-normal">Stock</th><th class="pr-3 text-right font-normal">Value</th><th class="pr-3 text-right font-normal">% of equity</th><th class="pr-3 text-right font-normal">Risk to stops</th><th class="font-normal">Strategies</th></tr></thead>
                <tbody><tr v-for="r in expo.rows" :key="r.symbol" class="border-t border-lq-line/60"><td class="py-0.5 pr-3"><RouterLink :to="`/stocks/${r.symbol}`" class="font-semibold hover:underline">{{ r.symbol }}</RouterLink></td><td class="pr-3 text-right">{{ usd(r.value, 0) }}</td><td class="pr-3 text-right" :class="r.overCap ? 'text-amber-200' : ''">{{ pct(r.pctOfCombined, 1) }}</td><td class="pr-3 text-right">{{ usd(r.risk, 0) }}</td><td class="whitespace-nowrap">{{ r.accounts.map((x: any) => `${x.account} ${x.shares}`).join(' · ') }}</td></tr></tbody>
              </table>
            </div>
            <p v-else class="muted text-xs">No open positions.</p>
          </template>
          <p v-else class="muted text-sm">{{ expoErr || 'Loading…' }}</p>
        </div>

        <MarketArrows :ctx="status?.marketContext" />

        <div class="grid gap-5 lg:grid-cols-3">
          <div class="card lg:col-span-2">
            <div class="card-title">Paper signals for the next open ({{ pendingF.length }}<template v-if="pendingF.length !== pending.length"> of {{ pending.length }}</template>)</div>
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
            <p v-else class="muted text-sm">No paper signals waiting for the next open.</p>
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
              <dt class="muted">Health</dt><dd>{{ health ? (health.ok ? 'all checks ok' : 'needs attention') : '—' }}</dd>
              <dt class="muted">News vetoes</dt><dd>{{ vetoes ? `${vetoes.buysBlocked} buys blocked · ${vetoes.stocksFlagged} flagged` : '—' }} <RouterLink to="/stocks?news=veto" class="text-xs text-lq-soft hover:underline">see</RouterLink></dd>
            </dl>
            <ul v-if="health" class="mt-2 space-y-0.5 text-xs">
              <li v-for="(c, k) in health.checks" :key="k" :class="c.ok ? 'muted' : 'text-amber-200'">{{ c.ok ? '✓' : '!' }} {{ k }}: {{ c.detail }}</li>
            </ul>
            
          </div>
        </div>

        <div v-if="pf?.archived?.length" class="flex flex-wrap gap-x-2 gap-y-1 text-xs muted" data-testid="archived">
          <span>Archived per-strategy accounts (before the shared portfolio, read-only):</span>
          <RouterLink v-for="a in pf.archived" :key="a.name" :to="`/paper?s=${a.strategyId}&archive=1`" class="underline hover:text-lq-text">{{ a.strategyId }}</RouterLink>
        </div>

        <div>
          <div class="mb-2 flex items-center gap-3">
            <h2 class="text-base font-semibold">ALAB, current paper read</h2>
            <RouterLink to="/stocks/ALAB" class="text-sm text-lq-soft hover:underline">open</RouterLink>
          </div>
          <StockRead v-if="alab" :a="alab" :headline="store.headline" :charts="false" />
          <div v-else class="card muted">{{ alabErr || 'Loading…' }}</div>
        </div>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import StatusIcon from '../components/StatusIcon.vue'
import { useRoute, useRouter } from 'vue-router'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import StockRead from '../components/StockRead.vue'
import CompareTable from '../components/CompareTable.vue'
import DataTable from '../components/DataTable.vue'
import RowFilters from '../components/RowFilters.vue'
import MarketArrows from '../components/MarketArrows.vue'
import AllocationCard from '../components/AllocationCard.vue'
import OpenTradesCard from '../components/OpenTradesCard.vue'
import { METRIC_TIPS as T, PAPER_NOTE } from '../lib/metrics'
import { filterRows, type Col } from '../lib/table'
import { day, sleeveColor, signed } from '../lib/sleeves'
import { usd, pct, r as rr } from '../format'

const store = useLquidStore()
const route = useRoute()
const router = useRouter()
const status = computed(() => store.status)
const pf = computed(() => store.portfolio)
const pfErr = ref('')
const health = ref<any>(null)
const tone = (x: number | null | undefined) => (x == null || Math.abs(x) < 1e-9 ? 'muted' : x > 0 ? 'up' : 'down')

const CHECK_TEXT: Record<string, string> = {
  marketData: 'Price data is behind the last close',
  dailyJob: 'The nightly job did not finish',
  intradayJob: 'The hourly job failed',
  paperAccounts: 'The portfolio is behind the last close',
  database: 'The database is not answering',
}
const attention = computed(() => {
  const out: { text: string; resume?: boolean; details?: boolean }[] = []
  if (pf.value?.paused) out.push({ text: `New entries paused: ${pf.value.pauseReason || 'drawdown rule'}`, resume: true })
  for (const [k, c] of Object.entries((health.value?.checks || {}) as Record<string, any>)) if (!c.ok) out.push({ text: CHECK_TEXT[k] || k, details: true })
  return out
})
const prov = ref<any>(null)
const statusLine = computed(() => {
  const p = pf.value
  if (!p?.ready) return ''
  const n = p.open.length
  return `Paper trading. ${n} trade${n === 1 ? '' : 's'} open, ${Math.round(p.cashPct * 100)}% in cash. ${attention.value.length ? `${attention.value.length} item${attention.value.length === 1 ? ' needs' : 's need'} attention.` : 'Nothing needs attention.'}`
})
const happened = computed(() => {
  const ev = [...(pf.value?.events || [])]
  const rank: Record<string, number> = { entry: 0, exit: 0, veto: 1, skip: 2 }
  return ev.sort((a, b) => rank[a.kind] - rank[b.kind] || String(b.at).localeCompare(String(a.at))).slice(0, 5)
})
const verb = (e: any) => (e.kind === 'entry' ? 'Bought' : e.kind === 'exit' ? 'Sold' : e.kind === 'veto' ? 'News veto' : 'Skipped')

// details (lazy)
const detailsOpen = ref(route.query.details === '1')
const det = ref<HTMLDetailsElement | null>(null)
function onToggle(e: Event) {
  detailsOpen.value = (e.target as HTMLDetailsElement).open
  if (detailsOpen.value) loadDetails()
}
function openDetails() {
  detailsOpen.value = true
  loadDetails()
  setTimeout(() => det.value?.scrollIntoView({ behavior: 'smooth' }), 50)
}
const sleeveRows = computed<any[]>(() => (store.compare || []).filter((r: any) => r.sleeve))
const pending = computed(() => (pf.value?.pending || []).map((o: any) => ({ ...o, short: (store.compare || []).find((r: any) => r.id === o.strategyId)?.short ?? o.strategyId })))
const newsOk = computed(() => { const s = store.status?.newsSources || {}; const ok = Object.entries(s).filter(([, v]: any) => /^(ok|partial)/.test(v)).map(([k]) => k); return ok.length ? ok.join(', ') : 'not fetched yet' })
const barsLine = computed(() => { const sm = store.status?.jobs?.[0]?.summary; if (!sm) return '—'; const f = sm.failed?.length ?? 0; return `${sm.refreshed ?? '—'} ok${f ? ` · ${f} failed (${sm.failed.slice(0, 4).map((x: any) => x.symbol).join(', ')}${f > 4 ? '…' : ''})` : ''}` })
const lastJob = computed(() => store.status?.jobs?.[0])
const shorts = computed(() => [...new Set(pending.value.map((o: any) => o.short))].sort() as string[])
const sq = (k: string) => (route.query['s_' + k] ? String(route.query['s_' + k]) : undefined)
const pendingF = computed(() => filterRows(pending.value, { q: sq('q'), cat: sq('cat') }, { text: (r: any) => r.symbol, cat: (r: any) => r.short }))
const sigCols: Col[] = [
  { key: 'strategy', label: 'Strategy', get: (r) => r.short },
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'signal', label: 'Signal close', get: (r) => r.signalDate, fmt: (v, r) => `${usd(r.refPrice)} ${v}` },
  { key: 'max', label: 'Max paper fill', unit: 'USD', tip: T.maxFill, get: (r) => r.maxEntry, fmt: (v) => (v != null ? usd(v) : 'any'), align: 'right' },
  { key: 'res', label: 'Held for it', unit: 'USD', get: (r) => r.reserved?.cost ?? 0, fmt: (v, r) => (r.reserved?.shares ? `${r.reserved.shares} sh · ${usd(v, 0)}` : 'no room held'), align: 'right' },
  { key: 'why', label: 'Why', get: (r) => (r.notes || []).join(' · '), sortable: false },
]
const vetoes = computed(() => store.status?.vetoes)
const lastDaily = computed(() => (store.status?.jobs || []).find((j: any) => j.name === 'daily'))
const ct = (iso?: string) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—')
const shortName = (id: string) => pf.value?.sleeves?.find((x: any) => x.id === id)?.short ?? id
const expo = ref<any>(null)
const expoErr = ref('')
const alab = ref<any>(null)
const alabErr = ref('')
let detailsLoaded = false
async function loadDetails() {
  if (detailsLoaded) return
  detailsLoaded = true
  store.loadCompare().catch(() => {})
  lquidApi.exposure().then((r) => (expo.value = r.data)).catch(() => (expoErr.value = 'Exposure report unavailable right now.'))
  try {
    alab.value = (await lquidApi.stock('ALAB')).data
  } catch (e: any) {
    alabErr.value = e?.response?.data?.message || 'Data not loaded yet.'
  }
}
onMounted(() => {
  store.loadStatus().catch(() => {})
  store.loadPortfolio().catch((e: any) => (pfErr.value = e?.response?.data?.message || 'Portfolio not available yet.'))
  lquidApi.health().then((r) => (health.value = r.data)).catch(() => {})
  lquidApi.provisional().then((r) => (prov.value = r.data)).catch(() => {})
  if (detailsOpen.value) loadDetails()
})
async function resume() {
  await lquidApi.portfolioResume()
  await store.loadPortfolio()
  router.replace({ query: { ...route.query } })
}
</script>
