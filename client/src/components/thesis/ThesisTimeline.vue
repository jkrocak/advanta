<template>
  <div class="space-y-3">
    <div v-for="(entry, i) in thesis.stateHistory" :key="i" class="flex gap-3">
      <div class="flex flex-col items-center">
        <div class="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" :class="stateColor(entry.state)" />
        <div v-if="i < thesis.stateHistory.length - 1" class="w-px flex-1 bg-surface-border mt-1" />
      </div>
      <div class="pb-3 min-w-0">
        <div class="flex items-center gap-2">
          <span class="text-xs font-semibold text-white">{{ entry.state.replace('_', ' ') }}</span>
          <span class="text-xs text-slate-500">{{ new Date(entry.timestamp).toLocaleString() }}</span>
        </div>
        <p v-if="entry.trigger" class="text-xs text-slate-400 mt-0.5">{{ entry.trigger }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Thesis } from '../../types'
defineProps<{ thesis: Thesis }>()

function stateColor(state: string) {
  const map: Record<string, string> = {
    FORMING: 'bg-slate-500', ACTIVE: 'bg-blue-500', WATCHING_ENTRY: 'bg-yellow-500',
    IN_POSITION: 'bg-green-500', WATCHING_EXIT: 'bg-orange-500',
    INVALIDATED: 'bg-red-500', COMPLETED: 'bg-purple-500',
  }
  return map[state] || 'bg-slate-500'
}
</script>
