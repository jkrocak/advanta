<template>
  <div class="flex items-center gap-3 px-4 py-2 border-b border-surface-border bg-surface">
    <input
      v-model="symbolInput"
      @keydown.enter="$emit('change-symbol', symbolInput.toUpperCase())"
      class="input w-28 text-xs py-1 font-mono"
      placeholder="BTCUSDT"
    />
    <div class="flex gap-1">
      <button v-for="tf in timeframes" :key="tf"
        @click="$emit('change-interval', tf)"
        class="px-2 py-0.5 text-xs rounded transition-colors"
        :class="interval === tf ? 'bg-primary text-white' : 'text-slate-400 hover:text-white'">
        {{ tf }}
      </button>
    </div>
    <div class="ml-auto flex items-center gap-2">
      <span v-if="price" class="font-mono text-sm font-semibold text-white">
        ${{ price?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
const props = defineProps<{ symbol: string; interval: string; price?: number | null }>()
const emit = defineEmits(['change-symbol', 'change-interval'])
const symbolInput = ref(props.symbol)
const timeframes = ['5m', '15m', '1h', '4h', '1d', '1w']
</script>
