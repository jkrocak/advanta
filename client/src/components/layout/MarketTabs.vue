<template>
  <nav v-if="!crypto && route.path !== '/'" class="flex flex-wrap items-center gap-1.5" aria-label="Market" data-testid="market-tabs">
    <span class="mr-1 text-xs font-semibold uppercase tracking-[.14em] text-lq-muted">Market</span>
    <RouterLink v-for="t in TABS" :key="t.to" :to="t.to" class="dx-chip !px-3 !py-1 !text-[13px]" :class="{ on: t.on(route.path) }" :data-testid="'mt-' + t.key">{{ t.label }}</RouterLink>
    <span class="ml-1 text-xs muted">{{ hint }}</span>
  </nav>
</template>

<script setup lang="ts">
/** Market section (Dec 14): the stock screener, each stock, the pattern scan and the market journal under one tab strip. */
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useViewModeStore } from '../../stores/viewMode'

const route = useRoute()
const vm = useViewModeStore()
const crypto = computed(() => vm.mode === 'crypto')
const TABS = [
  { key: 'stocks', to: '/stocks', label: 'Stocks', on: (p: string) => p.startsWith('/stocks') },
  { key: 'patterns', to: '/patterns', label: 'Patterns', on: (p: string) => p.startsWith('/patterns') },
  { key: 'journal', to: '/journal', label: 'Journal', on: (p: string) => p.startsWith('/journal') },
  { key: 'flow', to: '/flow', label: 'Flow', on: (p: string) => p.startsWith('/flow') },
]
const hint = computed(() => (route.path.startsWith('/patterns') ? 'shapes on monthly, weekly and daily bars · research only' : route.path.startsWith('/journal') ? 'the market around lquid, day by day · record only' : route.path.startsWith('/flow') ? 'order blocks and money flow today · read-only, no orders, no signals' : 'the 250 stocks lquid watches, closest to a signal first'))
</script>
