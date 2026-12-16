<template>
  <div class="card space-y-3" data-testid="alab-ladder">
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="card-title !mb-0 mr-auto">The ladder now</h3>
      <span v-if="v" class="dx-pill" :class="stateTone">{{ stateText }}</span>
      <span v-if="v && v.tier !== 'active'" class="dx-pill warn">{{ v.tier }}: no new buys</span>
    </div>
    <p v-if="err" class="text-sm muted">{{ err }}</p>
    <p v-else-if="!v" class="text-sm muted">Loading…</p>
    <template v-else>
      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <!-- the channel and the eight levels, with the latest close and the average cost -->
        <svg :viewBox="`0 0 ${W} ${H}`" class="al-svg" role="img" :aria-label="svgLabel">
          <rect :x="L" :y="y(C.channel.high)" :width="W - L - R" :height="y(C.channel.low) - y(C.channel.high)" fill="rgba(62,214,122,.07)" stroke="#1C3324" />
          <text :x="W - R - 4" :y="y(C.channel.low) - 5" class="al-t" text-anchor="end">channel {{ C.channel.low }}–{{ C.channel.high }} since {{ day(C.channel.since) }}</text>
          <line :x1="L" :x2="W - R" :y1="y(C.channel.mid)" :y2="y(C.channel.mid)" stroke="#2C4A36" stroke-dasharray="3 4" />
          <g v-for="t in v.ladder.sells" :key="t.id">
            <line :x1="MID" :x2="W - R" :y1="y(t.level)" :y2="y(t.level)" :stroke="t.filled ? '#FCD34D' : 'rgba(252,211,77,.45)'" :stroke-dasharray="t.filled ? '' : '4 3'" />
            <circle :cx="MID + 10" :cy="y(t.level)" r="5" :fill="t.filled ? '#FCD34D' : '#0B1810'" stroke="#FCD34D" />
            <text :x="MID + 22" :y="y(t.level) + 4" class="al-t s">{{ t.id }} sell {{ t.level }}{{ t.id === 'S4' ? ' · the rest' : '' }}{{ t.filled ? ' · filled' : '' }}</text>
          </g>
          <g v-for="t in v.ladder.buys" :key="t.id">
            <line :x1="L" :x2="MID" :y1="y(t.level)" :y2="y(t.level)" :stroke="t.filled ? '#3ED67A' : 'rgba(62,214,122,.45)'" :stroke-dasharray="t.filled ? '' : '4 3'" />
            <circle :cx="MID - 10" :cy="y(t.level)" r="5" :fill="t.filled ? '#3ED67A' : '#0B1810'" stroke="#3ED67A" />
            <text :x="L + 4" :y="y(t.level) - 4" class="al-t b">{{ t.id }} buy {{ t.level }}{{ t.filled ? ' · filled' : '' }}</text>
          </g>
          <g v-if="v.state.held > 0 && v.state.avgCost">
            <line :x1="MID" :x2="W - R" :y1="y(v.state.avgCost)" :y2="y(v.state.avgCost)" stroke="#C9D6CD" stroke-width="1.5" stroke-dasharray="6 3" />
            <text :x="W - R - 4" :y="y(v.state.avgCost) + (last != null && last >= v.state.avgCost ? 13 : -5)" class="al-t" text-anchor="end">average cost {{ usd(v.state.avgCost) }}</text>
          </g>
          <g v-if="last != null">
            <polygon :points="`${W - R},${y(last)} ${W - R + 9},${y(last) - 6} ${W - R + 9},${y(last) + 6}`" fill="#EDF5EF" />
            <line :x1="MID" :x2="W - R" :y1="y(last)" :y2="y(last)" stroke="#EDF5EF" stroke-opacity=".5" />
            <text :x="W - R - 4" :y="y(last) + (v.state.held > 0 && v.state.avgCost && last < v.state.avgCost ? 13 : -5)" class="al-t w" text-anchor="end">ALAB {{ usd(last) }}{{ lastDate ? ` · ${day(lastDate)} close` : '' }}</text>
          </g>
        </svg>

        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-2">
            <div class="dx-stat"><span>Shares held</span><b>{{ v.state.held }}</b></div>
            <div class="dx-stat"><span>Average cost</span><b>{{ v.state.held ? usd(v.state.avgCost) : '—' }}</b></div>
            <div class="dx-stat"><span>Open P&amp;L</span><b :class="tone(openPnl)">{{ openPnl == null ? '—' : signedUsd(openPnl) }}</b></div>
            <div class="dx-stat"><span>Sold this cycle</span><b :class="tone(v.state.open ? v.state.realized : 0)">{{ v.state.open && v.state.sold ? signedUsd(v.state.realized) : '—' }}</b></div>
            <div class="dx-stat"><span>Stake (X)</span><b>{{ v.state.X ? usd(v.state.X, 0) : '—' }}</b></div>
            <div class="dx-stat"><span>Cycles closed</span><b>{{ v.cycles.length }}<template v-if="v.cycles.length"> · <span :class="tone(cyclePnl)">{{ signedUsd(cyclePnl) }}</span></template></b></div>
          </div>
          <p class="text-xs muted">{{ nextText }}</p>
          <div>
            <div class="dx-sub">What it did (newest first)</div>
            <p v-if="!v.events.length" class="text-sm muted">Nothing yet. It trades forward only, from {{ day(C.forwardFrom) }}; until ALAB trades at 205 or lower it waits.</p>
            <ul v-else class="al-log">
              <li v-for="(e, k) in v.events.slice(0, showAll ? 200 : 8)" :key="k" :class="e.kind">
                <span class="tabular-nums muted">{{ day(e.date) }}</span>
                <span>{{ e.text }}</span>
              </li>
            </ul>
            <button v-if="v.events.length > 8" type="button" class="dx-link mt-1 text-xs" @click="showAll = !showAll">{{ showAll ? 'Show fewer' : `Show all ${v.events.length}` }}</button>
          </div>
        </div>
      </div>
      <div v-if="v.cycles.length" class="overflow-x-auto">
        <table class="w-full text-sm" data-testid="alab-cycles">
          <thead class="muted text-left text-xs"><tr><th class="py-1 pr-3 font-normal">Cycle</th><th class="pr-3 font-normal">From</th><th class="pr-3 font-normal">To</th><th class="pr-3 text-right font-normal">Shares</th><th class="pr-3 text-right font-normal">Avg buy</th><th class="pr-3 text-right font-normal">Avg sell</th><th class="text-right font-normal">P&amp;L</th></tr></thead>
          <tbody><tr v-for="c in v.cycles" :key="c.cycle" class="border-t border-lq-line/60"><td class="py-1 pr-3">{{ c.cycle }}</td><td class="pr-3">{{ day(c.entryDate) }}</td><td class="pr-3">{{ day(c.exitDate) }}</td><td class="pr-3 text-right tabular-nums">{{ c.bought }}</td><td class="pr-3 text-right tabular-nums">{{ usd(c.avgBuy) }}</td><td class="pr-3 text-right tabular-nums">{{ usd(c.avgSell) }}</td><td class="text-right tabular-nums" :class="tone(c.pnl)">{{ signedUsd(c.pnl) }}</td></tr></tbody>
        </table>
      </div>
      <p class="text-xs muted">Paper only. Levels locked on Dec 16, 2026 (version {{ C.version }}); checked once a session on ALAB's daily bar. No stop loss, so no R: results are in dollars.</p>
    </template>
  </div>
</template>

<script setup lang="ts">
/** alab_channel@1.0.0 (display only): the channel, the eight ladder levels and what is filled, the open cycle and the log. */
import { computed, onMounted, ref } from 'vue'
import { lquidApi } from '../../api'
import { day } from '../../lib/sleeves'
import { usd } from '../../format'

const v = ref<any>(null)
const err = ref('')
const showAll = ref(false)
onMounted(async () => {
  try { v.value = (await lquidApi.alabChannel(200)).data } catch { err.value = 'The ladder could not be loaded right now.' }
})
const C = computed(() => v.value?.config ?? { channel: { low: 175, high: 240, mid: 207.5, since: '2026-11-05' }, forwardFrom: '2026-12-17', version: '1.0.0' })

const W = 460, H = 330, L = 8, R = 14, MID = 236
const LO = 160, HI = 262
const y = (p: number) => 10 + ((HI - Math.max(LO, Math.min(HI, p))) / (HI - LO)) * (H - 20)
const last = computed<number | null>(() => v.value?.open?.price ?? v.value?.days?.[0]?.close ?? null)
const lastDate = computed<string | null>(() => v.value?.open?.markAt ?? v.value?.days?.[0]?.date ?? null)
const openPnl = computed(() => (v.value?.open ? v.value.open.shares * (v.value.open.price - v.value.open.entry) : null))
const cyclePnl = computed(() => (v.value?.cycles ?? []).reduce((a: number, c: any) => a + (c.pnl ?? 0), 0))
const tone = (x: number | null | undefined) => (x == null || Math.abs(x) < 0.005 ? '' : x > 0 ? 'up' : 'down')
const signedUsd = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${usd(Math.abs(x))}`
const stateText = computed(() => {
  const s = v.value?.state
  if (!s) return ''
  if (s.below) return 'below the channel: holding, no new buys'
  if (s.above) return 'above the channel'
  return s.open ? `cycle ${s.cycle} open` : s.cycle ? `flat after ${s.cycle} ${s.cycle === 1 ? 'cycle' : 'cycles'}` : 'flat, waiting for 205'
})
const stateTone = computed(() => (v.value?.state?.below ? 'bad' : v.value?.state?.open ? 'good' : ''))
const nextText = computed(() => {
  const x = v.value
  if (!x) return ''
  const nb = x.ladder.buys.find((t: any) => !t.filled), ns = x.ladder.sells.find((t: any) => !t.filled)
  const parts = []
  if (x.state.below) parts.push(`No buying until a daily close at or above ${C.value.channel.low}.`)
  else if (nb && x.tier === 'active') parts.push(`Next buy: ${nb.id} at ${nb.level} or lower.`)
  if (x.state.held > 0 && ns) parts.push(`Next sell: ${ns.id} at ${ns.level} or higher.`)
  return parts.join(' ') || 'Waiting.'
})
const svgLabel = computed(() => `ALAB channel ${C.value.channel.low} to ${C.value.channel.high}; buys at 205, 195, 185, 175; sells at 218, 229, 240, 250${last.value != null ? `; last ${usd(last.value)}` : ''}`)
</script>

<style scoped>
.al-svg { width: 100%; height: auto; display: block; }
.al-t { font: 500 11px Inter, ui-sans-serif, system-ui, sans-serif; fill: #8FA396; }
.al-t.b { fill: #3ED67A; }
.al-t.s { fill: #FCD34D; }
.al-t.w { fill: #EDF5EF; font-weight: 600; }
.al-log { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.al-log li { display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 8px; }
.al-log li.buy span:last-child { color: #3ED67A; }
.al-log li.sell span:last-child { color: #FCD34D; }
.al-log li.skip span:last-child { color: #8FA396; }
</style>
