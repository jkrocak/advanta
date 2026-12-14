<template>
  <svg :width="w" :height="h" :viewBox="`0 0 ${w} ${h}`" class="shrink-0" aria-hidden="true">
    <polyline :points="pts" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" :class="tone === 'up' ? 'text-lq-soft' : tone === 'down' ? 'text-rose-300' : 'text-lq-muted'" />
    <circle v-if="last" :cx="last[0]" :cy="last[1]" r="2.5" class="fill-lq-text" />
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
const props = withDefaults(defineProps<{ points?: number[]; w?: number; h?: number; tone?: 'up' | 'down' | null }>(), { points: () => [], w: 84, h: 26 })
const xy = computed(() => {
  const p = props.points.filter((x) => isFinite(x))
  if (p.length < 2) return [] as [number, number][]
  const lo = Math.min(...p), hi = Math.max(...p), span = hi - lo || 1
  return p.map((v, i) => [2 + (i * (props.w - 4)) / (p.length - 1), 2 + (props.h - 4) * (1 - (v - lo) / span)] as [number, number])
})
const pts = computed(() => xy.value.map((q) => q.map((n) => n.toFixed(1)).join(',')).join(' '))
const last = computed(() => xy.value[xy.value.length - 1])
</script>
