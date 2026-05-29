<template>
  <div class="max-w-2xl mx-auto space-y-4">
    <h1 class="text-xl font-bold text-white">Global Market Memory</h1>
    <p class="text-sm text-slate-400">Persistent observations that inform all thesis analyses.</p>
    <div class="card">
      <GlobalMemoryPanel />
    </div>
  </div>
</template>

<script setup lang="ts">
import GlobalMemoryPanel from '../components/memory/GlobalMemoryPanel.vue'
</script>
