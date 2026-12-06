<template>
  <div class="space-y-3" data-testid="variants">
    <div class="card">
      <div class="card-title">Strategy variants</div>
      <p class="text-sm muted">Nothing here changes a trade. When the skeptic flags a buy, we keep the strategy's own choice (take it now) and track what two other choices would have done: <b>wait for a signal</b>, and <b>skeptic size</b>. Same strategy, a few variants, one shared scoreboard.</p>
      <div class="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
        <span class="muted">Result after</span>
        <button v-for="h in d?.horizons || [1, 3, 5, 10]" :key="h" type="button" class="rounded-lg px-2.5 py-1 text-sm ring-1 ring-lq-line" :class="hz === h ? 'bg-white/10 text-lq-text' : 'text-lq-muted hover:text-lq-text'" :data-testid="`variants-h-${h}`" @click="hz = h">{{ h }} {{ h === 1 ? 'session' : 'sessions' }}</button>
      </div>
      <p v-if="err" class="mt-2 text-xs text-red-300">{{ err }}</p>
      <p v-if="!d && !err" class="mt-2 text-sm muted">Loading…</p>
    </div>

    <div v-if="d" class="card" data-testid="variants-watchlist">
      <div class="card-title">Watchlist: good setups waiting for a signal</div>
      <p v-if="!d.watchlist.length" class="text-sm muted">Nothing is waiting right now. A flagged buy lands here until the price closes above the prior day's high or the skeptic re-run says PASS (max {{ d.rules.maxWait }} sessions).</p>
      <ul class="space-y-2.5">
        <li v-for="w in d.watchlist" :key="w.id" class="border-t border-lq-line pt-2 first:border-0 first:pt-0">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <RouterLink :to="`/stocks/${w.symbol}`" class="font-semibold hover:underline">{{ w.symbol }}</RouterLink>
            <span class="rounded-full px-2 py-0.5 text-xs ring-1" :class="w.verdict === 'VETO' ? 'text-red-300 ring-red-400/40' : 'text-amber-200 ring-amber-300/40'">{{ w.verdict }}</span>
            <span class="text-xs muted">{{ nameOf(w.strategyId) }} · signal {{ w.signalDate }}</span>
          </div>
          <p class="mt-0.5 text-xs text-lq-soft leading-snug">{{ w.reason }}</p>
          <p class="mt-0.5 text-xs muted leading-snug">{{ w.state }}</p>
        </li>
      </ul>
    </div>

    <div v-for="s in groups" :key="s.id" class="card" :data-testid="`variants-strategy-${s.id}`">
      <button type="button" class="flex w-full items-center gap-2 text-left" @click="toggle(s.id)">
        <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: s.id === 'all' ? '#9ca3af' : sleeveColor(s.id) }" />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-semibold">{{ s.id === 'all' ? 'All strategies' : nameOf(s.id) }}</span>
          <span class="block text-xs muted">{{ s.total }} buys · {{ s.flagged }} flagged · {{ s.passed }} passed<template v-if="base(s) != null"> · passed avg {{ sp(base(s)) }}</template></span>
        </span>
        <span class="text-xs text-lq-soft">{{ open[s.id] ? 'hide' : 'show' }}</span>
      </button>

      <div v-if="open[s.id]" class="mt-3 space-y-2">
        <p v-if="!s.flagged" class="text-sm muted">No flagged buys yet, so there is nothing to compare. Every buy still gets a verdict; the first flagged ones show up here.</p>
        <div v-for="r in s.rows" :key="r.arm" class="rounded-lg bg-white/5 p-2.5" :data-testid="`variants-row-${s.id}-${r.arm}`">
          <button type="button" class="flex w-full items-center gap-2 text-left" @click="toggle(s.id + ':' + r.arm)">
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-medium">{{ r.label }}</span>
              <span class="block text-xs muted">n {{ r.perH[hz].n }} of {{ s.flagged }} flagged<template v-if="r.arm === 'wait'"> · bought {{ r.entered }} · gave up {{ r.expired }} · waiting {{ r.waiting }}</template></span>
            </span>
            <span class="text-right">
              <span class="block text-sm font-semibold tabular-nums" :class="tone(r.perH[hz].mean)">{{ sp(r.perH[hz].mean) }}</span>
              <span v-if="r.arm !== 'take'" class="block text-xs tabular-nums" :class="tone(r.perH[hz].diff)">{{ sp(r.perH[hz].diff) }} vs take</span>
            </span>
          </button>
          <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            <span class="rounded-md px-1.5 py-0.5 ring-1" :class="chip(r.perH[hz].status)">{{ r.arm === 'take' ? 'default' : status(r, s) }}</span>
            <span v-if="r.perH[hz].win != null" class="muted">{{ Math.round(r.perH[hz].win * 100) }}% positive</span>
          </div>
          <div v-if="open[s.id + ':' + r.arm]" class="mt-2 border-t border-lq-line pt-2">
            <p class="text-xs text-lq-soft leading-snug">{{ r.rule }}</p>
            <ul class="mt-2 space-y-2">
              <li v-for="t in s.trades" :key="t.id" class="text-xs" :data-testid="`variants-trade-${t.symbol}`">
                <div class="flex flex-wrap items-center gap-2">
                  <RouterLink :to="`/stocks/${t.symbol}`" class="text-sm font-semibold hover:underline">{{ t.symbol }}</RouterLink>
                  <span class="rounded-full px-2 py-0.5 ring-1" :class="t.verdict === 'VETO' ? 'text-red-300 ring-red-400/40' : 'text-amber-200 ring-amber-300/40'">{{ t.verdict === 'REDUCE' ? `REDUCE ×${t.mult}` : t.verdict }}</span>
                  <span class="muted">{{ t.signalDate }} · {{ t.status }}<template v-if="t.source !== 'logged'"> · {{ t.source }}</template></span>
                  <span class="ml-auto font-semibold tabular-nums" :class="tone(armRet(t, r.arm))">{{ armRet(t, r.arm) == null ? 'not yet' : sp(armRet(t, r.arm)) }}</span>
                </div>
                <p class="mt-0.5 text-lq-soft leading-snug">{{ t.reasons[0] }}</p>
                <p v-if="r.arm === 'wait'" class="mt-0.5 muted">{{ waitText(t.arms.wait) }}</p>
                <p v-if="r.arm === 'take' && t.arms.take.status === 'pending'" class="mt-0.5 muted">not bought yet (decided at the open)</p>
                <p v-if="r.arm !== 'take'" class="mt-0.5 muted">take now: {{ armRet(t, 'take') == null ? 'not yet' : sp(armRet(t, 'take')) }}</p>
              </li>
            </ul>
          </div>
        </div>
        <p v-if="s.flagged" class="text-xs muted leading-snug">Results are returns on the money the order was given, all measured to the same end date. An arm not in the market then scores 0. A variant is only called after {{ d.rules.minSample }} flagged buys have a {{ d.rules.primaryHorizon }}-session result and the gap to take-now is clear (t ≥ {{ d.rules.minT }}). Jeremy decides any promotion.</p>
      </div>
    </div>

    <p v-if="d" class="px-1 text-xs muted">Replayed rows use the news stored now, so they can include items we saw late. Paper only, not advice. Updated {{ when(d.asOf) }}.</p>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import { sleeveColor } from '../lib/sleeves'

const store = useLquidStore()
const d = ref<any>(null)
const err = ref('')
const hz = ref(5)
const open = reactive<Record<string, boolean>>({})
const toggle = (k: string) => { open[k] = !open[k] }
const groups = computed(() => (d.value ? [{ id: 'all', ...d.value.all, trades: d.value.strategies.flatMap((s: any) => s.trades).sort((a: any, b: any) => (a.signalDate < b.signalDate ? 1 : -1)) }, ...d.value.strategies] : []))
const nameOf = (id: string) => (store.portfolio as any)?.sleeves?.find((s: any) => s.id === id)?.name ?? id
const base = (s: any) => s.baseline?.[hz.value]?.mean ?? null
const sp = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`)
const tone = (v: number | null | undefined) => (v == null ? 'text-lq-soft' : v > 0.0005 ? 'text-emerald-300' : v < -0.0005 ? 'text-red-300' : 'text-lq-soft')
const chip = (s: string) => (s === 'candidate' ? 'text-emerald-300 ring-emerald-400/40' : s === 'worse' ? 'text-red-300 ring-red-400/40' : 'text-lq-soft ring-lq-line')
const status = (r: any, s: any) => {
  const st = r.perH[hz.value]
  if (hz.value !== d.value.rules.primaryHorizon) return `reads at ${d.value.rules.primaryHorizon} sessions`
  return st.status === 'collecting' ? `collecting ${st.n}/${d.value.rules.minSample}` : st.status === 'candidate' ? 'candidate: ready for Jeremy' : st.status
}
const armRet = (t: any, arm: string) => (arm === 'take' ? t.arms.take.ret[hz.value] : arm === 'wait' ? t.arms.wait.ret[hz.value] : t.arms.skeptic.ret[hz.value])
const waitText = (w: any) => w.status === 'entered' ? `triggered by ${w.trigger} on ${w.triggerDate}, bought ${w.entryDate} at ${w.entryPrice.toFixed(2)}` : w.status === 'buy_next_open' ? `triggered by ${w.trigger} on ${w.triggerDate}, buys at the next open` : w.status === 'expired' ? 'no signal in time: never bought' : w.status === 'pending' ? 'not decided yet' : `still waiting, ${w.sessionsLeft} session(s) left`
const when = (t: string) => new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT'
onMounted(() => {
  store.loadPortfolio().catch(() => {})
  lquidApi.variants().then((r) => {
    d.value = r.data
    open.all = true
    // start on the longest horizon that already has results; the evidence rule still reads only the 5-session one
    const have = (r.data.horizons as number[]).filter((h) => (r.data.all.rows[0].perH[h]?.n ?? 0) > 0)
    hz.value = have.length ? Math.max(...have) : r.data.rules.primaryHorizon
  }).catch(() => (err.value = 'Could not load the variants.'))
})
</script>
