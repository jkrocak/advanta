<template>
  <div class="space-y-4">
    <RouterLink to="/stocks" class="text-sm muted hover:text-lq-text">← All stocks</RouterLink>
    <StockRead v-if="a" :a="a" :headline="store.headline" />
    <div v-else class="card muted">{{ err || 'Loading…' }}</div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import StockRead from '../components/StockRead.vue'

const route = useRoute()
const store = useLquidStore()
if (!store.status) store.loadStatus().catch(() => {})
const a = ref<any>(null)
const err = ref('')
watch(
  () => route.params.symbol,
  async (s) => {
    a.value = null
    err.value = ''
    try {
      a.value = (await lquidApi.stock(String(s))).data
    } catch (e: any) {
      err.value = e?.response?.data?.message || 'Could not load this stock.'
    }
  },
  { immediate: true },
)
</script>
