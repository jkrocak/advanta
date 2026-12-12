<!--
  The shared list card of the live view's side panels (round 7): name block on the left (head line + one sub line),
  a mini chart, and a right-hand number block (main number, optional second line under it). Potential buys uses it
  now; In trades mirrors it next (main = % in red/green, second line = the $ amount). Numbers are gray/white by
  default; a tone class (`up` / `down`) on `.lc-main` / `.lc-sec` / the chart is the only colour.
  The root is a plain <article>: the parent adds its own classes (lf-wc, lf-tc), data-key and click handler.
-->
<template>
  <article class="lc">
    <slot name="bg" />
    <div class="lc-id">
      <div class="lc-head"><slot name="head" /></div>
      <span v-if="$slots.sub" class="lc-sub"><slot name="sub" /></span>
    </div>
    <span v-if="noChart" class="lc-spark lc-nochart" title="No recent prices to chart yet" />
    <svg v-else-if="sparkD" viewBox="0 0 100 28" preserveAspectRatio="none" class="lc-spark" :class="tone">
      <line v-if="level != null" x1="0" x2="100" :y1="level" :y2="level" class="lvl" />
      <path :d="sparkD" />
    </svg>
    <div v-if="$slots.main || $slots.sec" class="lc-num">
      <b v-if="$slots.main" class="lc-main tabular-nums"><slot name="main" /></b>
      <span v-if="$slots.sec" class="lc-sec tabular-nums"><slot name="sec" /></span>
    </div>
    <slot name="foot" />
  </article>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ sparkD?: string; level?: number | null; tone?: '' | 'up' | 'down'; /** keep the chart's place but draw nothing (too few prices: a flat line would look broken) */ noChart?: boolean }>(), { sparkD: '', level: null, tone: '', noChart: false })
</script>

<style>
.lc { display: flex; align-items: center; gap: 8px; }
.lc-id { min-width: 0; flex: 1; line-height: 1.2; position: relative; z-index: 1; }
.lc-head { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.lc-head b { font-size: 14px; }
.lc-sub { display: block; font-size: 11px; color: #8FA396; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.lc-spark { width: 76px; height: 28px; flex: none; }
.lc-spark path { fill: none; stroke: rgba(237,245,239,.6); stroke-width: 1.3; vector-effect: non-scaling-stroke; }
.lc-spark .lvl { stroke: rgba(62,214,122,.45); stroke-dasharray: 3 3; stroke-width: 1; vector-effect: non-scaling-stroke; }
.lc-nochart { display: block; }
.lc-spark.up path { stroke: #3ED67A; } .lc-spark.down path { stroke: #D98990; }
.lc-num { flex: none; min-width: 42px; text-align: right; line-height: 1.2; position: relative; z-index: 1; }
.lc-main { display: block; font-size: 13px; font-weight: 500; color: #EDF5EF; }
.lc-sec { display: block; font-size: 11px; color: #8FA396; }
.lc-main.up, .lc-sec.up { color: #3ED67A; } .lc-main.down, .lc-sec.down { color: #FDA4AF; }
.narrowlane .lc-spark { width: 56px; }
</style>
