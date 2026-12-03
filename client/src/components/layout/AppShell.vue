<template>
  <div class="min-h-screen bg-lq-deep">
    <header class="sticky top-0 z-20 border-b border-lq-line bg-lq-deep/90 backdrop-blur">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 sm:gap-x-6 sm:px-5 sm:py-3">
        <RouterLink to="/" class="flex items-center gap-2">
          <LquidMark class="h-7 w-7" />
          <span class="text-lg font-semibold tracking-tight">lquid</span>
        </RouterLink>
        <nav class="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap text-sm sm:order-none sm:mx-0 sm:w-auto">
          <RouterLink v-for="n in nav" :key="n.to" :to="n.to" class="rounded-lg px-3 py-1.5 text-lq-muted hover:text-lq-text" active-class="!text-lq-text bg-white/5" :exact="n.to === '/'">{{ n.label }}</RouterLink>
        </nav>
        <div class="ml-auto flex items-center gap-4 text-xs">
          <span v-if="mkt" class="hidden md:inline muted">
            SPY {{ num(mkt.close) }}
            <span :class="mkt.uptrend ? 'up' : 'down'">{{ mkt.uptrend ? 'above' : 'below' }} 200d</span>
            · {{ mkt.date }}
          </span>
          <span v-if="acct" class="hidden sm:inline">
            {{ acct.short }} <b>{{ usd(acct.equity, 0) }}</b>&nbsp;
            <span :class="acct.returnPct >= 0 ? 'up' : 'down'">{{ pct(acct.returnPct, 2, true) }}</span>
          </span>
          <span class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">PAPER</span>
          <button class="muted hover:text-lq-text" @click="logout">Sign out</button>
        </div>
      </div>
    </header>
    <main class="mx-auto max-w-7xl px-3 py-5 sm:px-5 sm:py-6">
      <RouterView />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import LquidMark from '../LquidMark.vue'
import { useAuthStore } from '../../stores/auth'
import { useLquidStore } from '../../stores/lquid'
import { usd, num, pct } from '../../format'

const nav = [
  { to: '/', label: 'Overview' },
  { to: '/stocks', label: 'Stocks' },
  { to: '/strategy', label: 'Strategies' },
  { to: '/paper', label: 'Paper trading' },
]
const store = useLquidStore()
const auth = useAuthStore()
const router = useRouter()
const mkt = computed(() => store.status?.market)
const acct = computed(() => store.compare?.find((r: any) => r.id === store.headline && r.equity != null))
onMounted(() => {
  store.loadStatus().catch(() => {})
  store.loadCompare().catch(() => {})
})
async function logout() {
  await auth.logout()
  router.push('/login')
}
</script>
