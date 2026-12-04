/**
 * Per-desk market-state tone (Phase A, item 4): a desk is 'up' when its strategy's open positions are in profit,
 * 'down' when they are at a loss, 'flat' when it holds nothing (or the P&L is zero / unknown). An indicator, not an
 * alarm: red can show on any day. Read only, from the portfolio payload the page already loads (pf.open).
 */
export type DeskTone = 'up' | 'down' | 'flat'

/** Below this (in dollars, i.e. under half a cent) the P&L counts as zero. */
export const DESK_TONE_EPS = 0.005

/** The tone for a strategy's open P&L. null / undefined / NaN / about zero -> 'flat'. */
export function deskTone(pnl: number | null | undefined, eps = DESK_TONE_EPS): DeskTone {
  if (pnl == null || !Number.isFinite(pnl) || Math.abs(pnl) < eps) return 'flat'
  return pnl > 0 ? 'up' : 'down'
}

interface OpenPos { strategyId?: string | null; unrealized?: number | null; unrealizedPct?: number | null; entry?: number | null; shares?: number | null }

/**
 * Each strategy's open P&L from pf.open: the sum of its positions' unrealized dollars. If none of a strategy's
 * positions carries a dollar figure, the sum of their unrealizedPct (as percent points) stands in, so only its sign
 * is used. Strategies with no open position are absent (their desk is 'flat').
 */
export function deskPnl(open: OpenPos[] | null | undefined): Record<string, number> {
  const usd: Record<string, number> = {}, pct: Record<string, number> = {}
  for (const p of open || []) {
    const id = p?.strategyId
    if (!id) continue
    if (Number.isFinite(p.unrealized)) usd[id] = (usd[id] ?? 0) + (p.unrealized as number)
    else if (Number.isFinite(p.unrealizedPct)) pct[id] = (pct[id] ?? 0) + (p.unrealizedPct as number) * 100
  }
  for (const id of Object.keys(pct)) if (!(id in usd)) usd[id] = pct[id]
  return usd
}

/**
 * v5 desk health (Jeremy, Dec 4: the underglow = how the strategy is doing on its CURRENT open trades): each strategy's
 * net open P&L as a fraction of what it has in them (sum of unrealized dollars / sum of entry x shares). Where a
 * position has no dollar or cost figure, the mean of its positions' unrealizedPct stands in. Strategies with nothing
 * open are absent. Read only, from the same pf.open the page already loads.
 */
export function deskHealth(open: OpenPos[] | null | undefined): Record<string, number> {
  const usd: Record<string, number> = {}, cost: Record<string, number> = {}, pct: Record<string, number[]> = {}
  for (const p of open || []) {
    const id = p?.strategyId
    if (!id) continue
    const c = Number(p.entry) * Number(p.shares)
    if (Number.isFinite(p.unrealized) && Number.isFinite(c) && c > 0) { usd[id] = (usd[id] ?? 0) + (p.unrealized as number); cost[id] = (cost[id] ?? 0) + c }
    else if (Number.isFinite(p.unrealizedPct)) (pct[id] ??= []).push(p.unrealizedPct as number)
  }
  const out: Record<string, number> = {}
  for (const id of new Set([...Object.keys(usd), ...Object.keys(pct)])) {
    out[id] = cost[id] ? usd[id] / cost[id] : pct[id].reduce((a, b) => a + b, 0) / pct[id].length
  }
  return out
}

/**
 * The underglow for a desk's health: its tone (green up, red down, 'flat' with nothing open or about zero) and its
 * brightness, from `low` at a tiny move to `high` at `full` (3% of what it has in) or more; `none` with nothing open.
 * Steady: it changes only when the open P&L does.
 */
export const DESK_HEALTH = { eps: 0.0005, full: 0.03, low: 0.45, high: 1.3, none: 0.3 }
export function healthGlow(h: number | null | undefined): { tone: DeskTone; k: number } {
  if (h == null || !Number.isFinite(h)) return { tone: 'flat', k: DESK_HEALTH.none }
  if (Math.abs(h) < DESK_HEALTH.eps) return { tone: 'flat', k: DESK_HEALTH.low }
  const t = Math.min(1, Math.abs(h) / DESK_HEALTH.full)
  return { tone: h > 0 ? 'up' : 'down', k: DESK_HEALTH.low + (DESK_HEALTH.high - DESK_HEALTH.low) * t }
}
