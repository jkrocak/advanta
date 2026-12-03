import axios from 'axios'
import { useAuthStore } from '../stores/auth'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
})

api.interceptors.request.use((config) => {
  const authStore = useAuthStore()
  if (authStore.accessToken) {
    config.headers.Authorization = `Bearer ${authStore.accessToken}`
  }
  return config
})

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config
    const isAuthCall = String(original?.url || '').startsWith('/auth/')
    if (error.response?.status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true
      try {
        const authStore = useAuthStore()
        await authStore.refresh()
        original.headers.Authorization = `Bearer ${authStore.accessToken}`
        return api(original)
      } catch {
        // refresh failed: end the session locally (no further API calls)
        useAuthStore().clearSession()
      }
    }
    return Promise.reject(error)
  }
)

export default api
