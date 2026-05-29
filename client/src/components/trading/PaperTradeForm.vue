<template>
  <div class="space-y-3">
    <div class="flex gap-2">
      <button @click="side = 'BUY'" class="flex-1 py-1.5 text-sm rounded-lg transition-colors"
        :class="side === 'BUY' ? 'bg-bullish text-white' : 'bg-surface text-slate-400'">Buy</button>
      <button @click="side = 'SELL'" class="flex-1 py-1.5 text-sm rounded-lg transition-colors"
        :class="side === 'SELL' ? 'bg-bearish text-white' : 'bg-surface text-slate-400'">Sell</button>
    </div>
    <div v-if="account" class="text-xs text-slate-400">
      Balance: <span class="text-white font-mono">${{ account.paperBalance?.toFixed(2) }}</span>
    </div>
    <input v-model.number="amount" type="number" placeholder="Amount (USD)" class="input w-full text-sm" />
    <input v-model.number="price" type="number" :placeholder="`Price (current: $${currentPrice?.toFixed(2) ?? '—'})`" class="input w-full text-sm" />
    <textarea v-model="notes" placeholder="Notes (optional)" rows="2" class="input w-full text-sm resize-none" />
    <BaseButton @click="handleSubmit" :loading="loading" class="w-full"
      :class="side === 'BUY' ? '!bg-bullish hover:!bg-green-600' : '!bg-bearish hover:!bg-red-600'">
      {{ side === 'BUY' ? 'Paper Buy' : 'Paper Sell' }}
    </BaseButton>
    <p v-if="error" class="text-xs text-red-400">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { usePaperTradingStore } from '../../stores/paperTrading'
import { useMarketDataStore } from '../../stores/marketData'
import BaseButton from '../ui/BaseButton.vue'

const props = defineProps<{ symbol: string; thesisId?: string }>()
const emit = defineEmits(['traded'])
const store = usePaperTradingStore()
const marketStore = useMarketDataStore()

const side = ref<'BUY' | 'SELL'>('BUY')
const amount = ref<number | null>(null)
const price = ref<number | null>(null)
const notes = ref('')
const loading = ref(false)
const error = ref<string | null>(null)

const currentPrice = computed(() => marketStore.livePrice)
const account = computed(() => store.account)

onMounted(() => store.fetchAccount())

async function handleSubmit() {
  if (!amount.value || !price.value) { error.value = 'Amount and price required'; return }
  loading.value = true; error.value = null
  try {
    const p = price.value || marketStore.livePrice
    if (side.value === 'BUY') {
      await store.buy({ symbol: props.symbol, amountUsd: amount.value, price: p, thesisId: props.thesisId, notes: notes.value })
    } else {
      const qty = amount.value / (p || 1)
      await store.sell({ symbol: props.symbol, quantity: qty, price: p, thesisId: props.thesisId })
    }
    amount.value = null; notes.value = ''
    emit('traded')
  } catch (e: any) {
    error.value = e.response?.data?.message || e.message
  } finally { loading.value = false }
}
</script>
