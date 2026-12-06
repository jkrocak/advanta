<template>
  <div class="grid gap-5 lg:grid-cols-5">
    <div class="min-w-0 space-y-5 lg:col-span-3">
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
      <div v-if="a.phaseHistory && charts" class="card" data-testid="phase-history">
        <div class="card-title flex flex-wrap items-center gap-2"><span>Phase history (state machine, record only)</span><span v-if="a.phaseHistory.htfLabel" class="pill normal-case tracking-normal text-lq-muted bg-white/5 ring-white/10" data-testid="htf-label">{{ a.phaseHistory.htfLabel }}</span></div>
        <div class="space-y-3 text-sm">
          <div v-for="tf in TFS" :key="tf.key" class="rounded-lg border border-lq-line p-3" :data-testid="`phase-tf-${tf.key}`">
            <template v-if="ph(tf.key)?.available">
              <div class="mb-1 flex flex-wrap items-center gap-2"><span class="font-semibold">{{ tf.label }}</span>
                <span class="pill normal-case tracking-normal" :class="STAGE_CLASS[ph(tf.key).phase]">{{ STAGE_LABEL[ph(tf.key).phase] }}</span>
                <span class="muted text-xs">since {{ ph(tf.key).since }} · last bar {{ ph(tf.key).lastDate }}</span>
                <span v-if="ph(tf.key).candidate" class="muted text-xs">· watching {{ STAGE_LABEL[ph(tf.key).candidate] }} ({{ ph(tf.key).candidateCount }}/{{ ph(tf.key).dwell }} {{ tf.unit }} to confirm)</span></div>
              <div v-if="ph(tf.key).blocks.length" class="overflow-x-auto">
                <table class="w-full text-xs tabular-nums">
                  <thead class="muted text-left"><tr><th class="py-0.5 pr-3 font-normal">Phase</th><th class="pr-3 font-normal">From</th><th class="pr-3 font-normal">To</th><th class="pr-3 text-right font-normal">{{ tf.unit }}</th><th class="pr-3 text-right font-normal">Change</th><th class="pr-3 text-right font-normal">On shelf</th><th class="font-normal">Then</th></tr></thead>
                  <tbody>
                    <tr v-for="b in ph(tf.key).blocks.slice(0, 6)" :key="b.start" class="border-t border-lq-line/60">
                      <td class="py-0.5 pr-3 whitespace-nowrap">{{ STAGE_LABEL[b.phase] }}</td><td class="pr-3 whitespace-nowrap">{{ b.start }}</td><td class="pr-3 whitespace-nowrap">{{ b.end }}</td><td class="pr-3 text-right">{{ b.bars }}</td>
                      <td class="pr-3 text-right" :class="b.changePct >= 0 ? 'up' : 'down'">{{ pct(b.changePct, 1, true) }}</td><td class="pr-3 text-right">{{ pct(b.shelfShare, 0) }}</td><td class="whitespace-nowrap">{{ STAGE_LABEL[b.next] }}</td></tr>
                  </tbody>
                </table>
              </div>
              <p v-else class="muted text-xs">No completed blocks yet.</p>
            </template>
            <p v-else class="muted text-xs"><span class="font-semibold text-lq-text">{{ tf.label }}:</span> n/a — needs {{ ph(tf.key)?.minBars }} completed {{ tf.unit }}, has {{ ph(tf.key)?.bars ?? 0 }}.</p>
          </div>
        </div>
        <p class="muted mt-2 text-xs">The daily read above is stateless (it can flip day to day). This machine only switches after {{ ph('day')?.dwell ?? 5 }} daily / 3 weekly / 2 monthly reads in a row agree, and a jump the sequence does not allow (e.g. downtrend straight to uptrend) goes through Unclear first. Every completed block is written to a ledger ({{ a.phaseHistory.version }}); blocks that ended on or before {{ a.phaseHistory.lockDate }} are seeded history, later ones are forward data. Weekly and monthly use completed periods only. No strategy uses this.</p>
      </div>
      <div v-if="a.shelf && charts" class="card" data-testid="shelf-card">
        <div class="card-title">Volume shelf (estimated from daily bars)</div>
        <div v-if="fz" class="mb-3 rounded-lg border border-lq-line p-3 text-sm" data-testid="shelf-edges">
          <div class="mb-1 flex flex-wrap items-center gap-2 font-semibold">Shelf edges (lookback: {{ fz.truncated ? num(fz.lookbackYears, 1) + ' years of ' + num(fz.historyYears, 1) : 'full history, ' + num(fz.historyYears, 1) + ' years' }})
            <span class="pill normal-case tracking-normal" :class="fz.confident ? 'text-lq-soft bg-lq-green/15 ring-lq-green/40' : 'text-amber-200 bg-amber-500/10 ring-amber-400/30'" :title="`Confident needs at least ${a.shelf.zoneParams.minYearsConfident} years of daily history`" data-testid="shelf-confidence">{{ fz.confident ? 'confident' : 'low confidence' }} · {{ num(fz.historyYears, 1) }}y of history</span>
            <span class="pill normal-case tracking-normal" :class="fz.resistanceFromAbove ? 'text-amber-200 bg-amber-500/10 ring-amber-400/30' : fz.onZone ? 'text-lq-soft bg-lq-green/15 ring-lq-green/40' : 'text-lq-muted bg-white/5 ring-white/10'" data-testid="shelf-position">{{ POS[fz.position] }}{{ fz.resistanceFromAbove ? ' · resistance on the way down' : '' }}</span></div>
          <dl v-if="fz.ref" class="grid grid-cols-2 gap-y-0.5 sm:grid-cols-[auto_1fr]">
            <dt class="muted pr-4">Heavy zone top edge</dt><dd class="tabular-nums" data-testid="shelf-top">{{ usd(fz.ref.top, 0) }} <span class="muted text-xs">close is {{ pct(fz.distTopPct, 1, true) }} vs the edge</span></dd>
            <dt class="muted pr-4">Heavy zone bottom edge</dt><dd class="tabular-nums" data-testid="shelf-bottom">{{ usd(fz.ref.bottom, 0) }} <span class="muted text-xs">{{ fz.ref.touchesProfileLow ? '(runs to the lowest price traded)' : '' }}</span></dd>
            <dt class="muted pr-4">Busiest price (POC) in the zone</dt><dd class="tabular-nums">{{ usd(fz.ref.poc, 0) }}</dd>
            <dt class="muted pr-4">Share of all volume in the zone</dt><dd class="tabular-nums">{{ pct(fz.ref.shareOfVolume, 0) }} <span class="muted text-xs">({{ num(fz.ref.meanRel, 1) }}× average bin)</span></dd>
            <dt class="muted pr-4">Thin region above the edge</dt><dd class="tabular-nums"><template v-if="fz.thinAbove">{{ usd(fz.thinAbove.from, 0) }}–{{ usd(fz.thinAbove.to, 0) }}: {{ num(fz.thinAbove.meanRel, 2) }}× average, {{ pct(fz.thinAbove.shareOfVolume, 0) }} of volume {{ fz.thinAbove.thin ? '(thin)' : '' }}</template><template v-else>none</template></dd>
          </dl>
          <p v-else class="muted text-xs">No price band reaches {{ a.shelf.zoneParams.heavyRel }}× the average bin volume.</p>
          <p class="muted mt-1 text-xs">Edge = outer side of the last heavy price bin (bin width {{ usd(fz.binWidth, 1) }}, so ± one bin). Heavy bin = at least {{ a.shelf.zoneParams.heavyRel }}× the mean bin volume; gaps up to {{ a.shelf.zoneParams.mergeGapBins }} bins are merged; "at the edge" = within {{ a.shelf.zoneParams.edgeAtr }} ATR. Lookback = the shorter of all history and {{ a.shelf.zoneParams.lookbackYears }} years (established stocks do not need their beginning; young ones use it all); anchored on {{ fz.anchorDate }}. Under {{ a.shelf.zoneParams.minYearsConfident }} years of history the shelf is flagged low confidence.</p>
        </div>
        <div class="grid gap-3 text-sm lg:grid-cols-3">
          <div v-for="p in shelves" :key="p.label" class="rounded-lg border border-lq-line p-3">
            <div class="mb-1 flex items-center gap-2 font-semibold">{{ p.label }}
              <span class="pill normal-case tracking-normal" :class="p.onShelf ? 'text-lq-soft bg-lq-green/15 ring-lq-green/40' : 'text-lq-muted bg-white/5 ring-white/10'">{{ p.onShelf ? 'price is on a shelf' : 'not on a shelf' }}</span></div>
            <div v-if="p.zone?.ref" class="text-xs"><span class="muted">Zone</span> <span class="tabular-nums">{{ usd(p.zone.ref.bottom, 0) }}–{{ usd(p.zone.ref.top, 0) }}</span> <span class="muted">· close {{ POS[p.zone.position] }}</span></div>
            <div class="muted text-xs">from {{ p.anchorDate }} · {{ p.bars }} sessions · {{ usd(p.lo, 0) }}–{{ usd(p.hi, 0) }}</div>
            <dl class="mt-2 grid grid-cols-2 gap-y-0.5">
              <dt class="muted">POC (busiest price)</dt><dd class="tabular-nums">{{ usd(p.poc) }}</dd>
              <dt class="muted">Value area (70%)</dt><dd class="tabular-nums">{{ usd(p.val, 0) }}–{{ usd(p.vah, 0) }} <span class="muted text-xs">{{ p.inValueArea ? 'close inside' : 'close outside' }}</span></dd>
              <dt class="muted">Volume at the close</dt><dd class="tabular-nums">{{ num(p.closeRelVolume, 2) }}× average · {{ pct(p.closePctOfPoc, 0) }} of POC · rank {{ p.closeRank }}/{{ a.shelf.params.bins }}</dd>
              <dt class="muted">Busiest nodes</dt><dd class="tabular-nums text-xs">{{ p.nodes.map((n: any) => `${usd(n.price, 0)} (${pct(n.pctOfPoc, 0)}, ${pct(n.fromClosePct, 0, true)})`).join(' · ') }}</dd>
            </dl>
          </div>
        </div>
        <p class="muted mt-2 text-xs">Each day's volume is spread evenly over that day's high–low range, so this is an approximation of a true anchored volume profile (which uses intraday trades). "On a shelf" means the close's price bin holds at least {{ a.shelf.params.shelfRelVolume }}× the average bin volume. Chart lines: bright gold = shelf top (lookback window) (and bottom when it is above the lowest price traded); dim gold = last-{{ a.shelf.params.recentBars }}-session zone edges; dashed grey = POC since the peak. TradingView builds its profile from intraday trades; we spread each day's volume over its range, so edges can differ by about one bin. Context only; no strategy uses it yet.</p>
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
    <div class="min-w-0 space-y-5 lg:col-span-2">
      <div v-for="s in a.strategies" :key="s.key" class="card">
        <div class="card-title flex items-center gap-2">
          <span>{{ s.name }}</span>
          <RouterLink :to="`/strategy#${strategyAnchor(s.id)}`" class="normal-case tracking-normal font-normal text-lq-soft hover:underline" title="Open this strategy's rules on the Strategies page" data-testid="strategy-link">Rules →</RouterLink>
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
import { strategyAnchor } from '../lib/stocknav'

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
const POS: Record<string, string> = { above: 'above the zone (thin air)', at_top_edge: 'at the top edge', inside: 'inside the zone', at_bottom_edge: 'at the bottom edge', below: 'below the zone', no_zone: 'no heavy zone' }
const TFS = [{ key: 'day', label: 'Daily', unit: 'days' }, { key: 'week', label: 'Weekly', unit: 'weeks' }, { key: 'month', label: 'Monthly', unit: 'months' }]
const ph = (k: string) => props.a.phaseHistory?.timeframes?.[k]
const fz = computed(() => props.a.shelf?.zones?.lookback || null)
const shelves = computed(() => (['lookback', 'peak', 'recent'] as const).map((k) => (props.a.shelf?.[k] ? { ...props.a.shelf[k], zone: props.a.shelf.zones?.[k] } : null)).filter(Boolean) as any[])
const lines = computed(() => {
  const out: { price: number; title: string; color: string }[] = brk.value?.plan
    ? [
        { price: brk.value.plan.pivot, title: 'pivot', color: '#3ED67A' },
        { price: brk.value.plan.baseLow, title: 'base low', color: '#8FA396' },
      ]
    : []
  const f = props.a.shelf?.zones?.lookback?.ref
  if (f) {
    out.push({ price: f.top, title: 'shelf top', color: '#e6b422' })
    if (!f.touchesProfileLow) out.push({ price: f.bottom, title: 'shelf bottom', color: '#e6b422' })
  }
  const r = props.a.shelf?.zones?.recent?.ref
  if (r) out.push({ price: r.top, title: `zone top ${props.a.shelf.params.recentBars}d`, color: '#7a6a2a' }, { price: r.bottom, title: `zone bottom ${props.a.shelf.params.recentBars}d`, color: '#7a6a2a' })
  const p = props.a.shelf?.peak
  if (p) out.push({ price: p.poc, title: 'POC since peak', color: '#8FA396' })
  // range_reversion: only when the 20-session window is a valid range (or a signal)
  const rr = props.a.strategies.find((s: any) => s.kind === 'range_reversion')?.extra
  if (rr && rr.state !== 'none' && rr.profile) {
    out.push({ price: rr.profile.floorLow, title: 'range floor', color: '#5fb3d9' }, { price: rr.target, title: 'range target (VAH)', color: '#5fb3d9' })
  }
  return out
})
</script>
