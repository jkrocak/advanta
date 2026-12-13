<template>
  <figure class="sa" :aria-label="`Illustration of the ${spec.key} setup`">
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" preserveAspectRatio="xMidYMid meet">
      <rect x="0" y="0" :width="W" :height="H" rx="10" class="sa-bg" />
      <!-- zones -->
      <rect v-for="(z, k) in spec.zones" :key="'z' + k" :x="x(z.from ?? 0) - bw / 2" :y="y(Math.max(z.y0, z.y1))" :width="x(z.to ?? n - 1) - x(z.from ?? 0) + bw" :height="Math.abs(y(z.y0) - y(z.y1))" :class="'sa-zone sa-' + z.tone" />
      <!-- volume -->
      <rect v-for="(b, i) in spec.bars" :key="'v' + i" :x="x(i) - bw * 0.32" :y="VB - (b.v / vmax) * 34" :width="bw * 0.64" :height="(b.v / vmax) * 34" :class="b.c >= b.o ? 'sa-vup' : 'sa-vdn'" />
      <!-- candles -->
      <g v-for="(b, i) in spec.bars" :key="'c' + i" :class="b.c >= b.o ? 'sa-up' : 'sa-dn'">
        <line :x1="x(i)" :x2="x(i)" :y1="y(b.h)" :y2="y(b.l)" stroke-width="1.2" />
        <rect :x="x(i) - bw * 0.32" :y="y(Math.max(b.o, b.c))" :width="bw * 0.64" :height="Math.max(1.2, Math.abs(y(b.o) - y(b.c)))" />
      </g>
      <!-- zone labels, above the candles so they stay readable -->
      <text v-for="(z, k) in spec.zones" :key="'zl' + k" :x="x(z.from ?? 0) - bw / 2 + 4" :y="y(Math.max(z.y0, z.y1)) + 11" class="sa-zlabel sa-halo">{{ z.label }}</text>
      <!-- segments -->
      <g v-for="(s, k) in spec.segs" :key="'s' + k">
        <polyline :points="s.pts.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')" :class="'sa-seg sa-t-' + s.tone" />
        <text v-if="s.label" :x="x(s.pts[s.pts.length - 1][0]) - 2" :y="y(s.pts[s.pts.length - 1][1]) - 5" text-anchor="end" :class="'sa-slabel sa-f-' + s.tone">{{ s.label }}</text>
      </g>
      <!-- levels -->
      <g v-for="(l, k) in spec.lines" :key="'l' + k">
        <line :x1="x(l.from ?? 0) - bw / 2" :x2="x(l.to ?? n - 1) + bw / 2" :y1="y(l.y)" :y2="y(l.y)" :class="['sa-line', 'sa-t-' + l.tone, { 'sa-dash': l.dashed }]" />
        <text :x="x(l.to ?? n - 1) + bw / 2 - 2" :y="y(l.y) - 4" text-anchor="end" :class="'sa-llabel sa-f-' + l.tone">{{ l.label }}</text>
      </g>
      <!-- profile -->
      <g v-if="spec.profile">
        <line :x1="PX - 6" :x2="PX - 6" :y1="T" :y2="B" class="sa-sep" />
        <rect v-for="(r, k) in spec.profile" :key="'p' + k" :x="W - 10 - (r / pmax) * (W - 18 - PX)" :y="y(plo + (k + 1) * pstep) + 0.5" :width="(r / pmax) * (W - 18 - PX)" :height="Math.max(1, y(plo + k * pstep) - y(plo + (k + 1) * pstep) - 1)" :class="k === poc ? 'sa-poc' : 'sa-prow'" />
        <text :x="W - 10" :y="B + 14" text-anchor="end" class="sa-zlabel">volume at price</text>
      </g>
      <!-- numbered steps -->
      <g v-for="m in spec.marks" :key="'m' + m.n">
        <circle :cx="x(m.i)" :cy="y(m.y)" r="9" :class="'sa-mark sa-m-' + m.tone" />
        <text :x="x(m.i)" :y="y(m.y) + 3.5" text-anchor="middle" class="sa-mtext">{{ m.n }}</text>
      </g>
      <!-- sub panel -->
      <g v-if="spec.sub">
        <line x1="12" :x2="PX - 12" :y1="SUB0 - 6" :y2="SUB0 - 6" class="sa-sep" />
        <text x="14" :y="SUB0 + 8" class="sa-zlabel">{{ spec.sub.label }}</text>
        <line v-if="spec.sub.level != null" :x1="x(0)" :x2="x(n - 1)" :y1="sy(spec.sub.level)" :y2="sy(spec.sub.level)" class="sa-line sa-t-muted sa-dash" />
        <text v-if="spec.sub.levelLabel" :x="x(n - 1)" :y="sy(spec.sub.level!) - 3" text-anchor="end" class="sa-zlabel">{{ spec.sub.levelLabel }}</text>
        <polyline :points="spec.sub.values.map((v, i) => `${x(i)},${sy(v)}`).join(' ')" class="sa-seg sa-t-level" />
        <circle v-for="(d, k) in spec.sub.dots ?? []" :key="'d' + k" :cx="x(d.i)" :cy="sy(spec.sub.values[d.i])" r="4.5" :class="'sa-mark sa-m-' + d.tone" />
      </g>
      <text x="14" y="18" class="sa-tag">illustration · not real data · {{ spec.timeframe }}</text>
    </svg>
    <ol class="sa-steps">
      <li v-for="(s, k) in spec.steps" :key="k"><span class="sa-n">{{ k + 1 }}</span><span>{{ s }}</span></li>
    </ol>
  </figure>
</template>

<script setup lang="ts">
/** A strategy illustration from lib/strategyArt.ts (display only; made-up data, labelled as such). */
import { computed } from 'vue'
import type { ArtSpec } from '../../lib/strategyArt'

const props = defineProps<{ spec: ArtSpec }>()
const W = 640
const H = computed(() => (props.spec.sub ? 360 : 290))
const T = 28
const VB = computed(() => (props.spec.sub ? 262 : 270)) // volume baseline
const B = computed(() => VB.value - 40) // price area bottom
const SUB0 = computed(() => VB.value + 18)
const PX = computed(() => (props.spec.profile ? 520 : 628))
const n = computed(() => props.spec.bars.length)
const bw = computed(() => (PX.value - 40) / n.value)
const x = (i: number) => 28 + i * bw.value + bw.value / 2
const lo = computed(() => Math.min(...props.spec.bars.map((b) => b.l), ...props.spec.lines.map((l) => l.y), ...props.spec.zones.map((z) => Math.min(z.y0, z.y1))) - 0.6)
const hi = computed(() => Math.max(...props.spec.bars.map((b) => b.h), ...props.spec.lines.map((l) => l.y), ...props.spec.zones.map((z) => Math.max(z.y0, z.y1)), ...props.spec.marks.map((m) => m.y)) + 1.2)
const y = (v: number) => B.value - ((v - lo.value) / (hi.value - lo.value || 1)) * (B.value - T)
const vmax = computed(() => Math.max(...props.spec.bars.map((b) => b.v), 1e-9))
const plo = computed(() => Math.min(...props.spec.bars.map((b) => b.l)))
const phi = computed(() => Math.max(...props.spec.bars.map((b) => b.h)))
const pstep = computed(() => (phi.value - plo.value) / (props.spec.profile?.length || 1))
const pmax = computed(() => Math.max(...(props.spec.profile ?? [1]), 1e-9))
const poc = computed(() => (props.spec.profile ? props.spec.profile.indexOf(pmax.value) : -1))
const sy = (v: number) => { const s = props.spec.sub!; return SUB0.value + 14 + (1 - (v - s.lo) / (s.hi - s.lo || 1)) * (H.value - SUB0.value - 22) }
</script>

<style scoped>
.sa { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: center; }
@media (min-width: 1100px) { .sa { grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); gap: 18px; } .sa-steps { font-size: 14px; } }
.sa svg { width: 100%; height: auto; display: block; }
.sa-bg { fill: rgba(7, 17, 10, 0.7); stroke: #1C3324; }
.sa-up { stroke: #3ED67A; fill: #3ED67A; }
.sa-dn { stroke: #E8858F; fill: #E8858F; }
.sa-vup { fill: rgba(62, 214, 122, 0.3); }
.sa-vdn { fill: rgba(232, 133, 143, 0.3); }
.sa-zone { stroke: none; }
.sa-value { fill: rgba(62, 214, 122, 0.07); }
.sa-range { fill: rgba(143, 211, 255, 0.07); }
.sa-thin { fill: rgba(252, 211, 77, 0.07); }
.sa-shelf { fill: rgba(143, 211, 255, 0.12); }
.sa-zlabel { font: 500 10px Inter, ui-sans-serif, system-ui, sans-serif; fill: #8FA396; }
.sa-tag { font: 600 10px Inter, ui-sans-serif, system-ui, sans-serif; fill: #8FA396; letter-spacing: .06em; text-transform: uppercase; }
.sa-line { stroke-width: 1.4; }
.sa-dash { stroke-dasharray: 5 4; }
.sa-seg { fill: none; stroke-width: 1.5; }
.sa-t-entry { stroke: #DDEFE3; } .sa-f-entry { fill: #DDEFE3; }
.sa-t-stop { stroke: #ff7b86; } .sa-f-stop { fill: #ff7b86; }
.sa-t-target { stroke: #5cff98; } .sa-f-target { fill: #5cff98; }
.sa-t-level { stroke: #8FD3FF; } .sa-f-level { fill: #8FD3FF; }
.sa-t-muted { stroke: #8FA396; } .sa-f-muted { fill: #8FA396; }
.sa-t-warn { stroke: #FCD34D; } .sa-f-warn { fill: #FCD34D; }
.sa-llabel, .sa-slabel { font: 600 10.5px Inter, ui-sans-serif, system-ui, sans-serif; paint-order: stroke; stroke: rgba(7, 17, 10, 0.9); stroke-width: 3px; }
.sa-sep { stroke: rgba(143, 163, 150, 0.2); }
.sa-halo { paint-order: stroke; stroke: rgba(7, 17, 10, 0.92); stroke-width: 3px; fill: #C9D6CD; }
.sa-prow { fill: rgba(143, 163, 150, 0.45); }
.sa-poc { fill: rgba(62, 214, 122, 0.75); }
.sa-mark { stroke-width: 1.5; }
.sa-m-entry { fill: #DDEFE3; stroke: #07110A; }
.sa-m-warn { fill: #FCD34D; stroke: #07110A; }
.sa-m-target { fill: #3ED67A; stroke: #07110A; }
.sa-m-muted { fill: #8FA396; stroke: #07110A; }
.sa-m-stop { fill: #ff7b86; stroke: #07110A; }
.sa-m-level { fill: #8FD3FF; stroke: #07110A; }
.sa-mtext { font: 700 10.5px Inter, ui-sans-serif, system-ui, sans-serif; fill: #07110A; }
.sa-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #C9D6CD; }
.sa-steps li { display: flex; gap: 8px; align-items: flex-start; }
.sa-n { flex: none; width: 18px; height: 18px; border-radius: 99px; background: #1C3324; color: #EDF5EF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; margin-top: 1px; }
</style>
