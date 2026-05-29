<template>
  <div class="space-y-6">
    <h1 class="text-xl font-bold text-white">Paper Trading</h1>
    <div v-if="store.account" class="grid grid-cols-3 gap-4">
      <StatCard label="Balance" :value="`$${store.account.paperBalance?.toFixed(2)}`" />
      <StatCard label="Total P&L" :value="`$${store.account.totalPnl?.toFixed(2)}`" :positive="store.account.totalPnl >= 0" />
      <StatCard label="Trades" :value="store.account.tradeCount" />
    </div>
    <div class="card">
      <h2 class="text-sm font-semibold text-white mb-4">Quick Trade</h2>
      <div class="max-w-sm">
        <PaperTradeForm symbol="BTCUSDT" />
      </div>
    </div>
    <div class="card">
      <h2 class="text-sm font-semibold text-white mb-4">All Trades</h2>
      <TradeHistoryTable />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { usePaperTradingStore } from '../stores/paperTrading'
import PaperTradeForm from '../components/trading/PaperTradeForm.vue'
import TradeHistoryTable from '../components/trading/TradeHistoryTable.vue'
import StatCard from '../components/ui/StatCard.vue'

const store = usePaperTradingStore()
onMounted(() => store.fetchAccount())
</script>
