<template>
  <div class="space-y-3" data-testid="skeptic-log">
    <div class="card">
      <div class="card-title">Skeptic (pre-trade check)</div>
      <p class="text-sm muted">Before a buy is queued and again at the open, the skeptic reads the last 72 h of headlines, earnings dates, the recent move against the stock's own norm, and liquidity. It can only <b>shrink</b> or <b>block</b> an order, never enlarge it. Paper only.</p>
      <div v-if="d" class="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span class="muted">Switch:</span>
        <button v-for="m in modes" :key="m.id" type="button" class="rounded-lg px-3 py-1.5 text-sm ring-1 ring-lq-line" :class="d.mode === m.id ? 'bg-white/10 text-lq-text' : 'text-lq-muted hover:text-lq-text'" :disabled="busy" :data-testid="`skeptic-mode-${m.id}`" @click="setMode(m.id)">{{ m.label }}</button>
        <span v-if="d.env" class="text-xs text-amber-200">env fallback is {{ d.env }}</span>
      </div>
      <p v-if="d" class="mt-2 text-xs muted">{{ d.mode === 'enforce' ? 'On: vetoes block the buy, reductions shrink it.' : d.mode === 'shadow' ? 'Shadow: verdicts are logged and shown, nothing is changed.' : 'Off: the skeptic does nothing.' }} Review: after 20 verdicts or 2 weeks, compare vetoed and reduced orders with what they would have done.</p>
      <p v-if="err" class="mt-2 text-xs text-red-300">{{ err }}</p>
      <div v-if="d" class="mt-3 grid grid-cols-4 gap-2 text-center text-sm">
        <div class="rounded-lg bg-white/5 p-2"><div class="text-lg font-semibold tabular-nums">{{ d.counts.total }}</div><div class="text-xs muted">verdicts</div></div>
        <div class="rounded-lg bg-white/5 p-2"><div class="text-lg font-semibold tabular-nums text-lq-soft">{{ d.counts.PASS }}</div><div class="text-xs muted">pass</div></div>
        <div class="rounded-lg bg-white/5 p-2"><div class="text-lg font-semibold tabular-nums text-amber-200">{{ d.counts.REDUCE }}</div><div class="text-xs muted">reduce</div></div>
        <div class="rounded-lg bg-white/5 p-2"><div class="text-lg font-semibold tabular-nums text-red-300">{{ d.counts.VETO }}</div><div class="text-xs muted">veto</div></div>
      </div>
    </div>
    <div class="card">
      <div class="card-title">Recent verdicts</div>
      <p v-if="d && !d.recent.length" class="text-sm muted">No verdicts yet. The first ones come with the next queued orders and the next open.</p>
      <ul class="space-y-3">
        <li v-for="r in d?.recent || []" :key="r.key" class="border-t border-lq-line pt-2 first:border-0 first:pt-0">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <RouterLink :to="`/stocks/${r.symbol}`" class="font-semibold hover:underline">{{ r.symbol }}</RouterLink>
            <SkepticBadge :sk="{ verdict: r.verdict, mult: r.mult, stage: r.stage, enforced: r.enforced, reasons: [] }" class="[&_ul]:hidden" />
            <span class="ml-auto text-xs muted">{{ when(r.createdAt) }}</span>
          </div>
          <p v-for="(x, i) in (r.reasons || []).slice(0, 2)" :key="i" class="mt-1 text-xs text-lq-soft leading-snug">{{ x }}</p>
        </li>
      </ul>
    </div>
  </div>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { lquidApi } from '../api'
import SkepticBadge from './SkepticBadge.vue'

const d = ref<any>(null)
const busy = ref(false)
const err = ref('')
const modes = [
  { id: 'enforce', label: 'On' },
  { id: 'shadow', label: 'Shadow' },
  { id: 'off', label: 'Off' },
]
const load = () => lquidApi.skeptic().then((r) => (d.value = r.data)).catch(() => (err.value = 'Could not load the skeptic log.'))
const setMode = async (m: string) => {
  busy.value = true
  err.value = ''
  try {
    await lquidApi.skepticMode(m)
    await load()
  } catch (e: any) {
    err.value = e?.response?.data?.message || 'Could not change the switch.'
  } finally {
    busy.value = false
  }
}
const when = (t: string) => new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT'
onMounted(load)
</script>
