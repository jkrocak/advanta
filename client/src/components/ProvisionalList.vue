<template>
  <div class="space-y-4" data-testid="provisional">
    <!-- summary: last checked / next check with a live countdown -->
    <section class="grid grid-cols-2 gap-2" data-testid="prov-summary">
      <div class="card !p-3">
        <div class="lbl">Last checked</div>
        <div class="mt-0.5 text-lg font-semibold tabular-nums" data-testid="last-checked">{{ b?.lastCheckedAt ? ago(b.lastCheckedAt, now) : '—' }}</div>
        <div class="text-xs muted">{{ b?.lastCheckedAt ? timeOf(b.lastCheckedAt) : 'no check yet' }}</div>
      </div>
      <div class="card flex items-center gap-3 !p-3">
        <svg v-if="b?.marketOpen" viewBox="0 0 36 36" class="h-11 w-11 shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="3" class="text-white/10" />
          <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" class="text-lq-text/80" :stroke-dasharray="94.25" :stroke-dashoffset="94.25 * (1 - progress)" />
        </svg>
        <div class="min-w-0">
          <div class="lbl">Next check</div>
          <div v-if="b?.marketOpen" class="text-lg font-semibold tabular-nums" data-testid="next-check">{{ mmss(remaining) }}</div>
          <div v-else class="text-lg font-semibold" data-testid="next-check">{{ b ? dayTimeOf(b.nextCheckAt, now) : '—' }}</div>
          <div class="text-xs muted">{{ b?.marketOpen ? timeOf(b.nextCheckAt) : 'market closed' }}</div>
        </div>
      </div>
    </section>

    <!-- counts -->
    <div class="flex flex-wrap items-center gap-2 text-sm" data-testid="prov-counts">
      <span class="inline-flex items-center gap-1.5 rounded-full bg-white/5 py-1 pl-1.5 pr-3 ring-1 ring-white/10"><StatusIcon kind="likely" />{{ b?.counts?.likely ?? 0 }} likely</span>
      <span class="inline-flex items-center gap-1.5 rounded-full bg-white/5 py-1 pl-1.5 pr-3 ring-1 ring-white/10"><StatusIcon kind="confirmed" />{{ b?.counts?.confirmed ?? 0 }} confirmed</span>
      <span v-if="b?.counts?.notConfirmed" class="inline-flex items-center gap-1.5 rounded-full bg-white/5 py-1 pl-1.5 pr-3 ring-1 ring-white/10"><StatusIcon kind="not_confirmed" />{{ b.counts.notConfirmed }} didn't</span>
      <span class="ml-auto text-xs muted" title="Provisional rows are not signals and never create an order or a trade.">provisional · no orders</span>
    </div>

    <p v-if="!b" class="muted text-sm">Loading…</p>
    <div v-else-if="!b.board.length" class="card text-center text-sm muted">Nothing likely right now.</div>
    <div v-else class="grid gap-2 sm:grid-cols-2" data-testid="prov-board">
      <article v-for="r in b.board" :key="r._id" class="rounded-xl bg-white/[0.03] p-3 ring-1 ring-lq-line" data-testid="prov-row">
        <div class="flex items-center gap-2.5">
          <StatusIcon :kind="r.status" :title="label(r)" />
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline gap-2">
              <RouterLink :to="`/stocks/${r.symbol}`" class="text-base font-semibold hover:underline">{{ r.symbol }}</RouterLink>
              <span class="text-[11px] muted">{{ label(r) }}</span>
            </div>
            <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span class="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-xs ring-1 ring-white/10"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(r.strategyId) }" />{{ shortOf(r.strategyId) }}</span>
              <span class="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wide muted ring-1 ring-white/10">{{ r.tf }}</span>
            </div>
          </div>
          <div class="text-right">
            <div class="font-semibold tabular-nums">{{ usd(r.price) }}</div>
            <div class="text-[11px] muted" :title="r.firstSeen ? 'first seen' : 'not seen intraday'">{{ r.firstSeen ? timeOf(r.firstSeen) : 'not seen' }}</div>
          </div>
        </div>
        <div class="mt-2 flex items-center justify-between gap-3">
          <Sparkline :points="r.spark" />
          <ClosenessBar v-if="r.of" :met="r.met ?? 0" :of="r.of" label />
        </div>
        <div v-if="reason(r)" class="mt-2 truncate rounded-md bg-white/5 px-2 py-1 text-xs muted" :title="reasonFull(r)">{{ reason(r) }}</div>
        <div v-else-if="r.status === 'confirmed'" class="mt-2 truncate rounded-md bg-white/5 px-2 py-1 text-xs text-lq-soft">{{ outcomeShort(r) }}</div>
      </article>
    </div>

    <slot />

    <section v-for="g in reviewGroups" :key="g.title" class="space-y-2" data-testid="prov-review">
      <div class="flex items-baseline justify-between"><h2 class="card-title !mb-0">{{ g.title }}</h2><span class="text-xs muted">{{ g.rows.length }}</span></div>
      <div class="grid gap-1.5 sm:grid-cols-2">
        <div v-for="r in g.rows" :key="r._id" class="flex items-center gap-2.5 rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-lq-line">
          <StatusIcon :kind="resultKind(r)" />
          <span class="font-semibold">{{ r.symbol }}</span>
          <span class="inline-flex items-center gap-1.5 text-xs muted"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(r.strategyId) }" />{{ shortOf(r.strategyId) }}<template v-if="r.tf !== 'daily'"> · {{ r.tf }}</template></span>
          <span class="ml-auto max-w-[45%] truncate text-xs" :class="r.filled ? 'text-lq-soft' : 'muted'" :title="resultFull(r)">{{ resultShort(r) }}</span>
        </div>
      </div>
    </section>
    <div v-if="b?.match?.settled" class="flex items-center gap-2 text-xs muted" title="How often a likely row became a real signal at the close. Recorded only; nothing is tuned on it.">
      <span>Intraday read matched the close</span>
      <ClosenessBar :met="b.match.confirmed" :of="Math.max(1, b.match.settled)" />
      <span class="tabular-nums">{{ b.match.confirmed }}/{{ b.match.settled }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ClosenessBar from './ClosenessBar.vue'
import Sparkline from './Sparkline.vue'
import StatusIcon from './StatusIcon.vue'
import { usd } from '../format'
import { sleeveColor } from '../lib/sleeves'
import { ago, asMs, dayTimeOf, mmss, timeOf } from '../lib/time'

const props = defineProps<{ b: any; shortOf: (id: string) => string }>()
// live clock, corrected by the server's UTC "now" so a wrong device clock doesn't skew the countdown
const skew = ref(0)
const now = ref(Date.now())
watch(() => props.b?.now, (v) => { if (v) skew.value = asMs(v) - Date.now() }, { immediate: true })
let timer: any
onMounted(() => { timer = setInterval(() => (now.value = Date.now() + skew.value), 1000) })
onBeforeUnmount(() => clearInterval(timer))
const remaining = computed(() => Math.max(0, (asMs(props.b?.nextCheckAt) - now.value) / 1000))
const progress = computed(() => Math.min(1, Math.max(0, 1 - remaining.value / ((props.b?.everyMin ?? 15) * 60))))

const label = (r: any) => (r.status === 'likely' ? 'Likely (provisional)' : r.status === 'confirmed' ? 'Confirmed' : "Didn't confirm")
const short = (t?: string) => String(t ?? '').split(/[:(]/)[0].trim().slice(0, 40)
function reason(r: any) {
  if (r.status === 'likely' && r.stillMet === false) return `Slipping: ${short((r.missingNow || [])[0])}`
  if (r.status === 'not_confirmed') return `Missed: ${short((r.missing || [])[0]) || 'close did not hold'}`
  return ''
}
const reasonFull = (r: any) => (r.status === 'likely' ? (r.missingNow || []).join('; ') : (r.missing || []).join('; '))
const outcomeShort = (r: any) => (r.filled ? `Filled ${usd(r.fillPrice)}` : r.orderStatus === 'pending' ? 'Order placed · fills at the next open' : r.skipReason ? `Skipped · ${r.skipReason}` : r.outcome)
const resultKind = (r: any) => (r.status === 'not_confirmed' ? 'missed' : r.filled ? 'filled' : r.orderStatus === 'pending' ? 'confirmed' : r.orderStatus === 'skipped' || r.orderStatus === 'cancelled' || r.orderStatus === 'vetoed' ? 'skipped' : 'confirmed')
const resultShort = (r: any) => (r.status === 'not_confirmed' ? `Missed · ${short((r.missing || [])[0]) || 'close'}` : r.filled ? `Filled ${usd(r.fillPrice)}` : r.orderStatus === 'pending' ? 'Waiting for open' : r.skipReason ? `${r.orderStatus === 'vetoed' ? 'Vetoed' : 'Skipped'} · ${r.skipReason}` : 'Confirmed')
const resultFull = (r: any) => r.outcome || (r.missing || []).join('; ')

const reviewGroups = computed(() => {
  const rows: any[] = props.b?.review || []
  const out: { title: string; rows: any[] }[] = []
  const d = rows.filter((r) => r.tf === 'daily')
  if (d.length) out.push({ title: 'Yesterday', rows: d })
  const i = rows.filter((r) => r.tf !== 'daily')
  if (i.length) out.push({ title: 'Last bar', rows: i })
  return out
})
</script>
