<template>
  <div class="grid gap-5 lg:grid-cols-5">
    <div class="card lg:col-span-3">
      <div class="mb-3 flex flex-wrap items-baseline gap-3">
        <h2 class="text-2xl font-semibold">{{ a.symbol }}</h2>
        <span class="text-xl tabular-nums">{{ usd(a.last.c) }}</span>
        <span :class="a.change1d >= 0 ? 'up' : 'down'" class="tabular-nums">{{ pct(a.change1d, 2, true) }}</span>
        <PhasePill :phase="a.phase.phase" />
        <span class="muted ml-auto text-xs">daily bars through {{ a.asOf }} · {{ a.source }}</span>
      </div>
      <PriceChart :bars="a.chart" :lines="lines" />
      <p class="muted mt-2 text-xs">Green line: 50-day average. Gold line: 200-day average. Dashed: current {{ base }}-day base (pivot / low).</p>
    </div>
    <div class="space-y-5 lg:col-span-2">
      <div class="card">
        <div class="card-title">Phase read</div>
        <p class="mb-2">
          <PhasePill :phase="a.phase.phase" /> <span class="muted text-sm">confidence {{ a.phase.confidence }} · since {{ a.phase.since }}</span>
        </p>
        <ul class="list-disc space-y-1 pl-5 text-sm muted">
          <li v-for="e in a.phase.evidence" :key="e">{{ e }}</li>
          <li>{{ pct(a.allTimeHigh.drawdown, 0) }} from the high of {{ usd(a.allTimeHigh.price) }} ({{ a.allTimeHigh.date }})</li>
          <li>Average daily range (ATR) {{ pct(a.indicators.atrPct, 1) }} of price · RSI {{ num(a.indicators.rsi14, 0) }}</li>
        </ul>
      </div>
      <div class="card">
        <div class="card-title">Strategy rules today ({{ a.strategy.key }})</div>
        <p v-if="a.strategy.signal" class="mb-3 rounded-lg bg-lq-green/15 p-2 text-sm text-lq-soft">
          Signal: buy at next open if price ≤ {{ usd(a.strategy.signal.maxEntry) }}
        </p>
        <p v-else class="mb-3 text-sm muted">No signal. {{ failing }} of {{ a.strategy.checklist.length }} rules not met.</p>
        <Checklist :items="a.strategy.checklist" />
        <p v-if="a.strategy.plan && !baseOk" class="mt-4 rounded-lg border border-lq-line p-3 text-sm muted">
          No valid base yet: the last {{ base }} days span {{ pct(a.strategy.baseDepth, 0) }} high-to-low; the rules need a base no deeper than {{ pct(a.strategy.rules.baseMaxDepth, 0) }} before a breakout counts.
        </p>
        <div v-if="a.strategy.plan && baseOk" class="mt-4 rounded-lg border border-lq-line p-3 text-sm">
          <div class="mb-1 font-medium">If it breaks out of today's base</div>
          <div class="grid grid-cols-2 gap-x-4 gap-y-1 muted">
            <span>Trigger: close above</span><span class="text-lq-text tabular-nums">{{ usd(a.strategy.plan.pivot) }}</span>
            <span>Buy only up to</span><span class="text-lq-text tabular-nums">{{ usd(a.strategy.plan.buyUpTo) }}</span>
            <span>Stop (−{{ pct(a.strategy.rules.stopLossPct, 0) }})</span><span class="text-lq-text tabular-nums">{{ usd(a.strategy.plan.stopIfFilledAtPivot) }}</span>
            <span>Target (+{{ pct(a.strategy.rules.profitTargetPct, 0) }})</span><span class="text-lq-text tabular-nums">{{ usd(a.strategy.plan.targetIfFilledAtPivot) }}</span>
            <span>Volume needed</span><span class="text-lq-text tabular-nums">{{ Math.round(a.strategy.plan.minVolume).toLocaleString() }}</span>
          </div>
          <p class="mt-2 text-xs muted">Stop/target shown for a fill at the pivot; actual levels are set from the real fill price. All other rules must also pass.</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import PriceChart from './PriceChart.vue'
import Checklist from './Checklist.vue'
import PhasePill from './PhasePill.vue'
import { usd, pct, num } from '../format'

const props = defineProps<{ a: any; base?: number }>()
const base = computed(() => props.a.strategy.rules?.baseMinBars ?? props.base ?? 25)
const baseOk = computed(() => props.a.strategy.baseDepth <= props.a.strategy.rules.baseMaxDepth)
const failing = computed(() => props.a.strategy.checklist.filter((c: any) => !c.pass).length)
const lines = computed(() => [
  { price: props.a.strategy.pivot, title: 'pivot', color: '#3ED67A' },
  { price: props.a.strategy.baseLow, title: 'base low', color: '#8FA396' },
])
</script>
