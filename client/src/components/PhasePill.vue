<template>
  <span class="pill capitalize" :class="phaseColor[phase] || phaseColor.uncertain">{{ phase }}</span>
</template>

<script setup lang="ts">
import { phaseColor } from '../format'
defineProps<{ phase: string }>()
</script>
