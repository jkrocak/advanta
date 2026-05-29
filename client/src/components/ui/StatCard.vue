<template>
  <div class="card">
    <p class="text-xs text-slate-400 mb-1">{{ label }}</p>
    <p class="text-xl font-bold font-mono" :class="positive === true ? 'text-bullish' : positive === false ? 'text-bearish' : 'text-white'">{{ value }}</p>
  </div>
</template>

<script setup lang="ts">
defineProps<{ label: string; value: string | number; positive?: boolean }>()
</script>
