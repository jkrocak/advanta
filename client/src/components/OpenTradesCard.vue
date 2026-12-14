<template>
  <div class="card" data-testid="open-card">
    <div class="flex items-baseline justify-between gap-2">
      <div class="card-title">Open trades</div>
      <RouterLink to="/strategy?s=all&view=trades&tab=open" class="text-xs text-lq-soft hover:underline">details →</RouterLink>
    </div>
    <div class="mt-1 flex items-end gap-4">
      <RouterLink to="/strategy?s=all&view=trades&tab=open" class="text-4xl font-semibold tabular-nums hover:underline" data-testid="open-count">{{ pf.open.length }}</RouterLink>
      <div class="pb-1 text-sm muted">
        <RouterLink to="/strategy?s=all&view=trades&tab=pending" class="hover:underline">{{ pf.pending.length }} waiting for the next open</RouterLink><br />
        <RouterLink to="/strategy?s=all&view=trades&tab=skipped" class="hover:underline">{{ skippedTotal }} skipped for lack of room</RouterLink>
      </div>
    </div>
    <div v-if="bySleeve.length" class="mt-2 flex flex-wrap gap-1.5">
      <RouterLink v-for="s in bySleeve" :key="s.id" :to="`/strategy?s=${s.id}&view=trades&tab=open`" class="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-xs hover:bg-white/10">
        <span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(s.id) }" />{{ s.short }} {{ s.open }}
      </RouterLink>
    </div>
    <!-- open trades per session, stacked by strategy -->
    <RouterLink to="/strategy?s=all&view=trades&tab=activity" class="mt-3 block" :title="'Open trades at each close, by strategy'">
      <svg :viewBox="`0 0 ${W} ${H}`" class="h-16 w-full" preserveAspectRatio="none" role="img" aria-label="Open trades over time">
        <line :x1="0" :x2="W" :y1="H - 0.5" :y2="H - 0.5" stroke="#1C3324" />
        <g v-for="(c, k) in cols" :key="c.d">
          <rect v-for="seg in c.segs" :key="seg.id" :x="k * colW + 1" :width="Math.max(1, colW - 2)" :y="seg.y" :height="seg.h" :fill="sleeveColor(seg.id)" />
        </g>
      </svg>
      <div class="flex justify-between text-[11px] muted"><span>{{ day(cols[0]?.d) }}</span><span>{{ anyOpen ? `open trades at each close · max ${maxN}` : 'fills in as trades open' }}</span><span>{{ day(cols[cols.length - 1]?.d) }}</span></div>
    </RouterLink>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { day, sleeveColor } from '../lib/sleeves'
const props = defineProps<{ pf: any }>()
const W = 300, H = 80
const bySleeve = computed(() => (props.pf.sleeves || []).filter((s: any) => s.open > 0))
const skippedTotal = computed(() => (props.pf.skipReasons || []).reduce((a: number, r: any) => a + r.n, 0))
const series = computed(() => (props.pf.openCounts || []).slice(-60))
const anyOpen = computed(() => series.value.some((c: any) => c.total > 0))
const maxN = computed(() => Math.max(1, ...series.value.map((c: any) => c.total)))
const colW = computed(() => W / Math.max(series.value.length, 20))
const cols = computed(() =>
  series.value.map((c: any) => {
    let y = H
    const segs = Object.entries(c.by as Record<string, number>).map(([id, n]) => {
      const h = (n / maxN.value) * (H - 4)
      y -= h
      return { id, y, h }
    })
    return { d: c.d, segs }
  }),
)
</script>
