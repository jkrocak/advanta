<template>
  <div class="max-w-2xl mx-auto space-y-6">
    <h1 class="text-xl font-bold text-white">New Thesis</h1>
    <div class="card space-y-4">
      <div>
        <label class="text-sm text-slate-400 block mb-1">Title</label>
        <input v-model="form.title" class="input w-full" placeholder="e.g. BTC Bear Flag Breakdown" />
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="text-sm text-slate-400 block mb-1">Symbol</label>
          <input v-model="form.symbol" class="input w-full font-mono" placeholder="BTCUSDT" />
        </div>
        <div>
          <label class="text-sm text-slate-400 block mb-1">Timeframe</label>
          <select v-model="form.timeframe" class="input w-full">
            <option v-for="tf in ['5m','15m','1h','4h','1d','1w']" :key="tf" :value="tf">{{ tf }}</option>
          </select>
        </div>
      </div>
      <div>
        <label class="text-sm text-slate-400 block mb-1">Bias</label>
        <div class="flex gap-2">
          <button v-for="b in ['BULLISH','NEUTRAL','BEARISH']" :key="b"
            @click="form.marketBias = b"
            class="flex-1 py-1.5 text-sm rounded-lg transition-colors"
            :class="form.marketBias === b ? biasColor(b) : 'bg-surface text-slate-400'">
            {{ b }}
          </button>
        </div>
      </div>
      <div>
        <label class="text-sm text-slate-400 block mb-1">Your Thesis</label>
        <textarea v-model="form.originalPrompt" rows="5" class="input w-full resize-none"
          placeholder="Describe what you think is happening in the market. Be specific about the pattern, timeframe, and what you expect to happen..." />
      </div>
      <p v-if="error" class="text-red-400 text-sm">{{ error }}</p>
      <BaseButton @click="handleCreate" :loading="loading" class="w-full">Create &amp; Analyze Thesis</BaseButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useThesisStore } from '../stores/thesis'
import BaseButton from '../components/ui/BaseButton.vue'

const router = useRouter()
const thesisStore = useThesisStore()
const loading = ref(false)
const error = ref('')
const form = reactive({ title: '', originalPrompt: '', symbol: 'BTCUSDT', timeframe: '1h', marketBias: 'NEUTRAL' })

function biasColor(b: string) {
  return ({ BULLISH: 'bg-bullish text-white', NEUTRAL: 'bg-slate-600 text-white', BEARISH: 'bg-bearish text-white' } as Record<string, string>)[b]
}

async function handleCreate() {
  if (!form.title || !form.originalPrompt) { error.value = 'Title and thesis are required'; return }
  loading.value = true; error.value = ''
  try {
    const thesis = await thesisStore.create(form)
    router.push(`/theses/${thesis._id}`)
  } catch (e: any) {
    error.value = e.response?.data?.message || 'Failed to create thesis'
  } finally { loading.value = false }
}
</script>
