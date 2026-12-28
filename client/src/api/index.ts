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
  /** last n daily closes for many stocks in one call (display only) */
  sparks: (symbols: string[], n = 30) => api.get<Record<string, number[]>>('/lquid/sparks', { params: { symbols: symbols.join(','), n } }),
  stock: (symbol: string, days?: number) => api.get(`/lquid/stocks/${encodeURIComponent(symbol)}`, days ? { params: { days } } : undefined),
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
  /** Order Blocks / Flow view (read-only, GET only) */
  flowOverview: () => api.get('/lquid/flow/overview'),
  flowStock: (symbol: string) => api.get(`/lquid/flow/stock/${encodeURIComponent(symbol)}`),
  journal: (limit = 60, before?: string) => api.get(`/lquid/journal?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ''}`),
  journalDay: (date: string) => api.get(`/lquid/journal/${encodeURIComponent(date)}`),
  halving: () => api.get('/lquid/halving'), // Bitcoin halving-cycle tracker (watch only)
  // Crypto view: manual holdings, watch only (no orders or strategies)
  crypto: () => api.get('/lquid/crypto'),
  cryptoAdd: (b: any) => api.post('/lquid/crypto/holdings', b),
  cryptoUpdate: (id: string, b: any) => api.patch(`/lquid/crypto/holdings/${encodeURIComponent(id)}`, b),
  cryptoDelete: (id: string) => api.delete(`/lquid/crypto/holdings/${encodeURIComponent(id)}`),
  // Skeptic pre-trade check: log and kill switch (docs/SKEPTIC.md)
  skeptic: () => api.get('/lquid/skeptic'),
  skepticPreview: () => api.get('/lquid/skeptic/preview'),
  skepticMode: (mode: string) => api.post('/lquid/skeptic/mode', { mode }),
  // Strategy variants roll-up under the skeptic: read only (docs/STRATEGY-VARIANTS.md)
  variants: () => api.get('/lquid/variants'),
  // Skipped buys: what they would have done, read only (LQ-6, docs/SKIPPED-BUYS.md)
  skippedBuys: () => api.get('/lquid/skipped-buys'),
  // Liquidity check: readings and shadow verdicts against results, read only, plus its off / shadow switch (LQ-18, docs/LIQUIDITY-CHECK.md)
  liquidity: () => api.get('/lquid/liquidity'),
  liquidityMode: (mode: string) => api.post('/lquid/liquidity/mode', { mode }),
  // Strategy and sector weights (docs/strategy-weighting.md)
  weights: () => api.get('/lquid/weights'),
  lifecycle: () => api.get('/lquid/lifecycle'), // strategy tiers + bench stats (docs/strategy-lifecycle.md)
  hi52Intraday: () => api.get('/lquid/hi52-intraday?limit=1'), // HI52 intraday shadow switch + row count (docs/HI52-INTRADAY-SPEC.md)
  hi52Shadow: (limit = 20) => api.get(`/lquid/hi52-intraday?limit=${limit}`), // the latest HI52 shadow rows (examples)
  lifecycleBench: (limit = 300) => api.get(`/lquid/lifecycle/bench?limit=${limit}`), // recent bench trades (examples)
  session: (days = 30) => api.get(`/lquid/session?days=${days}`), // session_model day log (read-only)
  alabChannel: (limit = 120) => api.get(`/lquid/alab-channel?limit=${limit}`), // alab_channel@1.0.0: the ladder, cycles and log (read-only)
  labFirstLook: (days = 7) => api.get(`/lquid/lab/first-look?days=${days}`),
  // Pattern scan: read-only research output (docs/PATTERN-SCAN.md)
  patternRuns: () => api.get('/lquid/patterns/runs'),
  patternScan: (date = 'latest') => api.get(`/lquid/patterns/${encodeURIComponent(date)}`),
}
