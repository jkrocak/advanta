<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end gap-3">
      <div>
        <h1 class="text-2xl font-semibold">Overview</h1>
        <p class="muted text-sm">One locked strategy, forward paper-traded from {{ paper?.account?.startedOn || '—' }}. Live results are the only scorecard.</p>
      </div>
    </div>

    <div class="grid gap-4 md:grid-cols-4">
      <div class="card">
        <div class="card-title">Paper equity</div>
        <div class="text-2xl font-semibold tabular-nums">{{ usd(paper?.account?.equity) }}</div>
        <div class="text-sm" :class="(paper?.account?.returnPct ?? 0) >= 0 ? 'up' : 'down'">{{ pct(paper?.account?.returnPct, 2, true) }} since start</div>
      </div>
      <div class="card">
        <div class="card-title">Live trades closed</div>
        <div class="text-2xl font-semibold tabular-nums">{{ sc?.trades ?? 0 }}</div>
        <div class="text-sm muted">win rate {{ sc?.winRate == null ? '—' : pct(sc.winRate, 0) }} · avg {{ rr(sc?.avgR) }}</div>
      </div>
      <div class="card">
        <div class="card-title">Open / pending</div>
        <div class="text-2xl font-semibold tabular-nums">{{ paper?.open?.length ?? 0 }} / {{ paper?.pending?.length ?? 0 }}</div>
        <div class="text-sm muted">max drawdown {{ pct(paper?.account?.maxDrawdown, 1) }}</div>
      </div>
      <div class="card">
        <div class="card-title">Market filter</div>
        <div class="text-2xl font-semibold" :class="status?.market?.uptrend ? 'up' : 'down'">{{ status?.market?.uptrend ? 'Uptrend' : 'Not in uptrend' }}</div>
        <div class="text-sm muted">SPY {{ num(status?.market?.close) }} vs 200d {{ num(status?.market?.sma200) }}</div>
      </div>
    </div>

    <div v-if="paper?.account?.paused" class="card border-amber-500/40 text-amber-200">
      New entries paused: {{ paper.account.pauseReason }}
      <button class="btn-ghost ml-3" @click="resume">Review done — resume</button>
    </div>

    <div class="grid gap-5 lg:grid-cols-3">
      <div class="card lg:col-span-2">
        <div class="card-title">Signals for the next open</div>
        <table v-if="paper?.pending?.length" class="tbl">
          <thead><tr><th>Stock</th><th>Signal close</th><th>Pivot</th><th>Buy up to</th><th>Why</th></tr></thead>
          <tbody>
            <tr v-for="o in paper.pending" :key="o._id">
              <td><RouterLink :to="`/stocks/${o.symbol}`" class="font-semibold hover:underline">{{ o.symbol }}</RouterLink></td>
              <td>{{ usd(o.refPrice) }} <span class="muted text-xs">{{ o.signalDate }}</span></td>
              <td>{{ usd(o.pivot) }}</td>
              <td>{{ usd(o.maxEntry) }}</td>
              <td class="muted text-xs">{{ o.notes?.join(' · ') }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="muted text-sm">No breakout signals on the latest close. Most days have none — the rules wait for a tight base that clears its pivot on heavy volume.</p>
      </div>
      <div class="card">
        <div class="card-title">Data &amp; jobs</div>
        <dl class="grid grid-cols-2 gap-y-1 text-sm">
          <dt class="muted">Source</dt><dd>{{ status?.dataSource }}</dd>
          <dt class="muted">Bars through</dt><dd>{{ status?.market?.date }}</dd>
          <dt class="muted">Universe</dt><dd>{{ status?.universeSize }} stocks</dd>
          <dt class="muted">Strategy</dt><dd>{{ status?.strategy?.id }}@{{ status?.strategy?.version }}</dd>
          <dt class="muted">Last run</dt><dd>{{ lastJob ? `${lastJob.key} · ${lastJob.status}` : '—' }}</dd>
          <dt class="muted">Alpaca</dt><dd>{{ status?.alpacaConfigured ? 'connected (paper)' : 'not configured' }}</dd>
        </dl>
        <p class="mt-2 text-xs muted">Runs automatically after 5 PM ET on weekdays.</p>
      </div>
    </div>

    <div>
      <div class="mb-3 flex items-center gap-3">
        <h2 class="text-lg font-semibold">ALAB — current read</h2>
        <RouterLink to="/stocks/ALAB" class="text-sm text-lq-soft hover:underline">open</RouterLink>
      </div>
      <StockRead v-if="alab" :a="alab" :base="status?.strategy?.rules?.baseMinBars" />
      <div v-else class="card muted">{{ alabErr || 'Loading…' }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import StockRead from '../components/StockRead.vue'
import { usd, pct, num, r as rr } from '../format'

const store = useLquidStore()
const status = computed(() => store.status)
const paper = computed(() => store.paper)
const sc = computed(() => store.paper?.scorecard)
const lastJob = computed(() => store.status?.jobs?.[0])
const alab = ref<any>(null)
const alabErr = ref('')
onMounted(async () => {
  store.loadStatus().catch(() => {})
  store.loadPaper().catch(() => {})
  try {
    alab.value = (await lquidApi.stock('ALAB')).data
  } catch (e: any) {
    alabErr.value = e?.response?.data?.message || 'Data not loaded yet.'
  }
})
async function resume() {
  await lquidApi.resume()
  await store.loadPaper()
}
</script>
