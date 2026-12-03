<template>
  <div v-if="s" class="max-w-3xl space-y-5">
    <div>
      <h1 class="text-2xl font-semibold">{{ s.name }}</h1>
      <p class="muted text-sm">{{ s.id }}@{{ s.version }} · <span class="text-amber-200">locked</span> — rules are not tuned. Any change ships as a new version and is scored separately.</p>
    </div>
    <div class="card">
      <div class="card-title">Entry — all must be true at the close</div>
      <ol class="list-decimal space-y-1.5 pl-5 text-sm">
        <li>The market is in an uptrend: SPY closes above its 200-day average.</li>
        <li>The stock is in an uptrend: close above the 50-day average, and the 50-day above the 200-day.</li>
        <li>It has a base: over the prior {{ s.rules.baseMinBars }} trading days (~5 weeks) the high-to-low range is no deeper than {{ pct(s.rules.baseMaxDepth, 0) }}. The base high is the <b>pivot</b>.</li>
        <li>Today it closes above the pivot for the first time.</li>
        <li>On volume at least {{ s.rules.breakoutVolumeMult }}× its 50-day average.</li>
      </ol>
      <p class="mt-3 text-sm">Buy at the <b>next open</b>, only if it opens no more than {{ pct(s.rules.buyZonePct, 0) }} above the pivot. Otherwise skip.</p>
    </div>
    <div class="card">
      <div class="card-title">Exit</div>
      <ul class="list-disc space-y-1.5 pl-5 text-sm">
        <li>Stop: {{ pct(s.rules.stopLossPct, 0) }} below the fill price. If it gaps below, it sells at the open.</li>
        <li>Target: {{ pct(s.rules.profitTargetPct, 0) }} above the fill. If stop and target are both hit the same day, it counts as a stop.</li>
      </ul>
    </div>
    <div class="card">
      <div class="card-title">Risk</div>
      <ul class="list-disc space-y-1.5 pl-5 text-sm">
        <li>Risk {{ pct(s.risk.riskPerTrade, 1) }} of equity per trade (an 8% stop → about {{ pct(s.risk.riskPerTrade / s.rules.stopLossPct, 1) }} of equity per position).</li>
        <li>No position larger than {{ pct(s.risk.maxPositionPct, 0) }} of equity; keep at least {{ pct(s.risk.minCashReserve, 0) }} cash.</li>
        <li>Pause new entries if equity falls {{ pct(s.risk.drawdownPause, 0) }} below its high-water mark, until reviewed.</li>
        <li>Paper starting equity {{ usd(s.risk.startingEquity, 0) }}. Fills assume 0.05% slippage each way. Long only, no leverage.</li>
      </ul>
    </div>
    <div class="card">
      <div class="card-title">Where the rules come from</div>
      <ul class="list-disc space-y-1.5 pl-5 text-sm muted">
        <li v-for="x in s.source" :key="x">{{ x }}</li>
      </ul>
    </div>
    <div class="card text-sm muted">
      No backtest results are shown on purpose. History was only used once to check the rules aren't broken
      (they fire a few times per stock per year, not never and not every day). The scorecard is forward paper trading only.
    </div>
  </div>
  <div v-else class="card muted">Loading…</div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useLquidStore } from '../stores/lquid'
import { pct, usd } from '../format'

const store = useLquidStore()
const s = computed(() => store.status?.strategy)
onMounted(() => store.loadStatus().catch(() => {}))
</script>
