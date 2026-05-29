<template>
  <div v-if="thesis" class="flex flex-col h-[calc(100vh-8rem)] gap-4">
    <!-- Header -->
    <div class="flex items-center gap-3 shrink-0">
      <RouterLink to="/theses" class="text-slate-400 hover:text-white text-sm">← Back</RouterLink>
      <h1 class="text-lg font-bold text-white flex-1 truncate">{{ thesis.title }}</h1>
      <ThesisStatusBadge :state="thesis.currentState" />
      <select @change="onStateChange" :value="thesis.currentState"
        class="input text-xs py-1 ml-2">
        <option v-for="s in availableTransitions" :key="s" :value="s">→ {{ s }}</option>
      </select>
    </div>

    <!-- Main workspace -->
    <div class="flex gap-4 flex-1 min-h-0">
      <!-- Left: Chart -->
      <div class="flex-1 min-w-0 flex flex-col gap-3">
        <div class="flex-1 min-h-0">
          <ChartContainer :symbol="thesis.symbol" :interval="thesis.timeframe" :thesis-id="thesis._id" />
        </div>

        <!-- Indicator panel -->
        <IndicatorPanel :symbol="thesis.symbol" :interval="thesis.timeframe" class="shrink-0" />

        <!-- Paper Trade panel -->
        <div class="card shrink-0">
          <h3 class="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">Paper Trade</h3>
          <PaperTradeForm :symbol="thesis.symbol" :thesis-id="thesis._id" />
        </div>
      </div>

      <!-- Right: Tabbed panel -->
      <div class="w-96 flex flex-col min-h-0">
        <div class="flex border-b border-surface-border mb-3 shrink-0">
          <button v-for="tab in tabs" :key="tab"
            @click="activeTab = tab"
            class="px-3 py-2 text-xs font-medium transition-colors border-b-2"
            :class="activeTab === tab ? 'border-primary text-white' : 'border-transparent text-slate-400 hover:text-white'">
            {{ tab }}
          </button>
        </div>
        <div class="flex-1 overflow-y-auto min-h-0">
          <ChatWindow v-show="activeTab === 'Chat'" :thesis-id="thesis._id" class="h-full" />
          <ScratchpadPanel v-show="activeTab === 'Notes'" class="h-full" />
          <AlertsPanel v-show="activeTab === 'Alerts'" :symbol="thesis.symbol" :thesis-id="thesis._id" />
          <DcaPanel v-show="activeTab === 'DCA'" :thesis-id="thesis._id" />
          <OverlayPanel v-show="activeTab === 'Overlays'" />
          <ThesisTimeline v-show="activeTab === 'Timeline'" :thesis="thesis" />
          <TradeHistoryTable v-show="activeTab === 'Trades'" :thesis-id="thesis._id" />
        </div>
      </div>
    </div>
  </div>
  <div v-else-if="loading" class="text-slate-400 text-sm">Loading thesis...</div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import IndicatorPanel from '../components/chart/IndicatorPanel.vue'
import AlertsPanel from '../components/alerts/AlertsPanel.vue'
import DcaPanel from '../components/dca/DcaPanel.vue'
import OverlayPanel from '../components/chart/OverlayPanel.vue'
import { useRoute } from 'vue-router'
import { useThesisStore } from '../stores/thesis'
import { useChatStore } from '../stores/chat'
import { useScratchpadStore } from '../stores/scratchpad'
import { useChatSocket } from '../composables/useWebSocket'
import ChartContainer from '../components/chart/ChartContainer.vue'
import ChatWindow from '../components/chat/ChatWindow.vue'
import ScratchpadPanel from '../components/scratchpad/ScratchpadPanel.vue'
import ThesisStatusBadge from '../components/thesis/ThesisStatusBadge.vue'
import ThesisTimeline from '../components/thesis/ThesisTimeline.vue'
import PaperTradeForm from '../components/trading/PaperTradeForm.vue'
import TradeHistoryTable from '../components/trading/TradeHistoryTable.vue'
import type { ThesisState } from '../types'

const route = useRoute()
const thesisStore = useThesisStore()
const chatStore = useChatStore()
const scratchpadStore = useScratchpadStore()

const thesis = computed(() => thesisStore.currentThesis)
const loading = ref(false)
const activeTab = ref('Chat')
const tabs = ['Chat', 'Notes', 'Alerts', 'DCA', 'Overlays', 'Timeline', 'Trades']

const TRANSITIONS: Record<ThesisState, ThesisState[]> = {
  FORMING: ['ACTIVE', 'INVALIDATED'],
  ACTIVE: ['WATCHING_ENTRY', 'INVALIDATED'],
  WATCHING_ENTRY: ['IN_POSITION', 'ACTIVE', 'INVALIDATED'],
  IN_POSITION: ['WATCHING_EXIT', 'INVALIDATED'],
  WATCHING_EXIT: ['COMPLETED', 'INVALIDATED', 'IN_POSITION'],
  INVALIDATED: [],
  COMPLETED: [],
}

const availableTransitions = computed(() => thesis.value ? TRANSITIONS[thesis.value.currentState] || [] : [])


async function onStateChange(event: Event) {
  const target = event.target as HTMLSelectElement
  if (!thesis.value || !target.value) return
  await thesisStore.transition(thesis.value._id, target.value as ThesisState)
}

function setupChatSocket() {
  const socket = useChatSocket()
  socket.on('chat:token', (data: { token: string }) => {
    chatStore.appendToken(data.token)
  })
}

onMounted(async () => {
  loading.value = true
  const id = route.params.id as string
  await Promise.all([
    thesisStore.fetchOne(id),
    chatStore.loadHistory(id),
    scratchpadStore.fetchByThesis(id),
  ])
  loading.value = false
  setupChatSocket()
})
</script>
