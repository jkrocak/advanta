<template>
  <nav class="w-56 bg-surface flex flex-col border-r border-surface-border shrink-0">
    <div class="p-4 border-b border-surface-border">
      <h1 class="text-lg font-bold text-white">Advanta</h1>
      <p class="text-xs text-slate-400">AI Thesis Validator</p>
    </div>
    <div class="flex-1 p-3 space-y-1">
      <RouterLink v-for="item in navItems" :key="item.path" :to="item.path"
        class="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-300 hover:bg-surface-card hover:text-white transition-colors"
        :class="{ 'bg-surface-card text-white': isActive(item.path) }">
        <span class="text-lg">{{ item.icon }}</span>
        {{ item.label }}
      </RouterLink>
    </div>
    <div class="p-3 border-t border-surface-border">
      <div class="text-xs text-slate-500 mb-1">{{ authStore.user?.username }}</div>
      <button @click="handleLogout" class="text-xs text-slate-400 hover:text-white transition-colors">Sign out</button>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const navItems = [
  { path: '/', label: 'Dashboard', icon: '📊' },
  { path: '/theses', label: 'Theses', icon: '🔬' },
  { path: '/theses/new', label: 'New Thesis', icon: '✏️' },
  { path: '/paper', label: 'Paper Trading', icon: '📋' },
  { path: '/real-trades', label: 'Real Trades', icon: '💰' },
  { path: '/memory', label: 'Market Memory', icon: '🧠' },
]

function isActive(path: string) {
  if (path === '/') return route.path === '/'
  return route.path.startsWith(path)
}

async function handleLogout() {
  await authStore.logout()
  router.push('/login')
}
</script>
