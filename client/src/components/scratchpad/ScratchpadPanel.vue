<template>
  <div class="flex flex-col h-full">
    <div class="flex items-center justify-between mb-3">
      <h3 class="text-sm font-semibold text-white">AI Scratchpad</h3>
      <span class="text-xs text-slate-500">{{ notes.length }} notes</span>
    </div>
    <div class="flex-1 overflow-y-auto space-y-2 min-h-0">
      <div v-if="!notes.length" class="text-center py-8 text-slate-500 text-sm">
        Notes will appear here as Claude analyzes your thesis
      </div>
      <div v-for="note in notes" :key="note._id"
        class="rounded-lg p-3 border text-xs"
        :class="noteStyle(note.type)">
        <div class="flex items-center justify-between mb-1">
          <span class="font-semibold uppercase tracking-wide">{{ note.type.replace('_', ' ') }}</span>
          <div class="flex items-center gap-2">
            <span class="opacity-60">{{ note.source }}</span>
            <span class="opacity-60">{{ new Date(note.createdAt).toLocaleDateString() }}</span>
          </div>
        </div>
        <p class="leading-relaxed">{{ note.summary }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useScratchpadStore } from '../../stores/scratchpad'
import { storeToRefs } from 'pinia'
const scratchpadStore = useScratchpadStore()
const { notes } = storeToRefs(scratchpadStore)

function noteStyle(type: string) {
  return ({
    OBSERVATION: 'bg-blue-950/50 border-blue-800/40 text-blue-200',
    WARNING: 'bg-red-950/50 border-red-800/40 text-red-200',
    PLAN_ADJUSTMENT: 'bg-yellow-950/50 border-yellow-800/40 text-yellow-200',
    CONFIRMATION: 'bg-green-950/50 border-green-800/40 text-green-200',
  } as Record<string, string>)[type] || 'bg-surface border-surface-border text-slate-300'
}
</script>
