<!--
  One open paper trade on the v10 half ticker (Dec 11): the old desk monitor, passing along the curved band.
  Header: symbol and timeframe, the P&L since entry (the one big number). Under it: company, $ P&L, R and days held.
  Chart: daily candles with the stretch since entry shaded, the entry (dashed white), stop (rose) and target (green) as
  levels, and the last price tagged at the right edge. Foot: last price and today's move. Sizes in em: the band sets
  font-size from its height, so the card scales with the room. Display only.
-->
<template>
  <article class="bc" :style="{ '--sc': color }">
    <header class="bc-h">
      <i class="dot" :title="strat" /><b class="sym">{{ symbol }}</b><i class="tf">{{ tf }}</i>
      <span class="pnl tabular-nums" :class="tone">{{ pctTxt }}</span>
    </header>
    <div class="bc-s">
      <span class="nm">{{ name || strat }}</span>
      <span class="usd tabular-nums" :class="tone">{{ usdTxt }}</span>
      <span v-if="rTxt" class="r tabular-nums" :class="tone">{{ rTxt }}</span>
    </div>
    <svg v-if="g" class="bc-c" :viewBox="`0 0 ${VW} ${VH}`" preserveAspectRatio="none" aria-hidden="true">
      <rect v-if="g.since != null" :x="g.since" y="0" :width="VW - g.since" :height="VH" class="since" />
      <template v-for="(z, i) in g.liq" :key="'q' + i"><line v-if="z.line" :x1="z.x" :x2="VW" :y1="z.y" :y2="z.y" class="lq-pool" /><rect v-else :x="z.x" :y="z.y" :width="VW - z.x" :height="z.h" class="lq-zone" /></template>
      <line v-for="(l, i) in g.levels" :key="i" x1="0" :x2="VW" :y1="l.y" :y2="l.y" :class="l.k" />
      <template v-if="g.candles">
        <g v-for="(c, i) in g.candles" :key="i" :class="c.up ? 'cu' : 'cd'">
          <line :x1="c.x" :x2="c.x" :y1="c.hi" :y2="c.lo" />
          <rect :x="c.x - g.bw / 2" :y="Math.min(c.o, c.c)" :width="g.bw" :height="Math.max(0.8, Math.abs(c.o - c.c))" />
        </g>
      </template>
      <path v-else :d="g.line" class="ln" :class="tone" />
    </svg>
    <span v-else class="bc-c none">No chart yet</span>
    <footer class="bc-f">
      <span class="tabular-nums">{{ price != null ? price.toFixed(2) : '—' }}</span>
      <span v-if="day != null" class="tabular-nums" :class="day > 0.00005 ? 'up' : day < -0.00005 ? 'down' : ''" title="Today's move">{{ day > 0.00005 ? '▲' : day < -0.00005 ? '▼' : '' }}{{ (Math.abs(day) * 100).toFixed(1) }}%</span>
      <span class="held"><b>{{ strat }}</b><template v-if="held != null"> · {{ held === 0 ? 'new' : `${held}d` }}</template></span>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { miniLiquidity } from '../../lib/liquidity'
import { liquidityOn } from '../../lib/liquidityPref'

interface Bar { o: number; h: number; l: number; c: number; v?: number; d?: string }
const props = defineProps<{
  symbol: string; name?: string; strat: string; color: string; tf: string
  price: number | null; entry: number | null; stop: number | null; target: number | null
  pnlPct: number; pnl: number | null; day: number | null; entryAt?: number | null
  bars: Bar[] | null; spark: number[]
}>()
const VW = 200, VH = 64
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const tone = computed(() => { const r = Math.round(props.pnlPct * 1000); return r > 0 ? 'up' : r < 0 ? 'down' : '' })
const pctTxt = computed(() => { const v = Math.round(props.pnlPct * 1000) / 10; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%` })
const usdTxt = computed(() => { const p = props.pnl; if (!fin(p)) return ''; const a = Math.abs(p); return `${p > 0.005 ? '+' : p < -0.005 ? '−' : ''}$${a < 10 ? a.toFixed(2) : Math.round(a).toLocaleString('en-US')}` })
/** open R from the stored stop: (price − entry) / (entry − stop); none without a stop below the entry */
const rTxt = computed(() => { const { price, entry, stop } = props; if (!fin(price) || !fin(entry) || !fin(stop) || entry <= stop) return ''; const r = Math.round(((price - entry) / (entry - stop)) * 10) / 10; return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}R` })
const held = computed(() => (fin(props.entryAt) ? Math.max(0, Math.floor((Date.now() - props.entryAt) / 864e5)) : null))
const g = computed(() => {
  const bars = (props.bars || []).filter((b) => fin(b.o) && fin(b.h) && fin(b.l) && fin(b.c)).slice(-30)
  const vals = bars.length > 1 ? null : props.spark.filter(fin)
  if (!bars.length && (!vals || vals.length < 2)) return null
  const lv: { v: number; k: string }[] = []
  if (fin(props.entry)) lv.push({ v: props.entry, k: 'entry' })
  if (fin(props.stop)) lv.push({ v: props.stop, k: 'stop' })
  if (fin(props.target)) lv.push({ v: props.target, k: 'target' })
  let lo = bars.length ? Math.min(...bars.map((b) => b.l)) : Math.min(...vals!), hi = bars.length ? Math.max(...bars.map((b) => b.h)) : Math.max(...vals!)
  // keep the levels in view when they are near the price (a far target would flatten the candles: leave it off)
  const span0 = hi - lo || hi * 0.02
  for (const l of lv) if (l.v > lo - span0 * 0.6 && l.v < hi + span0 * 0.6) { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v) }
  const pad = (hi - lo || hi * 0.02) * 0.08; lo -= pad; hi += pad
  const y = (v: number) => VH - ((v - lo) / (hi - lo)) * VH
  const levels = lv.filter((l) => l.v >= lo && l.v <= hi).map((l) => ({ y: y(l.v), k: l.k }))
  if (bars.length) {
    const step = VW / bars.length, bw = Math.max(1, step * 0.62)
    const candles = bars.map((b, i) => ({ x: step * (i + 0.5), o: y(b.o), c: y(b.c), hi: y(b.h), lo: y(b.l), up: b.c >= b.o }))
    let since: number | null = null
    if (fin(props.entryAt)) { const d0 = new Date(props.entryAt).toISOString().slice(0, 10); const i = bars.findIndex((b) => (b.d ?? '') >= d0); if (i >= 0) since = step * i }
    const liq = liquidityOn.value ? miniLiquidity(bars.map((b) => ({ ...b, v: b.v ?? 0 })), VW, y) : [] // LQ-17: the nearest estimated liquidity above and below
    return { candles, bw, levels, since, line: '', liq }
  }
  const v = vals!, line = v.map((a, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * VW).toFixed(1)} ${y(a).toFixed(1)}`).join(' ')
  return { candles: null, bw: 0, levels, since: null, line, liq: [] }
})
</script>

<style scoped>
/* LQ-17: estimated liquidity, one neutral ink (never a trade level's colour) */
.lq-zone { fill: rgba(201,214,205,.16); }
.lq-pool { stroke: rgba(201,214,205,.7); stroke-width: 1; stroke-dasharray: 2 2; vector-effect: non-scaling-stroke; }
.bc { width: 100%; height: 100%; box-sizing: border-box; display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; padding: .5em .7em .4em; background: linear-gradient(180deg, #0A1711, #050C08); border: 1px solid #1C3324; border-radius: .3em; color: #EDF5EF; font-family: Inter, ui-sans-serif, system-ui, sans-serif; overflow: hidden; }
.bc-h { display: flex; align-items: center; gap: .35em; min-width: 0; }
.dot { flex: none; width: .55em; height: .55em; border-radius: 50%; background: var(--sc); box-shadow: 0 0 .4em var(--sc); }
.sym { font-size: 1.45em; font-weight: 800; line-height: 1; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: clip; min-width: 0; }
.tf { flex: none; font-style: normal; font-size: .62em; font-weight: 700; color: #8FA396; border: 1px solid #1C3324; border-radius: .3em; padding: 0 .3em; }
.pnl { flex: none; margin-left: auto; font-size: 1.45em; font-weight: 800; line-height: 1; }
.bc-s { display: flex; align-items: baseline; gap: .55em; margin-top: .2em; font-size: .82em; color: #8FA396; min-width: 0; }
.bc-s .nm { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bc-s .usd { flex: none; font-weight: 700; }
.bc-s .r { flex: none; font-weight: 600; opacity: .85; }
.bc-c { width: 100%; height: 100%; min-height: 0; margin: .35em 0 .25em; display: block; }
.bc-c.none { display: grid; place-items: center; font-size: .8em; color: #8FA396; opacity: .6; }
.since { fill: rgba(62,214,122,.06); }
.entry { stroke: rgba(237,245,239,.45); stroke-dasharray: 3 2.5; stroke-width: 1; vector-effect: non-scaling-stroke; }
.stop { stroke: rgba(232,133,143,.7); stroke-dasharray: 3 2.5; stroke-width: 1; vector-effect: non-scaling-stroke; }
.target { stroke: rgba(62,214,122,.7); stroke-dasharray: 3 2.5; stroke-width: 1; vector-effect: non-scaling-stroke; }
.cu line { stroke: #3ED67A; stroke-width: 1; vector-effect: non-scaling-stroke; } .cu rect { fill: #3ED67A; }
.cd line { stroke: #E8858F; stroke-width: 1; vector-effect: non-scaling-stroke; } .cd rect { fill: #E8858F; }
.ln { fill: none; stroke: #8FA396; stroke-width: 1.6; vector-effect: non-scaling-stroke; } .ln.up { stroke: #3ED67A; } .ln.down { stroke: #E8858F; }
.bc-f { display: flex; gap: .7em; font-size: .74em; color: #8FA396; white-space: nowrap; overflow: hidden; }
.bc-f > :first-child { color: #EDF5EF; font-weight: 600; }
.bc-f .held { margin-left: auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.bc-f .held b { font-weight: 600; color: #C9D6CD; }
.up { color: #3ED67A; } .down { color: #E8858F; }
</style>
