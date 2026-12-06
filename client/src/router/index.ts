import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('../views/LoginView.vue'), meta: { public: true } },
    { path: '/register', component: () => import('../views/RegisterView.vue'), meta: { public: true } },
    { path: '/', component: () => import('../views/LiveView.vue'), meta: { bare: true } }, // the dashboard (Live Floor merged in, t2359u)
    { path: '/stocks', component: () => import('../views/StocksView.vue') },
    { path: '/stocks/:symbol', component: () => import('../views/StockView.vue') },
    { path: '/strategy', component: () => import('../views/StrategyView.vue') },
    { path: '/trades', component: () => import('../views/TradesView.vue') },
    { path: '/live', redirect: (to) => ({ path: '/', query: to.query }) },
    { path: '/lab', component: () => import('../views/LabView.vue') },
    { path: '/journal', component: () => import('../views/JournalView.vue') },
    { path: '/paper', component: () => import('../views/PaperView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to) => {
  const authStore = useAuthStore()
  if (!to.meta.public && !authStore.isAuthenticated) return '/login'
  if (to.meta.public && authStore.isAuthenticated) return '/'
})

export default router
