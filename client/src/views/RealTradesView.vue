<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold text-white">Real Trade Journal</h1>
      <BaseButton size="sm" @click="showModal = true">+ Add Trade</BaseButton>
    </div>

    <div class="card">
      <div v-if="!trades.length" class="text-center py-12 text-slate-500 text-sm">
        Log your real trades here to compare against your paper trading thesis
      </div>
      <div v-else class="space-y-2">
        <div v-for="t in trades" :key="t._id" class="flex items-center justify-between p-3 rounded-lg bg-surface text-sm">
          <div>
            <span class="font-mono font-semibold text-white">{{ t.symbol }}</span>
            <span class="text-slate-400 ml-2">{{ t.date }}</span>
          </div>
          <div class="text-right">
            <div class="font-mono text-white">${{ t.amountUsd.toFixed(2) }}</div>
            <div class="text-xs text-slate-400">@ ${{ t.price.toFixed(2) }}</div>
          </div>
          <button @click="removeReal(t._id)" class="text-red-400 hover:text-red-300 text-xs ml-4">Remove</button>
        </div>
      </div>
    </div>

    <BaseModal v-model="showModal">
      <h2 class="text-lg font-bold text-white mb-4">Log Real Trade</h2>
      <form @submit.prevent="handleAdd" class="space-y-3">
        <input v-model="form.symbol" class="input w-full font-mono" placeholder="Symbol (e.g. BTCUSDT)" required />
        <input v-model="form.date" type="date" class="input w-full" required />
        <input v-model.number="form.price" type="number" class="input w-full" placeholder="Price (USD)" required />
        <input v-model.number="form.amountUsd" type="number" class="input w-full" placeholder="Amount (USD)" required />
        <textarea v-model="form.notes" class="input w-full resize-none" rows="2" placeholder="Notes" />
        <BaseButton type="submit" :loading="adding" class="w-full">Add Trade</BaseButton>
      </form>
    </BaseModal>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, reactive } from 'vue'
import { realTradesApi } from '../api'
import type { ActualBuy } from '../types'
import BaseButton from '../components/ui/BaseButton.vue'
import BaseModal from '../components/ui/BaseModal.vue'

const trades = ref<ActualBuy[]>([])
const showModal = ref(false)
const adding = ref(false)
const form = reactive<{ symbol: string; date: string; price: number | null; amountUsd: number | null; notes: string }>({
  symbol: 'BTCUSDT', date: '', price: null, amountUsd: null, notes: ''
})

async function load() { const { data } = await realTradesApi.list(); trades.value = data }
async function removeReal(id: string) { await realTradesApi.delete(id); await load() }
async function handleAdd() {
  adding.value = true
  try { await realTradesApi.create(form); showModal.value = false; await load() }
  finally { adding.value = false }
}
onMounted(load)
</script>
