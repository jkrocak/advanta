/**
 * "Race" chip on the Live header (display only): the paper portfolio's return since its start against the
 * S&P 500 (SPY) and Nasdaq-100 (QQQ) closes over the same days, drawn as three runners on a short track.
 * Reads `pf.returnPct` and `pf.benchmarks` from the portfolio payload the page already loads. Pure; changes nothing.
 */
export interface RaceRunner { key: string; label: string; short: string; ret: number; x: number; lead: boolean; self: boolean }
export interface Race { has: boolean; runners: RaceRunner[]; leads: boolean; gapPp: number; vs: string; text: string; title: string; key: string }

const NAMES: Record<string, [string, string]> = { SPY: ['S&P 500', 'S&P'], QQQ: ['Nasdaq-100', 'NDX'] }
const fin = (n: unknown): n is number => typeof n === 'number' && isFinite(n)
const sp = (v: number, d = 2) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(d)}%`
const pp = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)} pp`
const day = (d?: string) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '')

const EMPTY: Race = { has: false, runners: [], leads: false, gapPp: 0, vs: '', text: '', title: '', key: '' }

export function raceOf(pf: { returnPct?: number | null; startedOn?: string; benchmarks?: { symbol: string; returnPct: number; from?: string; to?: string }[] } | null | undefined): Race {
  if (!pf || !fin(pf.returnPct)) return EMPTY
  const bench = (pf.benchmarks ?? []).filter((b) => b && NAMES[b.symbol] && fin(b.returnPct))
  if (!bench.length) return EMPTY
  const raw = [
    { key: 'LQ', label: 'lquid (paper)', short: 'LQ', ret: pf.returnPct, self: true },
    ...bench.map((b) => ({ key: b.symbol, label: NAMES[b.symbol][0], short: NAMES[b.symbol][1], ret: b.returnPct, self: false })),
  ]
  const lo = Math.min(...raw.map((r) => r.ret)), hi = Math.max(...raw.map((r) => r.ret))
  const span = hi - lo
  const best = Math.max(...raw.map((r) => r.ret))
  const runners: RaceRunner[] = raw.map((r) => ({ ...r, x: span < 1e-9 ? 50 : 8 + ((r.ret - lo) / span) * 84, lead: Math.abs(r.ret - best) < 1e-12 }))
  const me = runners[0]
  const rival = runners.slice(1).reduce((a, b) => (b.ret > a.ret ? b : a))
  const gap = me.ret - rival.ret
  const leads = gap >= 0
  const vs = rival.short
  const text = `${leads ? 'Ahead of' : 'Behind'} ${vs} ${pp(gap)}`
  const from = bench[0].from ?? pf.startedOn, to = bench[0].to
  const title = [
    `Race since the start${from ? ` (${day(from)}${to ? ` to ${day(to)}` : ''})` : ''}: paper portfolio vs index closes`,
    ...[...runners].sort((a, b) => b.ret - a.ret).map((r, i) => `${i + 1}. ${r.label} ${sp(r.ret)}`),
    `${leads ? 'Leading' : 'Trailing'} the best index (${rival.label}) by ${pp(gap).replace(/^[+−]/, '')}. Display only.`,
  ].join('\n')
  return { has: true, runners, leads, gapPp: gap * 100, vs, text, title, key: `${leads ? 'L' : 'T'}-${rival.key}` }
}
