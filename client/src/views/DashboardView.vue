<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold text-white">Dashboard</h1>
      <RouterLink to="/theses/new"><BaseButton size="sm">+ New Thesis</BaseButton></RouterLink>
    </div>

    <div v-if="dashStore.loading" class="text-slate-400 text-sm">Loading...</div>
    <template v-else-if="dashStore.summary">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Paper P&L" :value="`$${dashStore.summary.totalPaperPnl?.toFixed(2)}`"
          :positive="dashStore.summary.totalPaperPnl >= 0" />
        <StatCard label="Paper Balance" :value="`$${dashStore.summary.paperBalance?.toLocaleString()}`" />
        <StatCard label="Active Theses" :value="dashStore.summary.activeThesisCount" />
        <StatCard label="Completed" :value="dashStore.summary.completedThesisCount" />
        <StatCard label="Win Rate" :value="`${dashStore.summary.winRate?.toFixed(1)}%`" :positive="dashStore.summary.winRate > 50" />
        <StatCard label="Avg Return" :value="`$${dashStore.summary.avgReturn?.toFixed(2)}`" :positive="dashStore.summary.avgReturn >= 0" />
      </div>

      <div>
        <h2 class="text-sm font-semibold text-slate-400 uppercase tracking-wide mb-3">Recent Theses</h2>
        <div class="space-y-3">
          <ThesisCard v-for="t in dashStore.summary.recentTheses" :key="t._id" :thesis="t" />
          <p v-if="!dashStore.summary.recentTheses?.length" class="text-slate-500 text-sm">
            No theses yet. <RouterLink to="/theses/new" class="text-primary hover:underline">Create your first thesis →</RouterLink>
          </p>
        </div>
      </div>

      <div>
        <h2 class="text-sm font-semibold text-slate-400 uppercase tracking-wide mb-3">Global Market Memory</h2>
        <GlobalMemoryPanel />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useDashboardStore } from '../stores/dashboard'
import ThesisCard from '../components/thesis/ThesisCard.vue'
import BaseButton from '../components/ui/BaseButton.vue'
import StatCard from '../components/ui/StatCard.vue'
import GlobalMemoryPanel from '../components/memory/GlobalMemoryPanel.vue'

const dashStore = useDashboardStore()
onMounted(() => dashStore.fetchSummary())
</script>
