<template>
  <div class="card hover:border-primary/50 cursor-pointer transition-all" @click="$router.push(`/theses/${thesis._id}`)">
    <div class="flex items-start justify-between mb-2">
      <h3 class="font-semibold text-white truncate flex-1">{{ thesis.title }}</h3>
      <ThesisStatusBadge :state="thesis.currentState" class="ml-2 shrink-0" />
    </div>
    <p class="text-sm text-slate-400 line-clamp-2 mb-3">{{ thesis.originalPrompt }}</p>
    <div class="flex items-center gap-3 text-xs text-slate-500">
      <span class="font-mono">{{ thesis.symbol }}</span>
      <span>{{ thesis.timeframe }}</span>
      <span :class="thesis.marketBias === 'BULLISH' ? 'text-bullish' : thesis.marketBias === 'BEARISH' ? 'text-bearish' : 'text-slate-400'">
        {{ thesis.marketBias }}
      </span>
      <span class="ml-auto">{{ new Date(thesis.createdAt).toLocaleDateString() }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Thesis } from '../../types'
import ThesisStatusBadge from './ThesisStatusBadge.vue'
defineProps<{ thesis: Thesis }>()
</script>
