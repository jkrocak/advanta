<template>
  <div class="min-h-screen bg-slate-950">
    <AppShell v-if="authStore.isAuthenticated" />
    <RouterView v-else />
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useAuthStore } from './stores/auth'
import AppShell from './components/layout/AppShell.vue'

const authStore = useAuthStore()
onMounted(async () => {
  if (authStore.isAuthenticated) {
    await authStore.fetchMe().catch(() => authStore.logout())
  }
})
</script>
