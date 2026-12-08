/**
 * "At the open" queue chip on the Live header (display only): the paper orders already placed and waiting
 * for the morning open fill (pending trades), shown as a small stack of tickets in each desk's colour with
 * a count. The hover names every order by desk. Reads the trade items the page already derives. Pure; changes nothing.
 */
export interface QueueTrade { symbol: string; strategyId: string; short: string; pending?: boolean }
export interface QueueDesk { id: string; short: string; symbols: string[] }
export interface OpenQueue { has: boolean; n: number; desks: QueueDesk[]; tickets: string[]; text: string; label: string; title: string; key: string }

/** When a pending paper order fills: daily desks at the next open, intraday ladder desks (`_1h`, `_4h`) at their next bar. */
export function fillWhen(strategyId: string | null | undefined): string {
  const m = /_(1h|4h)$/.exec(String(strategyId ?? ''))
  return m ? `next ${m[1]} bar` : 'at the open'
}

const EMPTY: OpenQueue = { has: false, n: 0, desks: [], tickets: [], text: '', label: '', title: '', key: '' }
/** Most tickets drawn in the stack (the count shows the rest). */
export const QUEUE_TICKETS = 5

export function openQueueOf(trades: QueueTrade[] | null | undefined): OpenQueue {
  const pend = (Array.isArray(trades) ? trades : []).filter((t) => t && t.pending && t.symbol)
  if (!pend.length) return EMPTY
  const by = new Map<string, QueueDesk>()
  for (const t of pend) {
    const d = by.get(t.strategyId) ?? { id: t.strategyId, short: t.short || t.strategyId, symbols: [] }
    if (!d.symbols.includes(t.symbol)) d.symbols.push(t.symbol)
    by.set(t.strategyId, d)
  }
  const desks = [...by.values()].map((d) => ({ ...d, symbols: [...d.symbols].sort() })).sort((a, b) => b.symbols.length - a.symbols.length || a.id.localeCompare(b.id))
  const n = pend.length
  // one ticket per order, desk by desk (largest desk first), capped
  const tickets = desks.flatMap((d) => d.symbols.map(() => d.id)).slice(0, QUEUE_TICKETS)
  const whens = [...new Set(desks.map((d) => fillWhen(d.id)))]
  const label = whens.length === 1 ? whens[0] : 'pending'
  const title = [
    whens.length === 1 && whens[0] === 'at the open'
      ? `At the open (paper): ${n} order${n === 1 ? '' : 's'} waiting for the morning fill`
      : `Pending (paper): ${n} order${n === 1 ? '' : 's'} waiting to fill`,
    ...desks.map((d) => `${d.short}: ${d.symbols.join(', ')}${whens.length > 1 || whens[0] !== 'at the open' ? ` (${fillWhen(d.id)})` : ''}`),
    'Daily desks fill at the open price, intraday desks at their next bar; the shared caps may skip some. Display only.',
  ].join('\n')
  return { has: true, n, desks, tickets, text: `${n} ${label}`, label, title, key: `${n}-${desks.map((d) => `${d.id}${d.symbols.length}`).join('.')}` }
}
