<template>
  <ul class="space-y-1.5 text-sm">
    <li v-for="c in items" :key="c.rule" class="flex items-start gap-2">
      <span :class="c.pass ? 'text-lq-soft' : 'text-rose-300'" class="mt-0.5 w-4 shrink-0 text-center font-bold">{{ c.pass ? '✓' : '✗' }}</span>
      <span class="min-w-0 flex-1">{{ c.rule }}</span>
      <span class="muted max-w-[45%] text-right tabular-nums">{{ c.value }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
defineProps<{ items: { rule: string; pass: boolean; value: string }[] }>()
</script>
