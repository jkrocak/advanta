<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-semibold">Strategies</h1>
      <p class="mt-1 inline-block rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-xs text-amber-200" data-testid="paper-note">PAPER · {{ PAPER_NOTE }}</p>
      <p class="muted text-sm">{{ strategies.length }} locked rule sets (published rules, one built from open-source Market Cipher B equivalents, and Jeremy's range-reversion idea) — each <span class="text-amber-200">locked</span> — no parameter tuning. Any change ships as a new version and is scored separately.</p>
    </div>
    <CompareTable v-if="store.compare?.length" :rows="store.compare" :headline="store.headline" />

    <div v-for="s in strategies" :key="s.key" class="card space-y-4">
      <div class="flex flex-wrap items-baseline gap-2">
        <h2 class="text-xl font-semibold">{{ s.name }}</h2>
        <span v-if="s.id === store.headline" class="pill text-lq-soft bg-lq-green/15 ring-lq-green/40">headline</span>
        <span class="muted text-sm">{{ s.key }} · locked</span>
        <RouterLink :to="`/paper?s=${s.id}`" class="ml-auto text-sm text-lq-soft hover:underline">paper account →</RouterLink>
      </div>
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
      <ul v-if="s.rulesText.notes?.length" class="list-disc space-y-1 pl-5 text-xs muted"><li v-for="x in s.rulesText.notes" :key="x">{{ x }}</li></ul>
      <div>
        <div class="card-title">Source</div>
        <ul class="list-disc space-y-1 pl-5 text-sm muted"><li v-for="x in s.source" :key="x">{{ x }}</li></ul>
      </div>
    </div>

    <div v-if="risk" class="card">
      <div class="card-title">Risk rails (identical for all)</div>
      <ul class="list-disc space-y-1.5 pl-5 text-sm">
        <li>Own paper account per strategy, {{ usd(risk.startingEquity, 0) }} each. Long only, no leverage, 0.05% slippage each way.</li>
        <li>Risk {{ pct(risk.riskPerTrade, 1) }} of equity per trade (8% stop → about {{ pct(risk.riskPerTrade / 0.08, 1) }} of equity per position).</li>
        <li>No position larger than {{ pct(risk.maxPositionPct, 0) }} of equity; keep at least {{ pct(risk.minCashReserve, 0) }} cash.</li>
        <li>Pause new entries if equity falls {{ pct(risk.drawdownPause, 0) }} below its high-water mark, until reviewed.</li>
      </ul>
    </div>
    <div class="card text-sm muted">
      No backtest results are shown on purpose. History was used once per rule set only to check the rules aren't broken
      (how often they fire), never to pick or tune them; no P&amp;L was computed. The scorecard is forward paper trading only.
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useLquidStore } from '../stores/lquid'
import CompareTable from '../components/CompareTable.vue'
import { PAPER_NOTE } from '../lib/metrics'
import { pct, usd } from '../format'

const store = useLquidStore()
const strategies = computed(() => store.strategies)
const risk = computed(() => store.strategies[0]?.risk)
onMounted(() => {
  store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
})
</script>
