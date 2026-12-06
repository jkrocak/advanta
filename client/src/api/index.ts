import api from './axios'

export const authApi = {
  register: (data: { email: string; username: string; password: string }) => api.post('/auth/register', data),
  login: (data: { email: string; password: string }) => api.post('/auth/login', data),
  refresh: (data: { userId: string; refreshToken: string }) => api.post('/auth/refresh', data),
  logout: () => api.post('/auth/logout'),
}

export const userApi = {
  me: () => api.get('/users/me'),
}

export const lquidApi = {
  status: () => api.get('/lquid/status'),
  stocks: () => api.get('/lquid/stocks'),
  stock: (symbol: string) => api.get(`/lquid/stocks/${encodeURIComponent(symbol)}`),
  compare: () => api.get('/lquid/compare'),
  exposure: () => api.get('/lquid/exposure'),
  portfolio: () => api.get('/lquid/portfolio'),
  portfolioResume: () => api.post('/lquid/portfolio/resume'),
  health: () => api.get('/lquid/health'),
  provisional: () => api.get('/lquid/provisional'),
  intradayStatus: () => api.get('/lquid/intraday/status'),
  paper: (id: string, archive = false) => api.get(`/lquid/paper/${encodeURIComponent(id)}${archive ? '?archive=1' : ''}`),
  resume: (id: string) => api.post(`/lquid/paper/${encodeURIComponent(id)}/resume`),
  runDaily: () => api.post('/lquid/jobs/daily'),
  lab: () => api.get('/lquid/lab'),
  journal: (limit = 60, before?: string) => api.get(`/lquid/journal?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ''}`),
  journalDay: (date: string) => api.get(`/lquid/journal/${encodeURIComponent(date)}`),
  halving: () => api.get('/lquid/halving'), // Bitcoin halving-cycle tracker (watch only)
  labFirstLook: (days = 7) => api.get(`/lquid/lab/first-look?days=${days}`),
}
