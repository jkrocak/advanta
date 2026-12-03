import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore } from './auth'

vi.mock('../api', () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
  },
  userApi: {
    me: vi.fn(),
  },
}))

import { authApi } from '../api'

const mockAuthResponse = (overrides = {}) => ({
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  user: { id: 'user-1', email: 'test@test.com', username: 'tester' },
  ...overrides,
})

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('isAuthenticated is false initially with no stored token', () => {
    const store = useAuthStore()
    expect(store.isAuthenticated).toBe(false)
  })

  it('login sets tokens and user', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ data: mockAuthResponse() } as any)

    const store = useAuthStore()
    await store.login('test@test.com', 'password')

    expect(store.isAuthenticated).toBe(true)
    expect(store.user?.username).toBe('tester')
    expect(localStorage.getItem('accessToken')).toBe('access-token')
  })

  it('logout clears tokens and user', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ data: mockAuthResponse() } as any)
    vi.mocked(authApi.logout).mockResolvedValue({} as any)

    const store = useAuthStore()
    await store.login('test@test.com', 'password')
    await store.logout()

    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
    expect(localStorage.getItem('accessToken')).toBeNull()
  })

  it('logout still clears the session when the API call fails (expired session)', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ data: mockAuthResponse() } as any)
    vi.mocked(authApi.logout).mockRejectedValue({ response: { status: 401 } })

    const store = useAuthStore()
    await store.login('test@test.com', 'password')
    await expect(store.logout()).resolves.toBeUndefined()

    expect(store.isAuthenticated).toBe(false)
    expect(localStorage.getItem('refreshToken')).toBeNull()
  })

  it('register sets tokens and user', async () => {
    vi.mocked(authApi.register).mockResolvedValue({ data: mockAuthResponse() } as any)

    const store = useAuthStore()
    await store.register('test@test.com', 'tester', 'password123')

    expect(store.isAuthenticated).toBe(true)
    expect(store.user?.email).toBe('test@test.com')
  })
})
