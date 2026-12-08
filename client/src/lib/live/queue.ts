/**
 * "At the open" queue chip on the Live header (display only): the paper orders already placed and waiting
 * for the morning open fill (pending trades), shown as a small stack of tickets in each desk's colour with
 * a count. The hover names every order by desk. Reads the trade items the page already derives. Pure; changes nothing.
 */
export interface QueueTrade { symbol: string; strategyId: string; short: string; pending?: boolean }
export interface QueueDesk { id: string; short: string; symbols: string[] }
export interface OpenQueue { has: boolean; n: number; desks: QueueDesk[]; tickets: string[]; text: string; title: string; key: string }

const EMPTY: OpenQueue = { has: false, n: 0, desks: [], tickets: [], text: '', title: '', key: '' }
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
  const title = [
    `At the open (paper): ${n} order${n === 1 ? '' : 's'} waiting for the morning fill`,
    ...desks.map((d) => `${d.short}: ${d.symbols.join(', ')}`),
    'They fill at the open price; the shared caps may skip some. Display only.',
  ].join('\n')
  return { has: true, n, desks, tickets, text: `${n} at the open`, title, key: `${n}-${desks.map((d) => `${d.id}${d.symbols.length}`).join('.')}` }
}
