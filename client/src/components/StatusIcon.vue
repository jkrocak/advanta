<template>
  <span class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-1" :class="cls" :title="title">
    <svg viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path v-if="kind === 'confirmed' || kind === 'filled'" d="M3.5 8.5l3 3 6-7" />
      <path v-else-if="kind === 'not_confirmed' || kind === 'missed'" d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
      <path v-else-if="kind === 'skipped'" d="M3 8h10" />
      <g v-else><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.2l2 1.3" /></g>
    </svg>
  </span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ kind: string; title?: string }>()
const cls = computed(() => ({
  likely: 'text-lq-text ring-white/30 bg-white/10',
  confirmed: 'text-lq-soft ring-lq-green/50 bg-lq-green/10',
  filled: 'text-lq-soft ring-lq-green/50 bg-lq-green/10',
  not_confirmed: 'text-lq-muted ring-white/15 bg-white/5',
  missed: 'text-lq-muted ring-white/15 bg-white/5',
  skipped: 'text-lq-muted ring-white/15 bg-white/5',
} as Record<string, string>)[props.kind] ?? 'text-lq-muted ring-white/15 bg-white/5')
</script>
