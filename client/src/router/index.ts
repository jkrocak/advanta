import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { homeFor, modeForPath, useViewModeStore } from '../stores/viewMode'
import { floorTarget } from '../lib/floorPanels'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('../views/LoginView.vue'), meta: { public: true } },
    { path: '/register', redirect: '/login' }, // sign-up is closed (Dec 13): accounts are made by the owner
    { path: '/', component: () => import('../views/LiveView.vue'), meta: { bare: true } }, // the dashboard (Live Floor merged in, t2359u)
    { path: '/stocks', component: () => import('../views/StocksView.vue') },
    { path: '/stocks/:symbol', component: () => import('../views/StockView.vue') },
    { path: '/strategy', component: () => import('../views/StrategyView.vue') },
    // Dec 14: Trades and Sleeves live inside the Strategies hub; the old addresses keep working
    { path: '/trades', redirect: (to) => ({ path: '/strategy', query: { ...to.query, sleeve: undefined, s: String(to.query.sleeve || 'all'), view: 'trades' } }) },
    { path: '/live', redirect: (to) => ({ path: '/', query: to.query }) },
    { path: '/lab', component: () => import('../views/LabView.vue') },
    { path: '/patterns', component: () => import('../views/PatternsView.vue') }, // pattern scan: research only (docs/PATTERN-SCAN.md)
    { path: '/journal', component: () => import('../views/JournalView.vue') },
    { path: '/flow', component: () => import('../views/FlowView.vue') }, // Order Blocks / Flow: read-only watch & learn (docs/FLOW-VIEW.md)
    { path: '/crypto', component: () => import('../views/CryptoView.vue') }, // watch + manual holdings only
    { path: '/paper', redirect: (to) => (to.query.s ? { path: '/strategy', query: { ...to.query, view: 'money' } } : { path: '/strategy', query: { s: 'all', view: 'trades', tab: 'sleeves' } }) },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to, from) => {
  const authStore = useAuthStore()
  if (!to.meta.public && !authStore.isAuthenticated) return '/login'
  if (to.meta.public && authStore.isAuthenticated) return '/'
  if (to.meta.public) return
  // on the floor, stock / Market / Strategies links open as a sheet over it (lib/floorPanels.ts)
  const fl = floorTarget(to, from)
  if (fl) return fl
  // Stocks / Crypto: the page you open sets the view (the Journal keeps the current one); a remembered Crypto view opens at /crypto
  const vm = useViewModeStore()
  const own = modeForPath(to.path)
  if (to.path === '/' && vm.mode === 'crypto') return homeFor('crypto')
  if (own && own !== vm.mode) vm.set(own)
})

export default router
