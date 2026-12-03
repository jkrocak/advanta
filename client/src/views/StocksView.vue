<template>
  <div class="space-y-4">
    <div>
      <h1 class="text-2xl font-semibold">Stocks</h1>
      <p class="muted text-sm">Every stock in the universe against today's rules, closest to a signal first. Bars through {{ scan?.date || '—' }}.</p>
    </div>
    <div class="card overflow-x-auto p-0">
      <table class="tbl">
        <thead>
          <tr>
            <th class="pl-5">Stock</th><th>Close</th><th>1d</th><th>Phase</th><th>Rules met</th><th>Pivot</th><th>To pivot</th><th>Base depth</th><th>Rel. volume</th><th>ATR %</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.symbol" class="cursor-pointer hover:bg-white/5" @click="$router.push(`/stocks/${row.symbol}`)">
            <td class="pl-5 font-semibold">
              {{ row.symbol }}
              <span v-if="row.signal" class="pill ml-1 text-lq-soft bg-lq-green/15 ring-lq-green/40">signal</span>
            </td>
            <td>{{ usd(row.close) }}</td>
            <td :class="row.change1d >= 0 ? 'up' : 'down'">{{ pct(row.change1d, 1, true) }}</td>
            <td><PhasePill :phase="row.phase" /></td>
            <td>
              <span class="inline-block h-1.5 w-16 overflow-hidden rounded bg-white/10 align-middle"><span class="block h-full bg-lq-hi" :style="{ width: (100 * row.rulesPassed) / row.rulesTotal + '%' }"></span></span>
              <span class="ml-2 muted">{{ row.rulesPassed }}/{{ row.rulesTotal }}</span>
            </td>
            <td>{{ usd(row.pivot) }}</td>
            <td :class="row.distToTrigger <= 0 ? 'up' : ''">{{ pct(row.distToTrigger, 1, true) }}</td>
            <td :class="row.baseDepth <= maxDepth ? 'up' : 'muted'">{{ pct(row.baseDepth, 0) }}</td>
            <td>{{ num(row.relVol, 2) }}x</td>
            <td class="muted">{{ pct(row.atrPct, 1) }}</td>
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
const maxDepth = computed(() => store.status?.strategy?.rules?.baseMaxDepth ?? 0.15)
const scan = ref<any>(null)
const err = ref('')
const rows = computed(() => scan.value?.rows || [])
onMounted(async () => {
  try {
    scan.value = (await lquidApi.stocks()).data
  } catch (e: any) {
    err.value = e?.response?.data?.message || 'Could not load the screener.'
  }
})
</script>
