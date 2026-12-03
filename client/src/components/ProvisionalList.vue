<template>
  <div class="space-y-4" data-testid="provisional">
    <section class="card" data-testid="prov-board">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="card-title">Watching today</h2>
        <span class="text-xs muted">{{ runText }}</span>
      </div>
      <p class="mt-1 text-xs muted">Every {{ b?.everyMin ?? 15 }} min in market hours the price now is used as a provisional close and the same entry rules are checked. <b class="text-lq-text">Likely</b> = every condition is met right now. It is <b class="text-lq-text">not a signal</b> and never buys anything; only the nightly run (daily) or the bar close (1h / 4h) creates the real order.</p>
      <p v-if="!b" class="mt-3 text-sm muted">Loading…</p>
      <p v-else-if="!b.board.length" class="mt-3 text-sm muted">Nothing likely right now.</p>
      <ul v-else class="mt-3 divide-y divide-lq-line/60">
        <li v-for="r in b.board" :key="r._id" class="py-2.5 text-sm" data-testid="prov-row">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="pill whitespace-nowrap" :class="CHIP[r.status]">{{ label(r) }}</span>
            <RouterLink :to="`/stocks/${r.symbol}`" class="font-semibold hover:underline">{{ r.symbol }}</RouterLink>
            <span class="inline-flex items-center gap-1.5 text-xs"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(r.strategyId) }" />{{ shortOf(r.strategyId) }}</span>
            <span class="rounded bg-white/5 px-1.5 text-[10px] uppercase muted">{{ r.tf }}</span>
            <span class="ml-auto tabular-nums">{{ usd(r.price) }}</span>
          </div>
          <div class="mt-0.5 text-xs muted">
            <span v-if="r.firstSeen">first seen {{ ct(r.firstSeen) }}</span><span v-else>not seen intraday</span>
            <span v-if="r.tf !== 'daily'"> · {{ r.tf }} bar {{ r.barKey.slice(11) }} ET</span>
            <span v-if="r.trigger"> · {{ r.trigger }}</span>
          </div>
          <div v-if="r.status === 'likely' && r.stillMet === false" class="mt-0.5 text-xs text-amber-200">Not met at the latest check: {{ (r.missingNow || [])[0] }}</div>
          <div v-if="r.status === 'not_confirmed'" class="mt-0.5 text-xs text-amber-200">Didn't hold at the close: {{ (r.missing || [])[0] }}</div>
          <div v-if="r.status === 'confirmed'" class="mt-0.5 text-xs text-lq-soft">{{ r.outcome }}</div>
        </li>
      </ul>
    </section>

    <slot />

    <section v-for="g in reviewGroups" :key="g.title" class="card" data-testid="prov-review">
      <h2 class="card-title">{{ g.title }}</h2>
      <p class="mt-1 text-xs muted">{{ g.note }}</p>
      <ul class="mt-2 divide-y divide-lq-line/60">
        <li v-for="r in g.rows" :key="r._id" class="py-2 text-sm">
          <div class="flex flex-wrap items-center gap-x-2">
            <span class="pill whitespace-nowrap" :class="CHIP[r.status]">{{ label(r) }}</span>
            <span class="font-semibold">{{ r.symbol }}</span>
            <span class="text-xs muted">{{ shortOf(r.strategyId) }}<span v-if="r.tf !== 'daily'"> · {{ r.barKey.slice(5) }}</span></span>
          </div>
          <div class="mt-0.5 text-xs" :class="r.filled ? 'text-lq-soft' : 'muted'">{{ result(r) }}</div>
        </li>
      </ul>
    </section>
    <p v-if="b?.match?.settled" class="text-xs muted">Intraday read vs the close so far: {{ b.match.confirmed }} of {{ b.match.settled }} likely rows confirmed; {{ b.match.missedIntraday }} real signals were not seen intraday. Recorded only; nothing is tuned on it.</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { usd } from '../format'
import { sleeveColor } from '../lib/sleeves'

const props = defineProps<{ b: any; shortOf: (id: string) => string }>()
const CHIP: Record<string, string> = {
  likely: 'text-sky-100 bg-sky-400/15 ring-sky-300/40',
  confirmed: 'text-lq-soft bg-lq-green/15 ring-lq-green/40',
  not_confirmed: 'text-amber-200 bg-amber-500/10 ring-amber-400/30',
}
const label = (r: any) => (r.status === 'likely' ? 'Likely (provisional)' : r.status === 'confirmed' ? 'Confirmed' : "Didn't confirm")
const ct = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' }) + ' CT'
const runText = computed(() => {
  const r = props.b?.lastRun
  if (!r) return 'No watch step yet'
  return `last check ${r.key.slice(11)} ET · ${r.status}${r.summary?.note ? ` (${r.summary.note})` : ''}`
})
function result(r: any) {
  if (r.status === 'not_confirmed') return `Didn't confirm: ${(r.missing || [])[0] ?? 'the close did not hold'}`
  if (r.status === 'likely') return 'Not settled (the run for that bar did not finish)'
  return r.outcome || 'confirmed'
}
const reviewGroups = computed(() => {
  const rows: any[] = props.b?.review || []
  const out: { title: string; note: string; rows: any[] }[] = []
  const d = rows.filter((r) => r.tf === 'daily')
  if (d.length) out.push({ title: `Yesterday (${d[0].barKey})`, note: 'Daily rows move here on the next morning\'s run. What happened: filled at the next open, skipped by a portfolio limit, or didn\'t confirm.', rows: d })
  const i = rows.filter((r) => r.tf !== 'daily')
  if (i.length) out.push({ title: 'Last bar (1h / 4h)', note: 'Intraday rows move here once the next bar of their timeframe is processed.', rows: i })
  return out
})
</script>
