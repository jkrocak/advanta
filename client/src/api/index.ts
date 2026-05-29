import api from './axios'
import type { Thesis, Message, OHLCV, Overlay, PaperTrade, ActualBuy, ScratchpadNote, DcaPlan, Alert } from '../types'

export const authApi = {
  register: (data: { email: string; username: string; password: string }) => api.post('/auth/register', data),
  login: (data: { email: string; password: string }) => api.post('/auth/login', data),
  refresh: (data: { userId: string; refreshToken: string }) => api.post('/auth/refresh', data),
  logout: () => api.post('/auth/logout'),
}

export const userApi = {
  me: () => api.get('/users/me'),
  update: (data: any) => api.patch('/users/me', data),
}

export const thesisApi = {
  list: (state?: string) => api.get<Thesis[]>('/thesis', { params: state ? { state } : {} }),
  create: (data: any) => api.post<Thesis>('/thesis', data),
  get: (id: string) => api.get<Thesis>(`/thesis/${id}`),
  update: (id: string, data: any) => api.patch<Thesis>(`/thesis/${id}`, data),
  transition: (id: string, newState: string, reason?: string) => api.post(`/thesis/${id}/transition`, { newState, reason }),
  delete: (id: string) => api.delete(`/thesis/${id}`),
}

export const chatApi = {
  history: (thesisId: string) => api.get<Message[]>(`/chat/thesis/${thesisId}/messages`),
}

export const marketApi = {
  candles: (symbol: string, interval: string, limit = 500, startTime?: number) =>
    api.get<OHLCV[]>('/market/candles', { params: { symbol, interval, limit, startTime } }),
  ticker: (symbol: string) => api.get(`/market/ticker`, { params: { symbol } }),
  symbols: (search?: string) => api.get<string[]>('/market/symbols', { params: search ? { search } : {} }),
}

export const overlayApi = {
  list: (thesisId: string) => api.get<Overlay[]>(`/overlays/thesis/${thesisId}`),
  create: (data: any) => api.post<Overlay>('/overlays', data),
  toggle: (id: string) => api.patch(`/overlays/${id}/toggle`),
  delete: (id: string) => api.delete(`/overlays/${id}`),
}

export const paperApi = {
  account: () => api.get('/paper/account'),
  buy: (data: any) => api.post('/paper/buy', data),
  sell: (data: any) => api.post('/paper/sell', data),
  trades: (thesisId?: string) => api.get<PaperTrade[]>('/paper/trades', { params: thesisId ? { thesisId } : {} }),
}

export const realTradesApi = {
  list: (thesisId?: string) => api.get<ActualBuy[]>('/real-trades', { params: thesisId ? { thesisId } : {} }),
  create: (data: any) => api.post<ActualBuy>('/real-trades', data),
  delete: (id: string) => api.delete(`/real-trades/${id}`),
}

export const scratchpadApi = {
  list: (thesisId: string) => api.get<ScratchpadNote[]>(`/scratchpad/thesis/${thesisId}`),
  create: (data: any) => api.post<ScratchpadNote>('/scratchpad', data),
  update: (id: string, data: any) => api.patch(`/scratchpad/${id}`, data),
  delete: (id: string) => api.delete(`/scratchpad/${id}`),
}

export const dcaApi = {
  create: (data: any) => api.post<DcaPlan>('/dca', data),
  listByThesis: (thesisId: string) => api.get<DcaPlan[]>(`/dca/thesis/${thesisId}`),
  markExecuted: (id: string, data: any) => api.patch(`/dca/${id}/mark-executed`, data),
  adapt: (id: string, currentPrice: number) => api.patch(`/dca/${id}/adapt`, { currentPrice }),
}

export const alertsApi = {
  list: () => api.get<Alert[]>('/alerts'),
  create: (data: any) => api.post<Alert>('/alerts', data),
  delete: (id: string) => api.delete(`/alerts/${id}`),
  reset: (id: string) => api.patch(`/alerts/${id}/reset`),
}

export const dashboardApi = {
  summary: () => api.get('/dashboard/summary'),
}
