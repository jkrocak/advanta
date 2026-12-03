<template>
  <div class="mx-auto max-w-5xl space-y-4" data-testid="lab">
    <div class="flex flex-wrap items-baseline gap-3">
      <h1 class="text-2xl font-semibold">Lab</h1>
      <span class="rounded-full bg-white/5 px-2.5 py-0.5 text-xs text-lq-soft ring-1 ring-lq-line">forward test · not trading</span>
    </div>
    <div v-if="!d" class="card muted">Loading…</div>
    <template v-else>
      <article v-for="i in d.ideas" :key="i.id" class="card space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="lab-dot" :class="{ on: i.daysRun > 0 }" />
          <b class="text-lg">{{ i.name }}</b>
          <span class="text-xs muted">{{ i.id }}</span>
          <span class="ml-auto rounded-full bg-white/5 px-2 py-0.5 text-xs ring-1 ring-white/10">{{ i.status }}</span>
        </div>
        <!-- days run toward the first look (1 week) and a real verdict (about a month) -->
        <div>
          <div class="flex justify-between text-xs muted"><span>Days run</span><span>first look {{ day(i.firstLookOn) }} · verdict after ~20 days</span></div>
          <div class="lab-days"><i v-for="k in 20" :key="k" :class="{ on: k <= i.daysRun, wk: k === 5 }" /></div>
        </div>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div class="lab-k"><span>Candidates</span><b>{{ i.candidates }}</b></div>
          <div class="lab-k"><span>Passed all pillars</span><b>{{ i.qualified }}</b></div>
          <div class="lab-k"><span>Simulated trades</span><b>{{ i.trades }}<small v-if="i.openTrades" class="muted"> +{{ i.openTrades }} open</small></b></div>
          <div class="lab-k"><span>Win rate</span><b>{{ i.winRate == null ? '—' : Math.round(i.winRate * 100) + '%' }}</b></div>
          <div class="lab-k"><span>Avg R</span><b :class="i.avgR > 0 ? 'up' : i.avgR < 0 ? 'down' : ''">{{ i.avgR == null ? '—' : i.avgR.toFixed(2) }}</b></div>
        </div>
        <p class="text-xs muted">Last pass: {{ i.lastRun ? when(i.lastRun.at) + (i.lastRun.ok ? '' : ' · data error') : 'not yet (weekdays 6:00–9:45 AM CT)' }} · {{ i.source }}</p>
      </article>

      <section v-if="d.recentCandidates.length" class="card space-y-2">
        <h2 class="card-title">Recent candidates</h2>
        <div v-for="c in d.recentCandidates.slice(0, 15)" :key="c.day + c.symbol" class="flex items-center gap-3 text-sm">
          <b class="w-14">{{ c.symbol }}</b><span class="w-48 truncate muted text-xs">{{ c.name || '' }}</span>
          <span v-for="k in PK" :key="k" class="lab-chip" :class="c.pillars?.[k]?.pass === true ? 'ok' : c.pillars?.[k]?.pass === false ? 'no' : 'unk'" :title="`${LABEL[k]}: ${fmt(k, c.pillars?.[k]?.value)}`">{{ LABEL[k] }}</span>
          <span class="ml-auto text-xs muted">{{ day(c.day) }}</span>
        </div>
      </section>

      <section v-if="d.trades.length" class="card space-y-2">
        <h2 class="card-title">Simulated trades</h2>
        <div v-for="t in d.trades.slice(0, 20)" :key="t.day + t.symbol + t.entryAt" class="flex items-center gap-3 text-sm">
          <b class="w-14">{{ t.symbol }}</b>
          <span class="muted text-xs w-32">{{ when(t.entryAt) }}</span>
          <span class="lab-r"><i :class="(t.r ?? 0) >= 0 ? 'up' : 'down'" :style="{ width: Math.min(100, Math.abs(t.r ?? 0) * 25) + '%' }" /></span>
          <span class="w-14 tabular-nums text-right" :class="t.r > 0 ? 'up' : t.r < 0 ? 'down' : 'muted'">{{ t.open ? 'open' : (t.r ?? 0).toFixed(2) + 'R' }}</span>
          <span class="text-xs muted">{{ t.reason || '' }}</span>
        </div>
      </section>

      <section v-if="fl" class="card space-y-2">
        <h2 class="card-title">First look (last 7 days)</h2>
        <pre class="whitespace-pre-wrap text-xs text-lq-soft">{{ fl.markdown }}</pre>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'
import { lquidApi } from '../api'

const d = shallowRef<any>(null)
const fl = shallowRef<any>(null)
const PK = ['relVol', 'gain', 'price', 'float', 'news'] as const
const LABEL: Record<string, string> = { relVol: 'RelVol', gain: 'Gain', price: 'Price', float: 'Float', news: 'News' }
const fmt = (k: string, v: any) => (v == null ? 'unknown' : k === 'relVol' ? `${(+v).toFixed(1)}×` : k === 'gain' ? `${(+v).toFixed(1)}%` : k === 'price' ? `$${(+v).toFixed(2)}` : k === 'float' ? `${(+v / 1e6).toFixed(1)}M` : String(v))
const when = (t: any) => (t ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t)) : '—')
const day = (s: string | null) => (s ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(s + 'T12:00:00')) : '—')
onMounted(async () => {
  d.value = (await lquidApi.lab()).data
  fl.value = (await lquidApi.labFirstLook(7).catch(() => ({ data: null }))).data
})
</script>

<style scoped>
.lab-dot { width: 9px; height: 9px; border-radius: 99px; background: #2A4632; }
.lab-dot.on { background: #3ED67A; box-shadow: 0 0 8px rgba(62,214,122,.6); }
.lab-days { display: grid; grid-template-columns: repeat(20, 1fr); gap: 3px; margin-top: 6px; }
.lab-days i { height: 8px; border-radius: 3px; background: rgba(255,255,255,.06); }
.lab-days i.on { background: #1FA64E; }
.lab-days i.wk { box-shadow: inset 0 0 0 1px rgba(237,245,239,.35); }
.lab-k { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,.03); box-shadow: inset 0 0 0 1px rgba(255,255,255,.06); }
.lab-k span { font-size: 11px; color: #8FA396; }
.lab-k b { font-size: 20px; font-variant-numeric: tabular-nums; }
.lab-chip { font-size: 10px; padding: 1px 6px; border-radius: 99px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); color: #8FA396; }
.lab-chip.ok { color: #EDF5EF; box-shadow: inset 0 0 0 1px rgba(62,214,122,.5); }
.lab-chip.no { opacity: .45; }
.lab-chip.unk { border: 1px dashed rgba(255,255,255,.15); box-shadow: none; }
.lab-r { flex: 1; height: 6px; border-radius: 3px; background: rgba(255,255,255,.05); overflow: hidden; }
.lab-r i { display: block; height: 100%; }
.lab-r i.up { background: #1FA64E; } .lab-r i.down { background: #C25563; }
</style>
