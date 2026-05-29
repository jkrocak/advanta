<template>
  <button
    :disabled="disabled || loading"
    class="inline-flex items-center gap-2 transition-colors font-medium rounded-lg px-4 py-2 disabled:opacity-50"
    :class="[variantClass, sizeClass]"
    v-bind="$attrs">
    <span v-if="loading" class="animate-spin">⟳</span>
    <slot />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = withDefaults(defineProps<{ variant?: 'primary' | 'secondary' | 'danger'; size?: 'sm' | 'md'; loading?: boolean; disabled?: boolean }>(),
  { variant: 'primary', size: 'md' })

const variantClass = computed(() => ({
  primary: 'bg-primary hover:bg-primary-dark text-white',
  secondary: 'bg-surface-card hover:bg-surface-border text-slate-200',
  danger: 'bg-red-600 hover:bg-red-700 text-white',
}[props.variant]))

const sizeClass = computed(() => ({ sm: 'text-xs px-3 py-1.5', md: 'text-sm px-4 py-2' }[props.size]))
</script>
