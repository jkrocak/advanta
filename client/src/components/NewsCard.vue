<template>
  <div class="card">
    <div class="card-title flex items-center gap-2">
      <span>News read</span>
      <span class="ml-auto font-normal normal-case tracking-normal">{{ n.version }} · last 3 sessions · through {{ when(n.through) }}</span>
    </div>
    <p v-if="n.error" class="text-sm text-amber-200">News unavailable: {{ n.error }}</p>
    <template v-else>
      <p class="mb-3 rounded-lg p-2 text-sm" :class="n.veto ? 'bg-red-500/10 text-red-200' : n.absorption ? 'bg-lq-green/15 text-lq-soft' : 'bg-white/5 text-lq-muted'">
        {{ n.veto ? 'Buy veto (pullback / cipher / breakout): ' : n.absorption ? 'Absorption — ' : '' }}{{ n.vetoReason }}
      </p>
      <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <span class="muted">Distinct stories</span><span class="tabular-nums">{{ n.storiesRecent }} <span class="muted">({{ n.storiesToday }} since last close)</span></span>
        <span class="muted">Volume vs own normal</span><span class="tabular-nums">{{ n.volumeRatio == null ? 'n/a (history building)' : n.volumeRatio.toFixed(1) + '×' }} <span v-if="n.normalPerSession != null" class="muted">(normal {{ n.normalPerSession.toFixed(1) }}/session)</span></span>
        <span class="muted">Outlets</span><span class="tabular-nums">{{ n.distinctPublishersRecent }}</span>
        <span class="muted">Sentiment (lexicon)</span><span :class="(n.sentiment ?? 0) > 0 ? 'up' : (n.sentiment ?? 0) < 0 ? 'down' : ''">{{ n.sentiment == null ? '—' : n.sentiment.toFixed(2) }}</span>
        <span class="muted">Day move / gap</span><span class="tabular-nums">{{ pct(n.dayMovePct, 1, true) }} / {{ pct(n.gapPct, 1, true) }} <span class="muted">({{ n.dayMoveAtr.toFixed(1) }} ATR)</span></span>
        <span class="muted">Size / liquidity</span><span class="tabular-nums">{{ n.size.marketCap ? '$' + big(n.size.marketCap) : 'n/a' }} {{ n.size.bucket }} · ${{ big(n.size.avgDollarVolume) }}/day</span>
      </div>
      <div class="mt-2 flex flex-wrap gap-1.5 text-xs">
        <span v-for="(c, k) in n.categories" :key="k" class="pill" :class="bad.includes(String(k)) ? 'text-red-200 bg-red-500/10 ring-red-400/30' : 'text-lq-muted bg-white/5 ring-lq-line'">{{ k }} {{ c }}</span>
        <span v-if="n.bigDropMinorNews" class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">big drop on minor news</span>
        <span v-if="n.bigMoveOnNews" class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">big move on news</span>
      </div>
      <ul class="mt-3 max-h-72 space-y-1.5 overflow-y-auto text-sm">
        <li v-for="s in n.stories" :key="s.title + s.publishedAt" class="flex gap-2">
          <span class="w-24 shrink-0 text-xs muted tabular-nums">{{ when(s.publishedAt) }}</span>
          <span class="flex-1">
            <a v-if="s.url" :href="s.url" target="_blank" rel="noopener" class="hover:underline">{{ s.title }}</a><span v-else>{{ s.title }}</span>
            <span class="ml-1 text-xs" :class="bad.includes(s.category) ? 'text-red-300' : 'muted'">{{ s.category }}</span>
            <span class="ml-1 text-xs muted">· {{ s.publishers.length }} outlet{{ s.publishers.length > 1 ? 's' : '' }}</span>
          </span>
        </li>
        <li v-if="!n.stories.length" class="muted">No stories in the window.</li>
      </ul>
      <details class="mt-3 text-xs muted">
        <summary class="cursor-pointer">Sources</summary>
        <ul class="mt-1 space-y-0.5"><li v-for="(v, k) in n.sources" :key="k"><b>{{ k }}</b>: {{ v }}</li></ul>
      </details>
    </template>
  </div>
</template>

<script setup lang="ts">
import { pct } from '../format'
defineProps<{ n: any }>()
const bad = ['offering', 'legal', 'guidance_cut', 'downgrade']
const big = (x: number | null) => (x == null ? 'n/a' : x >= 1e12 ? (x / 1e12).toFixed(2) + 'T' : x >= 1e9 ? (x / 1e9).toFixed(1) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(0) + 'M' : x.toFixed(0))
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT'
</script>
