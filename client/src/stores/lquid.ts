import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { lquidApi } from '../api'

export const useLquidStore = defineStore('lquid', () => {
  const status = ref<any>(null)
  const compare = ref<any[] | null>(null)
  const strategies = computed<any[]>(() => status.value?.strategies || [])
  const headline = computed(() => status.value?.headline)
  async function loadStatus() {
    status.value = (await lquidApi.status()).data
  }
  async function loadCompare() {
    compare.value = (await lquidApi.compare()).data
  }
  return { status, compare, strategies, headline, loadStatus, loadCompare }
})
