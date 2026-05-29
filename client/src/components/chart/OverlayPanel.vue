<template>
  <div class="space-y-2">
    <div v-if="!overlaysStore.overlays.length" class="text-center py-6 text-slate-500 text-sm">
      No overlays yet. Claude will add them during thesis analysis.
    </div>
    <div v-for="overlay in overlaysStore.overlays" :key="overlay._id"
      class="flex items-center justify-between p-2 rounded-lg bg-surface text-xs">
      <div class="flex items-center gap-2">
        <div class="w-3 h-3 rounded-full shrink-0" :style="{ backgroundColor: overlay.style.color }" />
        <div>
          <span class="text-white font-medium">{{ overlay.type.replace('_', ' ') }}</span>
          <span v-if="overlay.label" class="text-slate-400 ml-1">— {{ overlay.label }}</span>
          <span class="text-slate-500 ml-1">({{ overlay.timeframe }})</span>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button @click="overlaysStore.toggle(overlay._id)"
          class="px-2 py-0.5 rounded text-xs transition-colors"
          :class="overlay.isActive ? 'bg-primary/20 text-primary' : 'bg-surface-border text-slate-500'">
          {{ overlay.isActive ? 'On' : 'Off' }}
        </button>
        <button @click="overlaysStore.remove(overlay._id)" class="text-red-400 hover:text-red-300">✕</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useOverlaysStore } from '../../stores/overlays'
const overlaysStore = useOverlaysStore()
</script>
