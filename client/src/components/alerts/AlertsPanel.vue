<template>
  <div class="space-y-4">
    <!-- Create Alert Form -->
    <div class="card">
      <h3 class="text-sm font-semibold text-white mb-3">Add Watch Condition</h3>
      <div class="space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <select v-model="form.condition" class="input text-sm">
            <option value="PRICE_ABOVE">Price Above</option>
            <option value="PRICE_BELOW">Price Below</option>
            <option value="RSI_ABOVE">RSI Above</option>
            <option value="RSI_BELOW">RSI Below</option>
            <option value="WT_CROSS_UP">WT Cross Up</option>
            <option value="WT_CROSS_DOWN">WT Cross Down</option>
          </select>
          <input v-model.number="form.value" type="number" placeholder="Value" class="input text-sm" />
        </div>
        <input v-model="form.message" placeholder="Alert message (optional)" class="input w-full text-sm" />
        <BaseButton size="sm" @click="addAlert" :loading="adding" class="w-full">Add Alert</BaseButton>
      </div>
    </div>

    <!-- Alert List -->
    <div class="space-y-2">
      <div v-if="!alerts.length" class="text-center py-6 text-slate-500 text-sm">
        No alerts set. Add a watch condition above.
      </div>
      <div v-for="alert in alerts" :key="alert._id"
        class="flex items-center justify-between p-3 rounded-lg border text-sm"
        :class="alert.triggered ? 'bg-green-950/40 border-green-800/40' : 'bg-surface border-surface-border'">
        <div>
          <span class="font-mono font-semibold" :class="alert.triggered ? 'text-green-400' : 'text-white'">
            {{ alert.condition.replace('_', ' ') }}
          </span>
          <span class="text-slate-400 ml-2">{{ alert.value }}</span>
          <p v-if="alert.message" class="text-xs text-slate-500 mt-0.5">{{ alert.message }}</p>
          <p v-if="alert.triggered && alert.triggeredAt" class="text-xs text-green-500 mt-0.5">
            Triggered {{ new Date(alert.triggeredAt).toLocaleString() }}
          </p>
        </div>
        <div class="flex gap-2">
          <button v-if="alert.triggered" @click="resetAlert(alert._id)" class="text-xs text-slate-400 hover:text-white">Reset</button>
          <button @click="deleteAlert(alert._id)" class="text-xs text-red-400 hover:text-red-300">Remove</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, reactive } from 'vue'
import { alertsApi } from '../../api'
import type { Alert } from '../../types'
import BaseButton from '../ui/BaseButton.vue'

const props = defineProps<{ symbol: string; thesisId?: string }>()
const alerts = ref<Alert[]>([])
const adding = ref(false)
const form = reactive({ condition: 'PRICE_BELOW', value: null as number | null, message: '' })

async function load() {
  const { data } = await alertsApi.list()
  alerts.value = props.thesisId ? data.filter(a => a.thesisId === props.thesisId || !a.thesisId) : data
}

async function addAlert() {
  if (!form.value) return
  adding.value = true
  try {
    await alertsApi.create({ ...form, symbol: props.symbol, thesisId: props.thesisId })
    form.value = null; form.message = ''
    await load()
  } finally { adding.value = false }
}

async function deleteAlert(id: string) {
  await alertsApi.delete(id)
  await load()
}

async function resetAlert(id: string) {
  await alertsApi.reset(id)
  await load()
}

onMounted(load)
</script>
