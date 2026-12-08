/**
 * Desk leader crown on the Live floor (display only): the strategy desk doing best on its CURRENT open paper trades,
 * from the same desk health the underglow uses (net open P&L / cost, `deskHealth` in lib/floor/deskTone.ts). A crown
 * is shown only when the leader is actually up (at least DESK_HEALTH.eps, 0.05%) and has an open trade; when every
 * desk is flat or down there is no crown. Ties go to the strategy id that sorts first, so it never flickers. Pure.
 */
export interface LeaderDesk { strategyId: string; name: string; open?: number }
export interface Leader { id: string; name: string; pct: number; title: string; key: string }

export const LEADER_EPS = 0.0005

export function leaderOf(health: Record<string, number> | null | undefined, desks: LeaderDesk[] | null | undefined): Leader | null {
  if (!health || !Array.isArray(desks)) return null
  const rows = desks
    .filter((d) => d && (d.open ?? 0) > 0 && Number.isFinite(health[d.strategyId]))
    .map((d) => ({ d, h: health[d.strategyId] }))
    .sort((a, b) => b.h - a.h || (a.d.strategyId < b.d.strategyId ? -1 : a.d.strategyId > b.d.strategyId ? 1 : 0))
  const top = rows[0]
  if (!top || top.h < LEADER_EPS) return null
  const p = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`
  const n = top.d.open ?? 0
  const runner = rows[1] ? ` · next: ${rows[1].d.name} ${p(rows[1].h)}` : ''
  return {
    id: top.d.strategyId, name: top.d.name, pct: top.h,
    title: `Desk leader (paper): ${top.d.name} ${p(top.h)} on ${n} open ${n === 1 ? 'trade' : 'trades'}${runner}`,
    key: `${top.d.strategyId}|${p(top.h)}`,
  }
}
