<template>
  <div class="space-y-4">
    <div>
      <h1 class="text-2xl font-semibold">Stocks</h1>
      <p class="muted text-sm">Every stock in the universe against every rule set (rules met / signal), signals first, then most oversold. Bars through {{ scan?.date || '—' }}.</p>
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <input v-model="q" placeholder="Filter by symbol…" class="w-48 rounded-lg border border-lq-line bg-transparent px-3 py-1.5 text-sm outline-none focus:border-lq-hi" />
      <label class="flex items-center gap-1.5 text-sm muted"><input v-model="onlySignals" type="checkbox" /> signals / vetoes only</label>
      <span class="muted text-xs">{{ shown.length }} of {{ rows.length }} stocks · {{ status?.universe?.version }}: {{ status?.universe?.original }} original + {{ status?.universe?.added }} added</span>
    </div>
    <div class="card overflow-x-auto p-0">
      <table class="tbl">
        <thead>
          <tr>
            <th class="pl-5">Stock</th><th>Close</th><th>1d</th><th>Phase</th><th v-for="x in strategies" :key="x.id">{{ x.short }}</th><th>RSI(2)</th><th>&gt; 200d</th><th>To pivot</th><th>Base depth</th><th>News (3d)</th><th>Last earnings</th><th>Rel. vol</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in shown" :key="row.symbol" class="cursor-pointer hover:bg-white/5" @click="$router.push(`/stocks/${row.symbol}`)">
            <td class="pl-5 font-semibold">{{ row.symbol }}<span v-if="row.added" class="ml-1 text-[10px] font-normal muted" title="added in universe_v1 (2026-12-02)">new</span></td>
            <td>{{ usd(row.close) }}</td>
            <td :class="row.change1d >= 0 ? 'up' : 'down'">{{ pct(row.change1d, 1, true) }}</td>
            <td><PhasePill :phase="row.phase" /></td>
            <td v-for="x in strategies" :key="x.id">
              <span v-if="row.strategies?.[x.id]?.signal" class="pill text-lq-soft bg-lq-green/15 ring-lq-green/40">signal</span>
              <span v-else class="muted">{{ row.strategies?.[x.id]?.passed }}/{{ row.strategies?.[x.id]?.total }}</span>
            </td>
            <td :class="row.rsi2 < 5 ? 'up' : ''">{{ num(row.rsi2, 1) }}</td>
            <td :class="row.aboveSma200 ? 'up' : 'down'">{{ row.aboveSma200 ? 'yes' : 'no' }}</td>
            <td>{{ pct(row.distToPivot, 1, true) }}</td>
            <td :class="row.baseDepth <= 0.15 ? 'up' : 'muted'">{{ pct(row.baseDepth, 0) }}</td>
            <td class="text-xs">
              <template v-if="row.news">{{ row.news.recent }}<span v-if="row.news.ratio != null" class="muted"> · {{ row.news.ratio.toFixed(1) }}×</span>
                <span v-if="row.news.veto" class="pill ml-1 text-red-200 bg-red-500/10 ring-red-400/30">veto</span>
                <span v-else-if="row.news.absorption" class="pill ml-1 text-lq-soft bg-lq-green/15 ring-lq-green/40">absorbed</span>
              </template><span v-else class="muted">—</span>
            </td>
            <td class="text-xs">
              <template v-if="row.lastEarnings">{{ row.lastEarnings.date }} <span v-if="row.lastEarnings.surprisePct != null" :class="row.lastEarnings.surprisePct > 0 ? 'up' : 'down'">{{ num(row.lastEarnings.surprisePct, 0) }}%</span></template>
              <span v-else class="muted">—</span>
            </td>
            <td>{{ num(row.relVol, 2) }}x</td>
          </tr>
        </tbody>
      </table>
      <p v-if="!rows.length" class="p-5 muted">{{ err || 'Loading…' }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { lquidApi } from '../api'
import PhasePill from '../components/PhasePill.vue'
import { useLquidStore } from '../stores/lquid'
import { usd, pct, num } from '../format'

const store = useLquidStore()
const strategies = computed(() => store.strategies)
if (!store.status) store.loadStatus().catch(() => {})
const scan = ref<any>(null)
const err = ref('')
const rows = computed<any[]>(() => scan.value?.rows || [])
const status = computed(() => store.status)
const q = ref('')
const onlySignals = ref(false)
const shown = computed(() => rows.value.filter((r) => (!q.value || r.symbol.includes(q.value.trim().toUpperCase())) && (!onlySignals.value || r.signals.length || r.news?.veto)))
onMounted(async () => {
  try {
    scan.value = (await lquidApi.stocks()).data
  } catch (e: any) {
    err.value = e?.response?.data?.message || 'Could not load the screener.'
  }
})
</script>
