<template>
  <header class="h-14 bg-surface border-b border-surface-border flex items-center px-6 gap-4 shrink-0">
    <div class="flex-1" />
    <div v-if="livePrice" class="flex items-center gap-2 text-sm">
      <span class="text-slate-400">BTC</span>
      <span class="font-mono font-semibold text-white">${{ livePrice.toLocaleString() }}</span>
    </div>
    <div class="w-2 h-2 rounded-full" :class="marketStore.isConnected ? 'bg-bullish' : 'bg-slate-500'" :title="marketStore.isConnected ? 'Connected' : 'Disconnected'" />
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useMarketDataStore } from '../../stores/marketData'

const marketStore = useMarketDataStore()
const livePrice = computed(() => marketStore.livePrice)
</script>
