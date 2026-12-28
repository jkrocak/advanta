<!--
  Faint daily candles behind a side-lane card's text (v10, Dec 12): the lower part of the card, with dashed levels
  (In Trades: entry, stop, target; Potential Buys: the price when the setup was first seen) and the stretch since
  entry lightly shaded. Purely decorative context for the numbers on top; display only.
-->
<template>
  <svg v-if="g" class="cbg" :viewBox="`0 0 ${VW} ${VH}`" preserveAspectRatio="none" aria-hidden="true">
    <rect v-if="g.since != null" :x="g.since" y="0" :width="VW - g.since" :height="VH" class="since" />
    <template v-for="(z, i) in g.liq" :key="'q' + i"><line v-if="z.line" :x1="z.x" :x2="VW" :y1="z.y" :y2="z.y" class="lq-pool" /><rect v-else :x="z.x" :y="z.y" :width="VW - z.x" :height="z.h" class="lq-zone" /></template>
    <line v-for="(l, i) in g.levels" :key="i" x1="0" :x2="VW" :y1="l.y" :y2="l.y" :class="l.k" />
    <g v-for="(c, i) in g.candles" :key="i" :class="c.up ? 'cu' : 'cd'">
      <line :x1="c.x" :x2="c.x" :y1="c.hi" :y2="c.lo" />
      <rect :x="c.x - g.bw / 2" :y="Math.min(c.o, c.c)" :width="g.bw" :height="Math.max(0.6, Math.abs(c.o - c.c))" />
    </g>
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { miniLiquidity } from '../../lib/liquidity'
import { liquidityOn } from '../../lib/liquidityPref'

interface Bar { o: number; h: number; l: number; c: number; v?: number; d?: string }
const props = withDefaults(defineProps<{ bars: Bar[] | null; levels?: { v: number | null | undefined; k: 'entry' | 'stop' | 'target' | 'seen' }[]; entryAt?: number | null; count?: number }>(), { levels: () => [], entryAt: null, count: 40 })
const VW = 200, VH = 60
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const g = computed(() => {
  const bars = (props.bars || []).filter((b) => fin(b.o) && fin(b.h) && fin(b.l) && fin(b.c)).slice(-props.count)
  if (bars.length < 2) return null
  let lo = Math.min(...bars.map((b) => b.l)), hi = Math.max(...bars.map((b) => b.h))
  const lv = props.levels.filter((l): l is { v: number; k: 'entry' | 'stop' | 'target' | 'seen' } => fin(l.v))
  const span0 = hi - lo || hi * 0.02
  for (const l of lv) if (l.v > lo - span0 * 0.6 && l.v < hi + span0 * 0.6) { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v) }
  const pad = (hi - lo || hi * 0.02) * 0.06; lo -= pad; hi += pad
  const y = (v: number) => VH - ((v - lo) / (hi - lo)) * VH
  const step = VW / bars.length, bw = Math.max(0.8, step * 0.6)
  let since: number | null = null
  if (fin(props.entryAt)) { const d0 = new Date(props.entryAt).toISOString().slice(0, 10); const i = bars.findIndex((b) => (b.d ?? '') >= d0); if (i >= 0) since = step * i }
  return { candles: bars.map((b, i) => ({ x: step * (i + 0.5), o: y(b.o), c: y(b.c), hi: y(b.h), lo: y(b.l), up: b.c >= b.o })), bw, since, levels: lv.filter((l) => l.v >= lo && l.v <= hi).map((l) => ({ y: y(l.v), k: l.k })), liq: liquidityOn.value ? miniLiquidity(bars.map((b) => ({ ...b, v: b.v ?? 0 })), VW, y) : [] } // LQ-17: the nearest estimated liquidity above and below
})
</script>

<style scoped>
/* LQ-17: estimated liquidity, one neutral ink (never a trade level's colour) */
.lq-zone { fill: rgba(201,214,205,.16); }
.lq-pool { stroke: rgba(201,214,205,.7); stroke-width: 1; stroke-dasharray: 2 2; vector-effect: non-scaling-stroke; }
.cbg { position: absolute; left: 0; right: 0; bottom: 0; height: 62%; width: 100%; z-index: 0; pointer-events: none; opacity: .45; -webkit-mask-image: linear-gradient(180deg, transparent, #000 35%); mask-image: linear-gradient(180deg, transparent, #000 35%); }
.since { fill: rgba(62,214,122,.07); }
.entry, .stop, .target, .seen { stroke-dasharray: 3 2.5; stroke-width: 1; vector-effect: non-scaling-stroke; }
.entry { stroke: rgba(237,245,239,.55); } .stop { stroke: rgba(232,133,143,.8); } .target { stroke: rgba(62,214,122,.8); } .seen { stroke: rgba(143,211,255,.7); }
.cu line { stroke: #3ED67A; stroke-width: 1; vector-effect: non-scaling-stroke; } .cu rect { fill: #3ED67A; }
.cd line { stroke: #E8858F; stroke-width: 1; vector-effect: non-scaling-stroke; } .cd rect { fill: #E8858F; }
</style>
