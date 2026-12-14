<template>
  <Teleport to="body">
    <div v-if="row" class="td-back" @click.self="emit('close')">
      <aside ref="panel" class="td" role="dialog" aria-modal="true" :aria-label="`${row.symbol} trade details`" data-testid="trade-drawer" tabindex="-1" @keydown.esc="emit('close')">
        <header class="td-h">
          <RouterLink :to="'/stocks/' + row.symbol" class="td-sym">{{ row.symbol }}</RouterLink>
          <span class="dx-pill" :class="pillTone">{{ story.headline }}</span>
          <button ref="closer" type="button" class="td-x" aria-label="Close" @click="emit('close')">✕</button>
        </header>
        <div class="td-strat">
          <span class="dx-code" :style="{ borderColor: sleeveColor(row.strategyId) }">{{ strategyCode(row.strategyId) }}</span>
          <span class="min-w-0 truncate text-sm">{{ name }}</span>
          <RouterLink :to="`/strategy#${strategyAnchor(row.strategyId)}`" class="dx-link ml-auto text-xs" data-testid="td-strategy-link">How it works →</RouterLink>
        </div>

        <ExampleCard :ex="ex" />

        <section v-if="story.plan" class="td-sec" data-testid="td-plan">
          <div class="dx-sub">Risk and reward, in R</div>
          <svg viewBox="0 0 400 74" class="td-rbar" role="img" :aria-label="planLabel">
            <rect x="20" y="26" width="360" height="10" rx="5" fill="#1C3324" />
            <rect :x="rx(-1)" y="26" :width="rx(0) - rx(-1)" height="10" rx="5" fill="rgba(251,113,133,.45)" />
            <rect :x="rx(0)" y="26" :width="rx(story.plan.targetR ?? rMax - 0.2) - rx(0)" height="10" rx="5" fill="rgba(62,214,122,.35)" />
            <line :x1="rx(0)" :x2="rx(0)" y1="20" y2="42" stroke="#EDF5EF" stroke-width="2" />
            <text :x="rx(-1)" y="16" class="td-t" text-anchor="start">stop −1R</text>
            <text :x="rx(0)" y="54" class="td-t" text-anchor="middle">buy</text>
            <text v-if="story.plan.targetR != null" :x="rx(story.plan.targetR)" y="16" class="td-t up" text-anchor="end">target +{{ story.plan.targetR.toFixed(1) }}R</text>
            <g v-if="story.plan.nowR != null">
              <circle :cx="rx(clampR(story.plan.nowR))" cy="31" r="7" :fill="story.plan.nowR >= 0 ? '#3ED67A' : '#FB7185'" stroke="#07110A" stroke-width="2" />
              <text :x="rx(clampR(story.plan.nowR))" :y="Math.abs(rx(clampR(story.plan.nowR)) - rx(0)) < 60 ? 70 : 54" class="td-t b" :text-anchor="nowAnchor">{{ row.kind === 'closed' ? 'result' : 'now' }} {{ (story.plan.nowR >= 0 ? '+' : '') + story.plan.nowR.toFixed(2) }}R</text>
            </g>
          </svg>
          <p class="text-xs muted">1R = {{ story.plan.riskTotal != null ? usd(story.plan.riskTotal, 0) : usd(story.plan.riskPerShare) + ' a share' }}, the loss if the stop is hit.</p>
        </section>

        <section class="td-sec" data-testid="td-story">
          <div class="dx-sub">The trade in plain words</div>
          <ul class="td-lines"><li v-for="(l, k) in story.lines" :key="k">{{ l }}</li></ul>
        </section>

        <section v-if="guide" class="td-sec" data-testid="td-why">
          <div class="dx-sub">Why {{ name }} {{ row.kind === 'skip' || row.kind === 'veto' || row.kind === 'cancel' || row.kind === 'pending' ? 'signalled it' : 'bought it' }}</div>
          <p class="text-sm">{{ guide.plain }}</p>
          <ol class="dx-ol mt-2 !text-[13px]"><li v-for="(x, k) in guide.looksFor" :key="k">{{ x }}</li></ol>
          <details class="mt-3" :open="artOpen" @toggle="artOpen = ($event.target as HTMLDetailsElement).open">
            <summary class="cursor-pointer select-none text-xs text-lq-soft">The setup, drawn</summary>
            <div class="mt-2"><StrategyArt v-if="art && artOpen" :spec="art" /></div>
          </details>
        </section>

        <footer class="td-f">
          <RouterLink :to="'/stocks/' + row.symbol" class="dx-link text-sm">Open {{ row.symbol }} →</RouterLink>
          <RouterLink :to="`/trades?sleeve=${row.strategyId}`" class="dx-link text-sm">All {{ name }} trades →</RouterLink>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
/** Trade detail panel (display only): one paper trade on its chart, in plain words, with its strategy's setup drawn. */
import { computed, nextTick, ref, watch } from 'vue'
import ExampleCard from '../strategy/ExampleCard.vue'
import StrategyArt from '../strategy/StrategyArt.vue'
import { tradeStory, toExample, type TradeRow } from '../../lib/tradeStory'
import { guideFor } from '../../lib/strategyGuide'
import { artFor } from '../../lib/strategyArt'
import { sleeveColor } from '../../lib/sleeves'
import { strategyCode } from '../../lib/floor/strategyCode'
import { strategyAnchor } from '../../lib/stocknav'
import { usd } from '../../format'

const props = defineProps<{ row: TradeRow | null; name: string }>()
const emit = defineEmits<{ (e: 'close'): void }>()
const panel = ref<HTMLElement | null>(null)
const closer = ref<HTMLButtonElement | null>(null)
const artOpen = ref(false)

const guide = computed(() => (props.row ? guideFor(props.row.strategyId) : null))
const art = computed(() => (guide.value ? artFor(guide.value.art) : null))
const story = computed(() => tradeStory(props.row!, props.name, guide.value?.exits))
const ex = computed(() => toExample(props.row!))
const pillTone = computed(() => ({ up: 'good', down: 'bad', wait: 'warn', flat: '', muted: '' })[story.value.tone])
const rMax = computed(() => Math.max(2, story.value.plan?.targetR ?? 0, story.value.plan?.nowR ?? 0) + 0.2)
const rMin = -1.3
const clampR = (v: number) => Math.max(rMin + 0.1, Math.min(rMax.value - 0.05, v))
const rx = (v: number) => 20 + ((v - rMin) / (rMax.value - rMin)) * 360
// keep the now/result label inside the bar's ends
const nowAnchor = computed(() => { const x = rx(clampR(story.value.plan?.nowR ?? 0)); return x < 60 ? 'start' : x > 340 ? 'end' : 'middle' })
const planLabel = computed(() => {
  const p = story.value.plan
  return p ? `Stop at minus 1R, buy at 0${p.targetR != null ? `, target at plus ${p.targetR.toFixed(1)}R` : ''}${p.nowR != null ? `, now ${p.nowR.toFixed(2)}R` : ''}` : ''
})

watch(() => props.row, async (r) => {
  artOpen.value = false
  if (r) { await nextTick(); closer.value?.focus() }
})
</script>

<style scoped>
.td-back { position: fixed; inset: 0; z-index: 60; background: rgba(3, 8, 5, .55); display: flex; justify-content: flex-end; }
.td { width: min(560px, 100vw); height: 100%; overflow-y: auto; background: #0B1810; border-left: 1px solid #1C3324; box-shadow: -18px 0 40px rgba(0, 0, 0, .4); padding: 14px 16px 22px; display: flex; flex-direction: column; gap: 12px; outline: none; }
.td-h { display: flex; align-items: center; gap: 10px; }
.td-sym { font-size: 24px; font-weight: 800; color: #EDF5EF; }
.td-sym:hover { text-decoration: underline; }
.td-x { margin-left: auto; width: 32px; height: 32px; border-radius: 10px; border: 1px solid #1C3324; color: #C9D6CD; }
.td-x:hover, .td-x:focus-visible { border-color: #1FA64E; outline: none; }
.td-strat { display: flex; align-items: center; gap: 8px; min-width: 0; }
.td-sec { background: rgba(16, 31, 21, .7); border: 1px solid #1C3324; border-radius: 12px; padding: 10px 12px; }
.td-lines { list-style: disc; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
.td-rbar { width: 100%; height: auto; display: block; }
.td-t { font: 600 11px Inter, ui-sans-serif, system-ui, sans-serif; fill: #8FA396; }
.td-t.up { fill: #3ED67A; }
.td-t.b { fill: #EDF5EF; }
.td-f { display: flex; flex-wrap: wrap; gap: 8px 18px; padding-top: 2px; }
@media (max-width: 640px) { .td { width: 100vw; border-left: 0; padding: 12px 12px 20px; } }
</style>
