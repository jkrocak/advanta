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

interface OpenPos { strategyId?: string | null; unrealized?: number | null; unrealizedPct?: number | null }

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
