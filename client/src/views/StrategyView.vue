<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 class="text-2xl font-semibold">Strategies</h1>
      <span class="text-sm muted">{{ strategies.filter((x: any) => !x.rung || x.rung === 'daily').length }} daily · 2 intraday (1h, 4h) · 1 session (15m) · rules locked</span>
    </div>

    <!-- shared limits as chips -->
    <div v-if="alloc" class="flex flex-wrap gap-1.5 text-xs" data-testid="limits">
      <span v-for="c in limits" :key="c.k" class="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/10" :title="c.tip"><span class="muted">{{ c.k }}</span> <b class="font-semibold">{{ c.v }}</b></span>
    </div>

    <CompareTable v-if="store.compare?.length" :rows="store.compare.filter((r: any) => r.sleeve)" />

    <div class="space-y-2">
      <details v-for="s in strategies" :id="strategyAnchor(s.id)" :key="s.key" class="group scroll-mt-20 rounded-xl bg-white/[0.03] ring-1 ring-lq-line">
        <summary class="flex cursor-pointer list-none items-center gap-2.5 px-3 py-3 [&::-webkit-details-marker]:hidden">
          <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: sleeveColor(s.id) }" />
          <span class="min-w-0 flex-1 truncate font-semibold">{{ s.name }}</span>
          <span class="rounded-full bg-white/5 px-2 py-0.5 text-[11px] muted ring-1 ring-white/10">{{ s.version }}</span>
          <svg viewBox="0 0 16 16" class="h-3.5 w-3.5 muted" fill="none" stroke="currentColor" stroke-width="1.6" aria-label="locked"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5.2a2.5 2.5 0 015 0V7" /></svg>
          <svg viewBox="0 0 16 16" class="h-3.5 w-3.5 muted transition group-open:rotate-90" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3.5l4.5 4.5L6 12.5" /></svg>
        </summary>
        <div class="space-y-4 px-3 pb-4">
          <div class="grid gap-4 md:grid-cols-2">
            <div>
              <div class="card-title">Entry</div>
              <ol class="list-decimal space-y-1.5 pl-5 text-sm"><li v-for="x in s.rulesText.entry" :key="x">{{ x }}</li></ol>
            </div>
            <div>
              <div class="card-title">Exit</div>
              <ul class="list-disc space-y-1.5 pl-5 text-sm"><li v-for="x in s.rulesText.exit" :key="x">{{ x }}</li></ul>
            </div>
          </div>
          <details class="text-xs muted"><summary class="cursor-pointer select-none">Source and notes</summary>
            <ul class="mt-2 list-disc space-y-1 pl-5"><li v-for="x in [...s.source, ...(s.rulesText.notes || [])]" :key="x">{{ x }}</li></ul>
          </details>
          <RouterLink :to="`/paper?s=${s.id}`" class="btn-ghost inline-block text-sm">Results →</RouterLink>
        </div>
      </details>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useLquidStore } from '../stores/lquid'
import CompareTable from '../components/CompareTable.vue'
import { sleeveColor } from '../lib/sleeves'
import { pct } from '../format'
import { strategyAnchor } from '../lib/stocknav'

const store = useLquidStore()
const strategies = computed(() => store.strategies)
const alloc = computed(() => store.status?.alloc)
const limits = computed(() => {
  const a = alloc.value
  if (!a) return []
  return [
    { k: 'per trade', v: pct(a.maxPositionPct, 0), tip: 'Largest single position, share of equity' },
    { k: 'per strategy', v: pct(a.maxSleevePct, 0), tip: 'Largest share of equity one strategy may hold at cost' },
    { k: 'invested', v: `≤ ${pct(a.maxDeployedPct, 0)}`, tip: 'At least 20% always in cash' },
    { k: '1h / 4h', v: `≤ ${pct(a.maxIntradayPct, 0)}`, tip: 'Intraday strategies together' },
    { k: 'per stock', v: pct(a.maxStockPct, 0), tip: 'Across all strategies' },
    { k: 'risk to stops', v: `≤ ${pct(a.maxOpenRiskPct, 0)}`, tip: 'Total open risk' },
    { k: 'pause at', v: `−${pct(a.drawdownPause, 0)}`, tip: 'New entries pause after this drawdown' },
  ]
})
// /strategy#s-<id> (linked from each rule checklist on a stock page): open that strategy and scroll to it
const route = useRoute()
watch([() => route.hash, () => strategies.value.length], async ([h]) => {
  if (!h || h.length < 2) return
  await nextTick()
  const el = document.getElementById(decodeURIComponent(h.slice(1)))
  if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView({ block: 'start' }) }
}, { immediate: true })
onMounted(() => {
  store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
})
</script>
