<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-semibold">Overview</h1>
      <p class="muted text-sm">Four locked rule sets, each forward paper-traded in its own $10k account. Live results are the only scorecard.</p>
    </div>

    <div v-if="head" class="grid gap-4 md:grid-cols-4">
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
      <div class="card">
        <div class="card-title">Market filter</div>
        <div class="text-2xl font-semibold" :class="status?.market?.uptrend ? 'up' : 'down'">{{ status?.market?.uptrend ? 'Uptrend' : 'Not in uptrend' }}</div>
        <div class="text-sm muted">SPY {{ num(status?.market?.close) }} vs 200d {{ num(status?.market?.sma200) }}</div>
      </div>
    </div>

    <div>
      <h2 class="mb-3 text-lg font-semibold">Side by side (live only)</h2>
      <CompareTable v-if="rows.length" :rows="rows" :headline="store.headline" />
      <div v-else class="card muted">Loading…</div>
    </div>

    <div v-for="r in rows.filter((x) => x.paused)" :key="r.id" class="card border-amber-500/40 text-amber-200">
      {{ r.name }}: new entries paused after a 10% drawdown.
      <button class="btn-ghost ml-3" @click="resume(r.id)">Review done — resume</button>
    </div>

    <div class="grid gap-5 lg:grid-cols-3">
      <div class="card lg:col-span-2">
        <div class="card-title">Signals for the next open</div>
        <table v-if="pending.length" class="tbl">
          <thead><tr><th>Strategy</th><th>Stock</th><th>Signal close</th><th>Buy up to</th><th>Why</th></tr></thead>
          <tbody>
            <tr v-for="o in pending" :key="o._id">
              <td class="muted text-xs">{{ o.short }}</td>
              <td><RouterLink :to="`/stocks/${o.symbol}`" class="font-semibold hover:underline">{{ o.symbol }}</RouterLink></td>
              <td>{{ usd(o.refPrice) }} <span class="muted text-xs">{{ o.signalDate }}</span></td>
              <td>{{ o.maxEntry != null ? usd(o.maxEntry) : 'any' }}</td>
              <td class="muted text-xs">{{ o.notes?.join(' · ') }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="muted text-sm">No signals on the latest close in any account.</p>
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
        <h2 class="text-lg font-semibold">ALAB — current read</h2>
        <RouterLink to="/stocks/ALAB" class="text-sm text-lq-soft hover:underline">open</RouterLink>
      </div>
      <StockRead v-if="alab" :a="alab" :headline="store.headline" />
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
const alab = ref<any>(null)
const alabErr = ref('')
onMounted(async () => {
  store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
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
