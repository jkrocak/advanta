<template>
  <span class="badge" :class="colors[state] || 'bg-slate-700 text-slate-200'">{{ state.replace('_', ' ') }}</span>
</template>

<script setup lang="ts">
import type { ThesisState } from '../../types'
defineProps<{ state: ThesisState }>()
const colors: Record<string, string> = {
  FORMING: 'bg-slate-700 text-slate-200',
  ACTIVE: 'bg-blue-900 text-blue-300',
  WATCHING_ENTRY: 'bg-yellow-900 text-yellow-300',
  IN_POSITION: 'bg-green-900 text-green-300',
  WATCHING_EXIT: 'bg-orange-900 text-orange-300',
  INVALIDATED: 'bg-red-900 text-red-300',
  COMPLETED: 'bg-purple-900 text-purple-300',
}
</script>
