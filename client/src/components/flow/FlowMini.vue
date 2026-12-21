<template>
  <svg v-if="g" :viewBox="`0 0 ${W} ${H}`" class="fm" preserveAspectRatio="none" role="img" :aria-label="label" data-testid="flow-mini">
    <rect v-if="g.va" x="0" :y="g.va.y" :width="W" :height="g.va.h" class="fm-va" />
    <rect v-if="g.zone" x="0" :y="g.zone.y" :width="W" :height="g.zone.h" :class="['fm-zone', side === 'bear' ? 'bear' : 'bull', { dashed: g.zone.dashed }]" />
    <g v-for="(c, i) in g.candles" :key="i" :class="c.up ? 'fm-up' : 'fm-dn'">
      <line :x1="c.x" :x2="c.x" :y1="c.yH" :y2="c.yL" />
      <rect :x="c.x - c.w / 2" :y="c.yT" :width="c.w" :height="Math.max(0.4, c.yB - c.yT)" />
    </g>
    <polyline v-if="g.vwap" :points="g.vwap" class="fm-vwap" />
  </svg>
  <div v-else class="fm-empty">{{ empty }}</div>
</template>

<script setup lang="ts">
/** A card's static 5m mini chart: candles from real closed bars only (a halted stock simply stops), dashed VWAP, faint 70% value area, the active order block. */
import { computed } from 'vue'
import { miniGeometry, type Row } from '../../lib/flow'

const props = withDefaults(defineProps<{ mini: Row['mini']; zone: Row['zone']; side?: 'bull' | 'bear' | null; label?: string; empty?: string }>(), { side: null, label: '5-minute chart', empty: 'No bars yet' })
const W = 120, H = 56
const g = computed(() => (props.mini ? miniGeometry(props.mini, props.zone, W, H) : null))
</script>

<style scoped>
.fm { display: block; width: 100%; height: 56px; }
.fm-empty { height: 56px; display: flex; align-items: center; justify-content: center; font-size: 11px; color: #8FA396; }
.fm-va { fill: rgba(237, 245, 239, 0.05); }
.fm-zone { stroke-width: 0.6; vector-effect: non-scaling-stroke; }
.fm-zone.bull { fill: rgba(62, 214, 122, 0.14); stroke: #3ED67A; }
.fm-zone.bear { fill: rgba(253, 164, 175, 0.14); stroke: #FDA4AF; }
.fm-zone.dashed { stroke-dasharray: 3 2; }
.fm-up line, .fm-up rect { stroke: #3ED67A; fill: #3ED67A; }
.fm-dn line, .fm-dn rect { stroke: #FDA4AF; fill: #FDA4AF; }
.fm line { stroke-width: 0.5; vector-effect: non-scaling-stroke; }
.fm rect { stroke-width: 0; }
.fm-vwap { fill: none; stroke: #FCD34D; stroke-width: 1; stroke-dasharray: 3 2; vector-effect: non-scaling-stroke; opacity: 0.85; }
</style>
