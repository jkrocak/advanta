<template>
  <div class="card" data-testid="alloc-card">
    <div class="flex items-baseline justify-between gap-2">
      <div class="card-title">Money in trades vs cash</div>
      <RouterLink to="/paper" class="text-xs text-lq-soft hover:underline">by strategy →</RouterLink>
    </div>
    <!-- one bar = total equity; segments = each strategy's money in trades, then reserved, then cash -->
    <div class="relative mt-2 h-7 w-full overflow-hidden rounded-lg" :style="{ background: CASH_COLOR }" role="img" :aria-label="`${pct(investedPct, 0)} in trades, ${pct(pf.cashPct, 0)} cash`">
      <div class="flex h-full w-full">
        <RouterLink v-for="s in used" :key="s.id" :to="`/strategy?s=${s.id}&view=trades&tab=open`" class="h-full transition-opacity hover:opacity-80" :style="{ width: `${(s.cost / pf.equity) * 100}%`, background: sleeveColor(s.id) }" :title="`${s.name}: ${usd(s.cost, 0)}`" />
        <RouterLink v-if="pf.reserved > 0" to="/strategy?s=all&view=trades&tab=pending" class="h-full" :style="{ width: `${(pf.reserved / pf.equity) * 100}%`, background: 'repeating-linear-gradient(45deg,#3ED67A55 0 4px,transparent 4px 8px)' }" :title="`Held for the next open: ${usd(pf.reserved, 0)}`" />
      </div>
      <div class="absolute inset-y-0 border-l-2 border-dashed border-amber-300/70" :style="{ left: `${pf.alloc.maxDeployedPct * 100}%` }" title="Most that can ever be in trades (80%)" />
    </div>
    <div class="mt-1 flex items-center justify-between gap-2 text-[11px] muted"><span>whole bar = {{ usd(pf.equity, 0) }}</span><span class="inline-flex items-center gap-1"><span class="inline-block h-3 border-l-2 border-dashed border-amber-300/70" />max {{ pct(pf.alloc.maxDeployedPct, 0) }} in trades</span></div>
    <div class="mt-3 grid grid-cols-3 gap-2 text-center">
      <RouterLink to="/strategy?s=all&view=trades&tab=open" class="rounded-lg bg-white/5 px-2 py-2 hover:bg-white/10"><div class="text-[11px] muted">In trades</div><div class="font-semibold tabular-nums">{{ usd(pf.invested, 0) }}</div><div class="text-[11px] muted">{{ pct(investedPct, 0) }}</div></RouterLink>
      <RouterLink to="/strategy?s=all&view=trades&tab=pending" class="rounded-lg bg-white/5 px-2 py-2 hover:bg-white/10"><div class="text-[11px] muted">Held for next open</div><div class="font-semibold tabular-nums">{{ usd(pf.reserved, 0) }}</div><div class="text-[11px] muted">{{ pf.pending.length }} signal{{ pf.pending.length === 1 ? '' : 's' }}</div></RouterLink>
      <div class="rounded-lg bg-white/5 px-2 py-2"><div class="text-[11px] muted">Cash</div><div class="font-semibold tabular-nums">{{ usd(pf.cash, 0) }}</div><div class="text-[11px] muted">{{ pct(pf.cashPct, 0) }}</div></div>
    </div>
    <ul v-if="used.length" class="mt-3 space-y-1.5">
      <li v-for="s in used" :key="s.id">
        <RouterLink :to="`/strategy?s=${s.id}&view=money`" class="flex items-center gap-2 text-sm hover:underline">
          <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: sleeveColor(s.id) }" />
          <span class="min-w-0 flex-1 truncate">{{ s.short }}</span>
          <span class="relative h-1.5 w-20 overflow-hidden rounded bg-white/10 sm:w-28" :title="`${pct(s.pctOfEquity, 1)} of the ${pct(pf.alloc.maxSleevePct, 0)} cap`"><span class="absolute inset-y-0 left-0" :style="{ width: `${Math.min(1, s.pctOfEquity / pf.alloc.maxSleevePct) * 100}%`, background: sleeveColor(s.id) }" /></span>
          <span class="w-16 text-right tabular-nums">{{ usd(s.cost, 0) }}</span>
        </RouterLink>
      </li>
    </ul>
    <p v-else class="mt-3 text-xs muted">No money in trades yet. Each strategy can use up to {{ pct(pf.alloc.maxSleevePct, 0) }} ({{ usd(pf.equity * pf.alloc.maxSleevePct, 0) }}), one trade up to {{ pct(pf.alloc.maxPositionPct, 0) }} ({{ usd(pf.equity * pf.alloc.maxPositionPct, 0) }}), the 1h / 4h strategies {{ pct(pf.alloc.maxIntradayPct, 0) }} together.</p>
    <p class="mt-2 text-[11px] muted">Risk to stops {{ pct(pf.openRiskPct, 1) }} of {{ pct(pf.alloc.maxOpenRiskPct, 0) }} allowed · {{ pf.alloc.key }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { usd, pct } from '../format'
import { CASH_COLOR, sleeveColor } from '../lib/sleeves'
const props = defineProps<{ pf: any }>()
const used = computed(() => (props.pf.sleeves || []).filter((s: any) => s.cost > 0).sort((a: any, b: any) => b.cost - a.cost))
const investedPct = computed(() => (props.pf.equity ? props.pf.invested / props.pf.equity : 0))
</script>
