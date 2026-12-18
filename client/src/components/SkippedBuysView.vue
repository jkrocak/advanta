<template>
  <div class="space-y-3" data-testid="skipped-buys">
    <div class="card">
      <div class="card-title">Skipped buys: what they would have done</div>
      <p class="text-sm muted">When a strategy signals a buy and the portfolio has no room, the buy is skipped. This page follows every skipped buy since {{ since }} as if it had been bought, and sets it beside the buys that did fill on the same days. Measurement only: nothing here changes a limit, an order or a position.</p>
      <div class="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
        <span class="muted">Price after</span>
        <button v-for="h in d?.rules.horizons || [1, 5, 10]" :key="h" type="button" class="dx-chip" :class="{ on: hz === h }" :aria-pressed="hz === h" :data-testid="`sb-h-${h}`" @click="hz = h">{{ h }} {{ h === 1 ? 'session' : 'sessions' }}</button>
        <span class="mx-1 muted">·</span>
        <button v-for="g in GROUPINGS" :key="g.k" type="button" class="dx-chip" :class="{ on: by === g.k }" :aria-pressed="by === g.k" :data-testid="`sb-by-${g.k}`" @click="by = g.k">{{ g.label }}</button>
      </div>
      <p v-if="err" class="mt-2 text-xs text-rose-300">{{ err }}</p>
      <p v-if="!d && !err" class="mt-2 text-sm muted">Loading…</p>
    </div>

    <template v-if="d">
      <div class="card" data-testid="sb-all">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span class="text-sm font-semibold">All skipped buys</span>
          <span class="text-xs muted">{{ d.all.skipped.n }} skipped · {{ d.filledTotal }} filled since {{ since }}</span>
        </div>
        <SbCompare :c="d.all" :hz="hz" class="mt-2" />
        <p class="mt-2 text-sm" :class="d.all.judgement.enough ? 'text-lq-text' : 'text-amber-200'" data-testid="sb-judgement-all">{{ d.all.judgement.text }}</p>
      </div>

      <p v-if="!shown.length" class="card text-sm muted">No buys have been skipped since {{ since }}.</p>
      <div v-if="by === 'reason' && quiet.length" class="card text-sm" data-testid="sb-none">
        <span class="font-semibold">No buys skipped</span> <span class="muted">since {{ since }} by:&nbsp;</span>
        <span v-for="(g, i) in quiet" :key="g.key" class="muted" :title="g.rule">{{ g.label }}{{ i < quiet.length - 1 ? ' · ' : '' }}</span>
      </div>
      <div v-for="g in shown" :key="g.key" class="card" :data-testid="`sb-group-${g.key}`">
        <button type="button" class="flex w-full items-start gap-2 text-left" :aria-expanded="!!open[g.key]" @click="toggle(g.key)">
          <span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: by === 'strategy' ? sleeveColor(g.key) : '#94A3B8' }" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">{{ by === 'strategy' ? nameOf(g.key) : g.label }} <span class="font-normal muted">· {{ g.skipped.n }} skipped</span></span>
            <span v-if="g.rule" class="block text-xs muted leading-snug">{{ g.rule }}</span>
          </span>
          <span class="text-xs text-lq-soft">{{ open[g.key] ? 'hide buys' : 'show buys' }}</span>
        </button>
        <SbCompare :c="g" :hz="hz" class="mt-2" />
        <p class="mt-2 text-xs" :class="g.judgement.enough ? 'text-lq-soft' : 'text-amber-200'">{{ g.judgement.text }}</p>

        <div v-if="open[g.key]" class="mt-3 overflow-x-auto border-t border-lq-line pt-2">
          <table class="tbl text-xs sm:text-sm" :data-testid="`sb-buys-${g.key}`">
            <thead><tr><th>Stock</th><th class="hidden sm:table-cell">{{ by === 'strategy' ? 'Why skipped' : 'Strategy' }}</th><th class="hidden sm:table-cell">Skipped</th><th class="!text-right">Would buy</th><th v-for="x in [1, 5, 10]" :key="x" class="!text-right" :class="{ 'hidden sm:table-cell': x !== hz }">After {{ x }}</th><th>Stop</th></tr></thead>
            <tbody>
              <tr v-for="b in g.buys" :key="b.id">
                <td><RouterLink :to="`/stocks/${b.symbol}`" class="font-semibold hover:underline">{{ b.symbol }}</RouterLink><span class="block text-xs muted sm:hidden">{{ day(b.day) }}</span></td>
                <td class="hidden max-w-[16rem] truncate text-xs text-lq-soft sm:table-cell" :title="by === 'strategy' ? b.reason : nameOf(b.strategyId)">{{ by === 'strategy' ? b.reason : nameOf(b.strategyId) }}</td>
                <td class="hidden whitespace-nowrap text-xs muted sm:table-cell">{{ day(b.day) }}</td>
                <td class="text-right">{{ b.entry == null ? '—' : usd(b.entry) }}</td>
                <td v-for="h in [1, 5, 10]" :key="h" class="text-right" :class="[tone(b.ret[h]), { 'hidden sm:table-cell': h !== hz }]">{{ b.ret[h] == null ? 'not yet' : pct(b.ret[h], 1, true) }}</td>
                <td class="whitespace-nowrap text-xs" :class="b.stopState === 'hit' ? 'text-rose-300' : 'muted'">{{ stopText(b) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <p class="px-1 text-xs muted leading-snug">How it is measured: each buy enters at the open of the session it was skipped (or filled) on, plus trading cost; filled buys use their real price. "After 5 sessions" is the close five sessions later. The stop counts as hit when a day's low reaches it within 10 sessions; "stop hit so far" counts every buy measured with a stop, including ones still inside those 10 sessions. A buy skipped today is measured from tomorrow. Filled buys are measured the same way, ignoring how they were really sold. A group is read only once {{ d.rules.minSample }} skipped and {{ d.rules.minSample }} filled buys have a {{ d.rules.primaryHorizon }}-session result. Paper only, not advice. Updated {{ when(d.asOf) }}.</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onMounted, reactive, ref, type PropType } from 'vue'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import { sleeveColor, day } from '../lib/sleeves'
import { pct, usd } from '../format'

/** Strategies → Whole portfolio → Skipped buys (LQ-6, docs/SKIPPED-BUYS.md). Read-only: GET /lquid/skipped-buys. */
const store = useLquidStore()
const d = ref<any>(null)
const err = ref('')
const hz = ref(5)
const by = ref<'reason' | 'strategy'>('reason')
const GROUPINGS = [{ k: 'reason', label: 'By reason' }, { k: 'strategy', label: 'By strategy' }] as const
const open = reactive<Record<string, boolean>>({})
const toggle = (k: string) => { open[k] = !open[k] }
const since = computed(() => (d.value ? day(d.value.rules.from) : 'Dec 2'))
const groups = computed<any[]>(() => (d.value ? (by.value === 'reason' ? d.value.byReason : d.value.byStrategy) : []))
/** reasons that skipped nothing get one quiet line, not an empty table */
const shown = computed(() => groups.value.filter((g) => g.skipped.n > 0))
const quiet = computed(() => groups.value.filter((g) => g.skipped.n === 0))
const nameOf = (id: string) => (store.portfolio as any)?.sleeves?.find((s: any) => s.id === id)?.name ?? id
const tone = (v: number | null | undefined) => (v == null ? 'muted' : v > 0.0005 ? 'text-emerald-300' : v < -0.0005 ? 'text-rose-300' : 'text-lq-soft')
const stopText = (b: any) => (b.stopState === 'hit' ? `hit ${day(b.stopDay)}` : b.stopState === 'clear' ? 'not hit' : b.stopState === 'open' ? 'not hit yet' : b.stopState === 'pending' ? 'not yet' : 'no stop')
const when = (t: string) => new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT'

/** skipped against filled on the same days, at the chosen horizon */
const SbCompare = defineComponent({
  props: { c: { type: Object as PropType<any>, required: true }, hz: { type: Number, required: true } },
  setup(p) {
    const cell = (v: any, cls = '') => h('td', { class: `text-right ${cls}` }, v)
    const wide = 'hidden sm:table-cell' // the measured count: in the judgement line on a phone
    const avg = (s: any) => s.perH[p.hz]
    const ret = (s: any) => cell(avg(s).mean == null ? '—' : pct(avg(s).mean, 2, true), tone(avg(s).mean))
    const up = (s: any) => cell(avg(s).up == null ? '—' : `${Math.round(avg(s).up * 100)}%`)
    const stop = (s: any) => cell(s.stops.rate == null ? '—' : `${s.stops.hit} of ${s.stops.measured}`, 'whitespace-nowrap')
    const th = (t: string, cls = '') => h('th', { class: `!text-right ${cls}` }, t) // ! beats the .tbl th left align
    return () => h('div', { class: 'overflow-x-auto' }, [h('table', { class: 'tbl text-xs sm:text-sm' }, [
      h('thead', [h('tr', [h('th', ''), th('Buys'), th(`Measured at ${p.hz}`, wide), th(`Avg after ${p.hz}`), th('Went up'), th('Stop hit so far')])]),
      h('tbody', [
        h('tr', [h('td', 'Skipped'), cell(p.c.skipped.n), cell(avg(p.c.skipped).n, wide), ret(p.c.skipped), up(p.c.skipped), stop(p.c.skipped)]),
        h('tr', [h('td', ['Filled', h('span', { class: 'block text-xs muted sm:inline' }, ` same ${p.c.days === 1 ? 'day' : `${p.c.days} days`}`)]), cell(p.c.filled.n), cell(avg(p.c.filled).n, wide), ret(p.c.filled), up(p.c.filled), stop(p.c.filled)]),
        h('tr', [h('td', { class: 'muted' }, 'Difference'), cell(''), cell('', wide), cell(p.c.diff[p.hz] == null ? '—' : pct(p.c.diff[p.hz], 2, true), tone(p.c.diff[p.hz])), cell(''), cell('')]),
      ]),
    ])])
  },
})

onMounted(() => {
  store.loadPortfolio().catch(() => {})
  lquidApi.skippedBuys().then((r) => { d.value = r.data }).catch(() => (err.value = 'Could not load the skipped buys.'))
})
</script>
