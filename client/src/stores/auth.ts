import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi, userApi } from '../api'
import type { User } from '../types'

export const useAuthStore = defineStore('auth', () => {
  const accessToken = ref<string | null>(localStorage.getItem('accessToken'))
  const refreshToken = ref<string | null>(localStorage.getItem('refreshToken'))
  const userId = ref<string | null>(localStorage.getItem('userId'))
  const user = ref<User | null>(null)

  const isAuthenticated = computed(() => !!accessToken.value)

  async function login(email: string, password: string) {
    const { data } = await authApi.login({ email, password })
    setTokens(data.accessToken, data.refreshToken, data.user.id)
    user.value = data.user
    return data
  }

  async function register(email: string, username: string, password: string) {
    const { data } = await authApi.register({ email, username, password })
    setTokens(data.accessToken, data.refreshToken, data.user.id)
    user.value = data.user
    return data
  }

  async function refresh() {
    if (!refreshToken.value || !userId.value) throw new Error('No refresh token')
    const { data } = await authApi.refresh({ userId: userId.value, refreshToken: refreshToken.value })
    accessToken.value = data.accessToken
    if (data.refreshToken) {
      refreshToken.value = data.refreshToken
      localStorage.setItem('refreshToken', data.refreshToken)
    }
    localStorage.setItem('accessToken', data.accessToken)
  }

  async function logout() {
    try { await authApi.logout() } catch {}
    clearTokens()
  }

  async function fetchMe() {
    const { data } = await userApi.me()
    user.value = data
  }

  function setTokens(access: string, refresh: string, uid: string) {
    accessToken.value = access
    refreshToken.value = refresh
    userId.value = uid
    localStorage.setItem('accessToken', access)
    localStorage.setItem('refreshToken', refresh)
    localStorage.setItem('userId', uid)
  }

  function clearTokens() {
    accessToken.value = null
    refreshToken.value = null
    userId.value = null
    user.value = null
    localStorage.removeItem('accessToken')
    localStorage.removeItem('refreshToken')
    localStorage.removeItem('userId')
  }

  return { accessToken, refreshToken, userId, user, isAuthenticated, login, register, refresh, logout, fetchMe, clearSession: clearTokens }
})
