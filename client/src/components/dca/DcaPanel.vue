<template>
  <div class="space-y-4">
    <!-- Create Plan Form (shown if no active plan) -->
    <div v-if="!activePlan" class="card">
      <h3 class="text-sm font-semibold text-white mb-3">Create DCA Plan</h3>
      <div class="space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400">Total Budget ($)</label>
            <input v-model.number="form.totalBudget" type="number" class="input w-full text-sm mt-1" placeholder="5000" />
          </div>
          <div>
            <label class="text-xs text-slate-400">Target Zone Low ($)</label>
            <input v-model.number="form.targetZoneLow" type="number" class="input w-full text-sm mt-1" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400">Target Zone High ($)</label>
            <input v-model.number="form.targetZoneHigh" type="number" class="input w-full text-sm mt-1" />
          </div>
          <div>
            <label class="text-xs text-slate-400">Start Date</label>
            <input v-model="form.startDate" type="date" class="input w-full text-sm mt-1" />
          </div>
        </div>
        <div>
          <label class="text-xs text-slate-400">End Date</label>
          <input v-model="form.endDate" type="date" class="input w-full text-sm mt-1" />
        </div>
        <BaseButton size="sm" @click="createPlan" :loading="creating" class="w-full">Create Plan</BaseButton>
      </div>
    </div>

    <!-- Active Plan -->
    <div v-if="activePlan" class="space-y-3">
      <div class="card">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-sm font-semibold text-white">DCA Plan</h3>
          <span class="text-xs px-2 py-0.5 rounded-full" :class="activePlan.status === 'ACTIVE' ? 'bg-green-900 text-green-300' : 'bg-slate-700 text-slate-300'">
            {{ activePlan.status }}
          </span>
        </div>
        <div class="grid grid-cols-3 gap-3 text-xs mb-3">
          <div><span class="text-slate-400">Budget</span><br /><span class="font-mono text-white">${{ activePlan.totalBudget.toLocaleString() }}</span></div>
          <div><span class="text-slate-400">Zone Low</span><br /><span class="font-mono text-white">${{ activePlan.targetZoneLow.toLocaleString() }}</span></div>
          <div><span class="text-slate-400">Zone High</span><br /><span class="font-mono text-white">${{ activePlan.targetZoneHigh.toLocaleString() }}</span></div>
        </div>
        <div class="flex gap-2">
          <BaseButton size="sm" variant="secondary" @click="adaptPlan" :loading="adapting" class="flex-1">
            Adapt to Current Price
          </BaseButton>
        </div>
      </div>

      <!-- Schedule -->
      <div class="space-y-1.5">
        <h4 class="text-xs font-semibold text-slate-400 uppercase tracking-wide">Schedule</h4>
        <div v-for="(entry, i) in activePlan.schedule" :key="i"
          class="flex items-center justify-between text-xs p-2 rounded-lg"
          :class="entry.executed ? 'bg-green-950/30' : 'bg-surface'">
          <div>
            <span class="text-slate-400">{{ entry.date }}</span>
            <span class="font-mono text-white ml-2">${{ entry.plannedAmountUsd.toFixed(0) }}</span>
            <span v-if="entry.executed && entry.actualAmountUsd" class="text-green-400 ml-1">(actual: ${{ entry.actualAmountUsd }})</span>
          </div>
          <button v-if="!entry.executed"
            @click="markExecuted(i)"
            class="text-primary hover:text-white transition-colors">Mark Done</button>
          <span v-else class="text-green-400">✓</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, reactive } from 'vue'
import { dcaApi } from '../../api'
import { useMarketDataStore } from '../../stores/marketData'
import type { DcaPlan } from '../../types'
import BaseButton from '../ui/BaseButton.vue'

const props = defineProps<{ thesisId: string }>()
const plans = ref<DcaPlan[]>([])
const creating = ref(false)
const adapting = ref(false)
const marketStore = useMarketDataStore()

const form = reactive({
  totalBudget: null as number | null,
  targetZoneLow: null as number | null,
  targetZoneHigh: null as number | null,
  startDate: new Date().toISOString().split('T')[0],
  endDate: '',
})

const activePlan = computed(() => plans.value.find(p => p.status === 'ACTIVE') ?? plans.value[0] ?? null)

async function load() {
  const { data } = await dcaApi.listByThesis(props.thesisId)
  plans.value = data
}

async function createPlan() {
  if (!form.totalBudget || !form.targetZoneLow || !form.targetZoneHigh || !form.endDate) return
  creating.value = true
  try {
    await dcaApi.create({ ...form, thesisId: props.thesisId, adaptive: true })
    await load()
  } finally { creating.value = false }
}

async function adaptPlan() {
  if (!activePlan.value || !marketStore.livePrice) return
  adapting.value = true
  try {
    await dcaApi.adapt(activePlan.value._id, marketStore.livePrice)
    await load()
  } finally { adapting.value = false }
}

async function markExecuted(scheduleIndex: number) {
  if (!activePlan.value) return
  const entry = activePlan.value.schedule[scheduleIndex]
  await dcaApi.markExecuted(activePlan.value._id, { scheduleIndex, amountUsd: entry.plannedAmountUsd })
  await load()
}

onMounted(load)
</script>
