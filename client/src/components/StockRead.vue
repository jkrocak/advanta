<template>
  <div class="grid gap-5 lg:grid-cols-5">
    <div class="space-y-5 lg:col-span-3">
      <div class="card">
        <div class="mb-3 flex flex-wrap items-baseline gap-3">
          <h2 class="text-2xl font-semibold">{{ a.symbol }}</h2>
          <span class="text-xl tabular-nums">{{ usd(a.last.c) }}</span>
          <span :class="a.change1d >= 0 ? 'up' : 'down'" class="tabular-nums">{{ pct(a.change1d, 2, true) }}</span>
          <PhasePill :phase="a.phase.phase" />
          <span v-if="a.stage" class="pill" :class="STAGE_CLASS[a.stage.phase]" :title="T.stage" data-testid="stage-badge">Stage: {{ STAGE_LABEL[a.stage.phase] }} <span class="opacity-60">(draft)</span></span>
          <span class="muted ml-auto text-xs">daily bars through {{ a.asOf }} · {{ a.source }}</span>
        </div>
        <PriceChart v-if="charts" :bars="a.chart" :lines="lines" :segments="segments" />
        <p v-else class="muted text-sm">Charts load on the <RouterLink :to="`/stocks/${a.symbol}`" class="text-lq-soft hover:underline">stock page</RouterLink>.</p>
        <p v-if="charts" class="muted mt-2 text-xs">Dotted lines: short-term swing channel (last two confirmed swing highs / lows, 3 bars each side), display only. Green line: 50-day average. Gold line: 200-day average. Dashed: current 25-day base (pivot / low).</p>
      </div>
      <div v-if="a.stage" class="card" data-testid="stage-card">
        <div class="card-title flex items-center gap-2"><span>Phase model (draft, context only)</span><span class="pill normal-case tracking-normal" :class="STAGE_CLASS[a.stage.phase]">{{ STAGE_LABEL[a.stage.phase] }}</span></div>
        <p class="mb-2 text-sm muted">{{ a.stage.why.join('; ') }}. Sequence: uptrend → topping → downtrend → basing on a volume shelf → early recovery (confirmation). No strategy uses this yet.</p>
        <Checklist :items="a.stage.checks.map((c: any) => ({ rule: c.label, pass: c.pass, value: c.value }))" />
        <p v-if="a.stage.channel" class="mt-2 text-xs muted">Channel ({{ a.stage.channel.slope }}): upper {{ usd(a.stage.channel.upper.atI) }}, lower {{ usd(a.stage.channel.lower.atI) }} at {{ a.stage.channel.date }}.</p>
      </div>
      <div v-if="a.shelf && charts" class="card" data-testid="shelf-card">
        <div class="card-title">Volume shelf (estimated from daily bars)</div>
        <div class="grid gap-3 text-sm md:grid-cols-2">
          <div v-for="p in shelves" :key="p.label" class="rounded-lg border border-lq-line p-3">
            <div class="mb-1 flex items-center gap-2 font-semibold">{{ p.label }}
              <span class="pill normal-case tracking-normal" :class="p.onShelf ? 'text-lq-soft bg-lq-green/15 ring-lq-green/40' : 'text-lq-muted bg-white/5 ring-white/10'">{{ p.onShelf ? 'price is on a shelf' : 'not on a shelf' }}</span></div>
            <div class="muted text-xs">from {{ p.anchorDate }} · {{ p.bars }} sessions · {{ usd(p.lo, 0) }}–{{ usd(p.hi, 0) }}</div>
            <dl class="mt-2 grid grid-cols-2 gap-y-0.5">
              <dt class="muted">POC (busiest price)</dt><dd class="tabular-nums">{{ usd(p.poc) }}</dd>
              <dt class="muted">Value area (70%)</dt><dd class="tabular-nums">{{ usd(p.val, 0) }}–{{ usd(p.vah, 0) }} <span class="muted text-xs">{{ p.inValueArea ? 'close inside' : 'close outside' }}</span></dd>
              <dt class="muted">Volume at the close</dt><dd class="tabular-nums">{{ num(p.closeRelVolume, 2) }}× average · {{ pct(p.closePctOfPoc, 0) }} of POC · rank {{ p.closeRank }}/{{ a.shelf.params.bins }}</dd>
              <dt class="muted">Busiest nodes</dt><dd class="tabular-nums text-xs">{{ p.nodes.map((n: any) => `${usd(n.price, 0)} (${pct(n.pctOfPoc, 0)}, ${pct(n.fromClosePct, 0, true)})`).join(' · ') }}</dd>
            </dl>
          </div>
        </div>
        <p class="muted mt-2 text-xs">Each day's volume is spread evenly over that day's high–low range, so this is an approximation of a true anchored volume profile (which uses intraday trades). "On a shelf" means the close's price bin holds at least {{ a.shelf.params.shelfRelVolume }}× the average bin volume. Chart lines: dashed gold = POC of the last {{ a.shelf.params.recentBars }} sessions with its value-area edges; dashed grey = POC since the peak. Context only; no strategy uses it yet.</p>
      </div>
      <div v-if="a.cipher && charts" class="card">
        <div class="card-title">Cipher pieces — daily</div>
        <OscChart :data="a.cipher.daily" />
        <div class="card-title mt-4">Cipher pieces — weekly</div>
        <OscChart :data="a.cipher.weekly" />
        <p class="muted mt-2 text-xs">Green line wt1, dotted wt2 (WaveTrend 10/21/4); bars = money-flow wave (green above 0, red below); dots = wt1/wt2 crosses; dashed ±53 overbought/oversold.</p>
      </div>
      <NewsCard v-if="a.news" :n="a.news" />
      <div class="card">
        <div class="card-title">Phase read</div>
        <p class="mb-2"><PhasePill :phase="a.phase.phase" /> <span class="muted text-sm">confidence {{ a.phase.confidence }} · since {{ a.phase.since }}</span></p>
        <ul class="list-disc space-y-1 pl-5 text-sm muted">
          <li v-for="e in a.phase.evidence" :key="e">{{ e }}</li>
          <li>{{ pct(a.allTimeHigh.drawdown, 0) }} from the high of {{ usd(a.allTimeHigh.price) }} ({{ a.allTimeHigh.date }})</li>
          <li>Average daily range (ATR) {{ pct(a.indicators.atrPct, 1) }} of price · RSI(14) {{ num(a.indicators.rsi14, 0) }} · RSI(2) {{ num(a.indicators.rsi2, 1) }}</li>
          <li v-if="a.lastEarnings">Last earnings {{ a.lastEarnings.date }}: EPS {{ a.lastEarnings.epsActual ?? 'n/a' }} vs est. {{ a.lastEarnings.epsEstimate ?? 'n/a' }}<span v-if="a.lastEarnings.surprisePct != null"> ({{ num(a.lastEarnings.surprisePct, 1) }}%)</span></li>
        </ul>
      </div>
    </div>
    <div class="space-y-5 lg:col-span-2">
      <div v-for="s in a.strategies" :key="s.key" class="card">
        <div class="card-title flex items-center gap-2">
          <span>{{ s.name }}</span>
          <span v-if="s.id === headline" class="pill text-lq-soft bg-lq-green/15 ring-lq-green/40 normal-case tracking-normal">headline</span>
          <span class="ml-auto normal-case tracking-normal font-normal">{{ s.key }}</span>
        </div>
        <p v-if="s.signal" class="mb-3 rounded-lg bg-lq-green/15 p-2 text-sm text-lq-soft">
          Paper signal today → simulated buy at next open<span v-if="s.signal.maxEntry != null"> if the open is ≤ {{ usd(s.signal.maxEntry) }}</span>.
        </p>
        <p v-else class="mb-3 text-sm muted">No signal. {{ s.checklist.filter((c: any) => !c.pass).length }} of {{ s.checklist.length }} rules not met.</p>
        <template v-if="s.extra?.groups">
          <div v-for="(idx, tf) in s.extra.groups" :key="tf" class="mb-2">
            <div class="mb-1 text-xs font-semibold uppercase tracking-wide text-lq-muted">{{ tf }}</div>
            <Checklist :items="idx.map((k: number) => s.checklist[k])" />
          </div>
        </template>
        <Checklist v-else :items="s.checklist" />
        <template v-if="s.plan">
          <p v-if="s.plan.baseDepth > s.rules.baseMaxDepth" class="mt-3 text-xs muted">
            No valid base yet: the last {{ s.rules.baseMinBars }} days span {{ pct(s.plan.baseDepth, 0) }} high-to-low; a breakout only counts from a base no deeper than {{ pct(s.rules.baseMaxDepth, 0) }}.
          </p>
          <div v-else class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-lq-line p-3 text-sm muted">
            <span>Trigger: close above</span><span class="text-lq-text tabular-nums">{{ usd(s.plan.pivot) }}</span>
            <span>Buy only up to</span><span class="text-lq-text tabular-nums">{{ usd(s.plan.buyUpTo) }}</span>
            <span>Volume needed</span><span class="text-lq-text tabular-nums">{{ Math.round(s.plan.minVolume).toLocaleString() }}</span>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
// charts (lightweight-charts) are loaded only where they are shown
const PriceChart = defineAsyncComponent(() => import('./PriceChart.vue'))
const OscChart = defineAsyncComponent(() => import('./OscChart.vue'))
import Checklist from './Checklist.vue'
import PhasePill from './PhasePill.vue'
import NewsCard from './NewsCard.vue'
import { usd, pct, num } from '../format'
import { STAGE_CLASS, STAGE_LABEL } from '../lib/screener'
import { METRIC_TIPS as T } from '../lib/metrics'

const props = withDefaults(defineProps<{ a: any; headline?: string; charts?: boolean }>(), { charts: true })
const brk = computed(() => props.a.strategies.find((s: any) => s.kind === 'base_breakout'))
const segments = computed(() => {
  const ch = props.a.stage?.channel
  if (!ch) return []
  return [
    { title: 'channel top', color: '#c9a227', points: [{ time: ch.upper.from.d, value: ch.upper.from.price }, { time: ch.date, value: ch.upper.atI }] },
    { title: 'channel bottom', color: '#c9a227', points: [{ time: ch.lower.from.d, value: ch.lower.from.price }, { time: ch.date, value: ch.lower.atI }] },
  ]
})
const shelves = computed(() => [props.a.shelf?.peak, props.a.shelf?.recent].filter(Boolean) as any[])
const lines = computed(() => {
  const out: { price: number; title: string; color: string }[] = brk.value?.plan
    ? [
        { price: brk.value.plan.pivot, title: 'pivot', color: '#3ED67A' },
        { price: brk.value.plan.baseLow, title: 'base low', color: '#8FA396' },
      ]
    : []
  const r = props.a.shelf?.recent
  if (r) out.push({ price: r.poc, title: `POC ${r.bars}d`, color: '#c9a227' }, { price: r.vah, title: 'VA high', color: '#7a6a2a' }, { price: r.val, title: 'VA low', color: '#7a6a2a' })
  const p = props.a.shelf?.peak
  if (p) out.push({ price: p.poc, title: 'POC since peak', color: '#8FA396' })
  return out
})
</script>
