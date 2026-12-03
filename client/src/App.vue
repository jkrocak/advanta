<template>
  <div class="min-h-screen bg-lq-deep">
    <AppShell v-if="authStore.isAuthenticated" />
    <RouterView v-else-if="route.meta.public" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from './stores/auth'
import AppShell from './components/layout/AppShell.vue'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
// if the session ends while on a private page, go to sign-in
watch(
  () => authStore.isAuthenticated,
  (ok) => {
    if (!ok && !route.meta.public) router.push('/login')
  },
)
onMounted(async () => {
  if (authStore.isAuthenticated) {
    await authStore.fetchMe().catch(() => {})
  }
})
</script>
