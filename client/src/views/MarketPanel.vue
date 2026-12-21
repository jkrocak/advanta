<template>
  <div class="space-y-4" data-testid="market-panel">
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="mp-back" data-testid="panel-close" @click="emit('close')">← Floor</button>
      <h1 class="text-2xl font-semibold">Market</h1>
      <nav class="ml-1 flex flex-wrap gap-1.5" aria-label="Market">
        <RouterLink v-for="t in TABS" :key="t.k" :to="{ path: '/', query: panelQuery(route.query, 'market', { mt: t.k }) }" class="dx-chip !px-3 !py-1 !text-[13px]" :class="{ on: tab === t.k && !sym }" :data-testid="'mt-' + t.k">{{ t.label }}</RouterLink>
      </nav>
    </div>
    <StockView v-if="sym" :symbol="sym" />
    <PatternsView v-else-if="tab === 'patterns'" />
    <JournalView v-else-if="tab === 'journal'" />
    <FlowView v-else-if="tab === 'flow'" in-panel />
    <StocksView v-else />
  </div>
</template>

<script setup lang="ts">
/** Market as a sheet over the floor (Dec 14): Stocks, a stock, Patterns, Journal and Flow, without leaving the floor (?panel=market&mt=&sym=). */
import { computed, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { panelQuery } from '../lib/floorPanels'
const StocksView = defineAsyncComponent(() => import('./StocksView.vue'))
const StockView = defineAsyncComponent(() => import('./StockView.vue'))
const PatternsView = defineAsyncComponent(() => import('./PatternsView.vue'))
const JournalView = defineAsyncComponent(() => import('./JournalView.vue'))
const FlowView = defineAsyncComponent(() => import('./FlowView.vue'))

const emit = defineEmits<{ (e: 'close'): void }>()
const route = useRoute()
const TABS = [{ k: 'stocks', label: 'Stocks' }, { k: 'patterns', label: 'Patterns' }, { k: 'journal', label: 'Journal' }, { k: 'flow', label: 'Flow' }]
const tab = computed(() => String(route.query.mt || 'stocks'))
const sym = computed(() => (route.query.sym ? String(route.query.sym).toUpperCase() : ''))
</script>

<style scoped>
.mp-back { font-size: 13px; padding: 4px 12px; border-radius: 99px; border: 1px solid #1C3324; color: #C9D6CD; }
.mp-back:hover, .mp-back:focus-visible { border-color: #1FA64E; color: #EDF5EF; outline: none; }
</style>
