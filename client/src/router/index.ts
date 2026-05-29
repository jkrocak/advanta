import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('../views/LoginView.vue'), meta: { public: true } },
    { path: '/register', component: () => import('../views/RegisterView.vue'), meta: { public: true } },
    { path: '/', component: () => import('../views/DashboardView.vue') },
    { path: '/theses', component: () => import('../views/ThesisListView.vue') },
    { path: '/theses/new', component: () => import('../views/NewThesisView.vue') },
    { path: '/theses/:id', component: () => import('../views/ThesisDetailView.vue') },
    { path: '/paper', component: () => import('../views/PaperTradingView.vue') },
    { path: '/real-trades', component: () => import('../views/RealTradesView.vue') },
    { path: '/memory', component: () => import('../views/MemoryView.vue') },
  ],
})

router.beforeEach((to) => {
  const authStore = useAuthStore()
  if (!to.meta.public && !authStore.isAuthenticated) return '/login'
  if (to.meta.public && authStore.isAuthenticated) return '/'
})

export default router
