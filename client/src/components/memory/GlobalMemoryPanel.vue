<template>
  <div class="space-y-3">
    <div class="flex gap-2">
      <select v-model="form.type" class="input text-xs flex-shrink-0 w-40">
        <option value="MARKET_OBSERVATION">Market Observation</option>
        <option value="BTC_CYCLE">BTC Cycle</option>
        <option value="MACRO_LESSON">Macro Lesson</option>
        <option value="VOLATILITY_LESSON">Volatility Lesson</option>
      </select>
      <input v-model="form.content" @keydown.enter="addEntry" placeholder="Add a market observation..." class="input text-xs flex-1" />
      <BaseButton size="sm" @click="addEntry" :loading="adding">Add</BaseButton>
    </div>

    <div class="space-y-1.5 max-h-64 overflow-y-auto">
      <div v-if="!entries.length" class="text-center py-6 text-slate-500 text-xs">
        No global memory yet. Add observations that apply across all your theses.
      </div>
      <div v-for="entry in entries" :key="entry._id"
        class="flex items-start justify-between gap-2 p-2 rounded-lg bg-surface text-xs group">
        <div>
          <span class="text-xs font-semibold uppercase tracking-wide" :class="typeColor(entry.type)">
            {{ entry.type.replace(/_/g, ' ') }}
          </span>
          <p class="text-slate-300 mt-0.5">{{ entry.content }}</p>
        </div>
        <button @click="removeEntry(entry._id)"
          class="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all shrink-0">✕</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import api from '../../api/axios'
import BaseButton from '../ui/BaseButton.vue'

const entries = ref<any[]>([])
const adding = ref(false)
const form = reactive({ type: 'MARKET_OBSERVATION', content: '' })

async function load() {
  const { data } = await api.get('/global-memory')
  entries.value = data
}

async function addEntry() {
  if (!form.content.trim()) return
  adding.value = true
  try {
    await api.post('/global-memory', { ...form })
    form.content = ''
    await load()
  } finally { adding.value = false }
}

async function removeEntry(id: string) {
  await api.delete(`/global-memory/${id}`)
  await load()
}

function typeColor(type: string) {
  return {
    MARKET_OBSERVATION: 'text-blue-400',
    BTC_CYCLE: 'text-orange-400',
    MACRO_LESSON: 'text-purple-400',
    VOLATILITY_LESSON: 'text-yellow-400',
  }[type] || 'text-slate-400'
}

onMounted(load)
</script>
