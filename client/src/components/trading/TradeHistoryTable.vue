<template>
  <div>
    <h3 class="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">Paper Trades</h3>
    <div v-if="!trades.length" class="text-slate-500 text-sm text-center py-8">No trades yet</div>
    <div v-else class="space-y-2">
      <div v-for="trade in trades" :key="trade._id"
        class="flex items-center justify-between text-xs p-2 rounded-lg bg-surface">
        <div class="flex items-center gap-2">
          <span :class="trade.side === 'BUY' ? 'text-bullish' : 'text-bearish'" class="font-semibold">{{ trade.side }}</span>
          <span class="font-mono text-white">{{ trade.symbol }}</span>
          <span class="text-slate-400">{{ trade.quantity.toFixed(6) }} @ ${{ trade.price.toFixed(2) }}</span>
        </div>
        <div class="text-right">
          <div class="font-mono text-white">${{ trade.amountUsd.toFixed(2) }}</div>
          <div v-if="trade.pnl" :class="trade.pnl >= 0 ? 'text-bullish' : 'text-bearish'" class="font-mono">
            {{ trade.pnl >= 0 ? '+' : '' }}{{ trade.pnl.toFixed(2) }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { usePaperTradingStore } from '../../stores/paperTrading'

const props = defineProps<{ thesisId?: string }>()
const store = usePaperTradingStore()
const { trades } = storeToRefs(store)
onMounted(() => store.fetchTrades(props.thesisId))
</script>
