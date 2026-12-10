/**
 * "Form guide" chip on the Live header (display only, CC-31): the last closed paper trades of the shared
 * portfolio as win/loss pips, newest on the right, like a sports form table, plus the won-lost count and the
 * current streak. Reads `pf.closed` (newest first, from the portfolio payload the page already loads).
 * Win = realized P&L above zero, loss = below zero, even = zero. Pure; changes nothing and judges no strategy.
 */
export type FormTone = 'w' | 'l' | 'e'
export interface FormPip { key: string; tone: FormTone; symbol: string }
export interface Form { has: boolean; pips: FormPip[]; won: number; lost: number; streak: { tone: FormTone; n: number }; hot: boolean; text: string; title: string; key: string }

interface ClosedRow { _id?: unknown; symbol?: string; sleeveName?: string; strategyId?: string; exitDate?: string; pnl?: number | null; r?: number | null; exitReason?: string | null }

export const FORM_PIPS = 5
const HOT_STREAK = 3
const fin = (n: unknown): n is number => typeof n === 'number' && isFinite(n)
const usd = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`
const rr = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}R`
const day = (d?: string) => (d ? new Date(d.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '')
const toneOf = (pnl: number): FormTone => (pnl > 0 ? 'w' : pnl < 0 ? 'l' : 'e')
const WORD: Record<FormTone, [string, string]> = { w: ['win', 'wins'], l: ['loss', 'losses'], e: ['even', 'even'] }

const EMPTY: Form = { has: false, pips: [], won: 0, lost: 0, streak: { tone: 'e', n: 0 }, hot: false, text: '', title: '', key: '' }

export function formOf(pf: { closed?: ClosedRow[] | null; closedTotal?: number | null } | null | undefined): Form {
  const rows = (pf?.closed ?? []).filter((c) => c && fin(c.pnl))
  if (!rows.length) return EMPTY
  // newest first; same exit day breaks by symbol so the order never flickers between polls
  const sorted = [...rows].sort((a, b) => String(b.exitDate ?? '').localeCompare(String(a.exitDate ?? '')) || String(a.symbol ?? '').localeCompare(String(b.symbol ?? '')))
  const won = sorted.filter((c) => (c.pnl as number) > 0).length
  const lost = sorted.filter((c) => (c.pnl as number) < 0).length
  const net = sorted.reduce((a, c) => a + (c.pnl as number), 0)
  const first = toneOf(sorted[0].pnl as number)
  let n = 0
  for (const c of sorted) { if (toneOf(c.pnl as number) !== first) break; n++ }
  const recent = sorted.slice(0, FORM_PIPS).reverse() // oldest of the five on the left, newest on the right
  const pips: FormPip[] = recent.map((c, i) => ({ key: `${String(c._id ?? c.symbol ?? i)}`, tone: toneOf(c.pnl as number), symbol: String(c.symbol ?? '') }))
  const hot = first === 'w' && n >= HOT_STREAK
  const total = fin(pf?.closedTotal) ? (pf!.closedTotal as number) : sorted.length
  const scope = total > sorted.length ? `last ${sorted.length} of ${total}` : 'all'
  const line = (c: ClosedRow) => `${c.symbol} · ${c.sleeveName ?? c.strategyId ?? ''} · ${usd(c.pnl as number)}${fin(c.r) ? ` (${rr(c.r)})` : ''} · ${c.exitReason ? c.exitReason + ' exit' : 'closed'} ${day(c.exitDate)}`.replace(/\s+/g, ' ').trim()
  const title = [
    `Form guide (paper): last ${recent.length} closed trade${recent.length === 1 ? '' : 's'}, newest last`,
    ...recent.map(line),
    `Closed (${scope}): ${won} won, ${lost} lost, net ${usd(net)}. Streak: ${n} ${WORD[first][n === 1 ? 0 : 1]}.`,
    `A few trades say nothing about a strategy. Display only.`,
  ].join('\n')
  return { has: true, pips, won, lost, streak: { tone: first, n }, hot, text: `${won}–${lost}`, title, key: `${sorted.length}-${String(sorted[0]._id ?? sorted[0].symbol)}` }
}
