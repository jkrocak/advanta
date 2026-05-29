<template>
  <span class="badge" :class="colorClass"><slot /></span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ color?: string }>()
const colorClass = computed(() => props.color || 'bg-slate-700 text-slate-200')
</script>
