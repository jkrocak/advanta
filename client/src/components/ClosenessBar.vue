<template>
  <span class="inline-flex items-center gap-1.5" :title="`${met} of ${of} entry conditions met`">
    <span class="flex h-1.5 gap-[2px]"><span v-for="k in of" :key="k" class="h-full w-1.5 rounded-sm" :class="k <= met ? (full ? 'bg-lq-soft' : 'bg-lq-text/70') : 'bg-white/10'" /></span>
    <span v-if="label" class="text-[11px] tabular-nums muted">{{ met }}/{{ of }}</span>
  </span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ met: number; of: number; label?: boolean }>()
const full = computed(() => props.of > 0 && props.met >= props.of)
</script>
