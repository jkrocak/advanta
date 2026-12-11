/**
 * Desk scoreboards (Dec 11): what each desk's monitor shows between its stocks, so the floor reads as traders at work.
 * Per desk: its state in words, open P&L, closed won–lost and net, a cumulative P&L line (closed trades, then today's
 * open), and its latest action in one line. Built only from the portfolio payload the page already loads (pf.open,
 * pf.closed, pf.events, pf.activity). Pure; presentation only, reads only.
 */
import type { DeskState } from './desks'

export type BoardTone = 'up' | 'down' | 'flat' | 'warn'
export interface DeskBoard {
  name: string
  state: string
  stateTone: BoardTone
  open: { n: number; pnl: number | null }
  closed: { n: number; won: number; lost: number; net: number }
  /** cumulative P&L, oldest first: each closed trade, then the open P&L now (empty under two points) */
  curve: number[]
  last: { text: string; tone: BoardTone; at: number } | null
}
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const money = (v: number) => `${v > 0.005 ? '+' : v < -0.005 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2, minimumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 })}`
const when = (v: unknown) => { const t = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v.length === 10 ? v + 'T21:00:00Z' : v) : NaN; return Number.isFinite(t) ? t : 0 }

export function deskBoards(desks: DeskState[], pf: any, deskOf: (strategyId: string) => string): Record<string, DeskBoard> {
  const out: Record<string, DeskBoard> = {}
  const of = (id: unknown) => (typeof id === 'string' && id ? deskOf(id) : '')
  for (const d of desks) {
    const id = d.strategyId
    const open = (pf?.open ?? []).filter((p: any) => of(p?.strategyId) === id)
    const pnl = open.reduce((a: number | null, p: any) => (fin(p?.unrealized) ? (a ?? 0) + p.unrealized : a), null as number | null)
    const closed = (pf?.closed ?? []).filter((c: any) => of(c?.strategyId ?? c?.sleeve) === id && fin(c?.pnl)).sort((a: any, b: any) => when(a.exitDate ?? a.exitAt) - when(b.exitDate ?? b.exitAt))
    const won = closed.filter((c: any) => c.pnl > 0).length, lost = closed.filter((c: any) => c.pnl < 0).length
    const net = closed.reduce((a: number, c: any) => a + c.pnl, 0)
    const curve: number[] = []
    let run = 0
    if (closed.length) curve.push(0)
    for (const c of closed) { run += c.pnl; curve.push(run) }
    if (pnl != null && (closed.length || open.length)) { if (!curve.length) curve.push(0); curve.push(run + pnl) }
    // the latest action: entries / exits / skips / vetoes / cancels today, else the last closed trade
    let last: DeskBoard['last'] = null
    for (const e of [...(pf?.events ?? []), ...(pf?.activity ?? [])]) {
      if (of(e?.sleeve ?? e?.strategyId) !== id) continue
      const at = when(e.at)
      if (last && at <= last.at) continue
      const sym = e.symbol ?? ''
      const memo = e.memo ? ` · ${String(e.memo).replace(/\s+/g, ' ').slice(0, 34)}` : ''
      if (e.kind === 'entry') last = { text: `Bought ${sym}${fin(e.price) ? ` @ ${e.price.toFixed(2)}` : ''}`, tone: 'up', at }
      else if (e.kind === 'exit') last = { text: `Sold ${sym}${fin(e.pnl) ? ` ${money(e.pnl)}` : ''}`, tone: fin(e.pnl) && e.pnl < 0 ? 'down' : 'flat', at }
      else if (e.kind === 'veto') last = { text: `News veto ${sym}${memo}`, tone: 'warn', at }
      else if (e.kind === 'skip') last = { text: `Skipped ${sym}${memo}`, tone: 'flat', at }
      else if (e.kind === 'cancel') last = { text: `Cancelled ${sym}${memo}`, tone: 'flat', at }
    }
    if (!last && closed.length) { const c = closed[closed.length - 1]; last = { text: `Closed ${c.symbol ?? ''} ${money(c.pnl)}${c.exitReason ? ` · ${c.exitReason}` : ''}`, tone: c.pnl < 0 ? 'down' : c.pnl > 0 ? 'up' : 'flat', at: when(c.exitDate ?? c.exitAt) } }
    const setups = d.candidates.filter((c) => c.status !== 'open').length
    const [state, stateTone]: [string, BoardTone] =
      d.status === 'error' ? ['Check failed', 'warn'] :
      d.status === 'disabled' ? ['Paused', 'warn'] :
      open.length ? [`In ${open.length} trade${open.length > 1 ? 's' : ''}`, pnl != null && pnl < 0 ? 'down' : 'up'] :
      setups ? [`Hunting · ${setups} setup${setups > 1 ? 's' : ''}`, 'flat'] : ['Watching', 'flat']
    out[id] = { name: d.long || d.name, state, stateTone, open: { n: open.length, pnl }, closed: { n: closed.length, won, lost, net }, curve: curve.length >= 2 ? curve : [], last }
  }
  return out
}

/** A stable key: the monitor repaints only when what it shows changes. */
export const boardKey = (b: DeskBoard | undefined) => (b ? [b.name, b.state, b.open.n, b.open.pnl?.toFixed(2), b.closed.n, b.closed.won, b.closed.lost, b.closed.net.toFixed(2), b.last?.text, b.curve.length].join('|') : '')
