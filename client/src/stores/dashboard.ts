import { defineStore } from 'pinia'
import { ref } from 'vue'
import { dashboardApi } from '../api'

export const useDashboardStore = defineStore('dashboard', () => {
  const summary = ref<any>(null)
  const loading = ref(false)

  async function fetchSummary() {
    loading.value = true
    try {
      const { data } = await dashboardApi.summary()
      summary.value = data
    } finally { loading.value = false }
  }

  return { summary, loading, fetchSummary }
})
