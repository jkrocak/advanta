<template>
  <RouterView v-if="route.meta.bare" />
  <div v-else class="min-h-screen bg-lq-deep">
    <header class="sticky top-0 z-20 border-b border-lq-line bg-lq-deep/90 backdrop-blur">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 sm:gap-x-6 sm:px-5 sm:py-3">
        <RouterLink to="/" class="flex items-center gap-2">
          <LquidMark class="h-7 w-7" />
          <span class="text-lg font-semibold tracking-tight">lquid</span>
        </RouterLink>
        <ViewSwitch />
        <nav class="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap text-sm sm:order-none sm:mx-0 sm:w-auto">
          <RouterLink v-for="n in navItems" :key="n.to" :to="n.to" class="rounded-lg px-3 py-1.5 text-lq-muted hover:text-lq-text" :class="{ '!text-lq-text bg-white/5': isOn(n) }" :data-testid="'nav-' + n.label.toLowerCase()">{{ n.label }}</RouterLink>
        </nav>
        <div class="ml-auto flex items-center gap-4 text-xs">
          <span v-if="mkt && !crypto" class="hidden md:inline muted">
            SPY {{ num(mkt.close) }}
            <span :class="mkt.uptrend ? 'up' : 'down'">{{ mkt.uptrend ? 'above' : 'below' }} 200d</span>
            · {{ mkt.date }}
          </span>
          <RouterLink v-if="pf?.ready && !crypto" to="/" class="hidden sm:inline" data-testid="hdr-equity">
            Portfolio <b>{{ usd(pf.equity, 0) }}</b>&nbsp;
            <span :class="pf.returnPct >= 0 ? 'up' : 'down'">{{ pct(pf.returnPct, 2, true) }}</span>
          </RouterLink>
          <span v-if="!crypto" class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">PAPER</span>
          <span v-else class="pill text-sky-200 bg-sky-500/10 ring-sky-400/30" title="Crypto is watch and manual holdings only. No trading.">WATCH</span>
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
import { useRoute, useRouter } from 'vue-router'
import LquidMark from '../LquidMark.vue'
import ViewSwitch from './ViewSwitch.vue'
import { useViewModeStore } from '../../stores/viewMode'
import { useAuthStore } from '../../stores/auth'
import { useLquidStore } from '../../stores/lquid'
import { usd, num, pct } from '../../format'

// Dec 14: three places. The floor; Strategies (every strategy, its trades and money); Market (stocks, patterns, journal).
const nav = [
  { to: '/', label: 'Floor', match: ['/'] },
  { to: '/strategy', label: 'Strategies', match: ['/strategy'] },
  { to: '/stocks', label: 'Market', match: ['/stocks', '/patterns', '/journal', '/flow'] },
]
const cryptoNav = [
  { to: '/crypto', label: 'Crypto', match: ['/crypto'] },
  { to: '/journal', label: 'Journal', match: ['/journal'] },
]
const isOn = (n: { to: string; match: string[] }) => n.match.some((m) => (m === '/' ? route.path === '/' : route.path === m || route.path.startsWith(m + '/')))
const vm = useViewModeStore()
const crypto = computed(() => vm.mode === 'crypto')
const navItems = computed(() => (crypto.value ? cryptoNav : nav))
const store = useLquidStore()
const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const mkt = computed(() => store.status?.market)
const pf = computed(() => store.portfolio)
onMounted(() => {
  store.loadStatus().catch(() => {})
  if (!store.portfolio) store.loadPortfolio().catch(() => {})
  if (!store.compare) store.loadCompare().catch(() => {})
})
async function logout() {
  await auth.logout()
  router.push('/login')
}
</script>
