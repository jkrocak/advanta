/**
 * "Today" scorechip on the Live header (display only): counts of the latest session's paper events from the
 * portfolio payload (`pf.events`: entry / exit / skip / veto / cancel) and a hover text that names each one with its reason,
 * so a skipped signal (open risk cap, sleeve full ...) is visible without opening Portfolio details. Pure; reads only.
 */
export interface TallyEvent { kind: string; symbol?: string; sleeveName?: string; shares?: number; price?: number; memo?: string | null }
export interface Tally { bought: number; sold: number; skipped: number; vetoed: number; cancelled: number; total: number; title: string; key: string }

const money = (n: unknown) => (typeof n === 'number' && isFinite(n) ? `$${n.toFixed(2)}` : '')

export function tallyOf(events: TallyEvent[] | null | undefined, sessionLabel = 'Today'): Tally {
  const ev = Array.isArray(events) ? events : []
  const n = (k: string) => ev.filter((e) => e.kind === k).length
  const bought = n('entry'), sold = n('exit'), skipped = n('skip'), vetoed = n('veto'), cancelled = n('cancel')
  const line = (e: TallyEvent) => {
    const who = `${e.symbol ?? '?'}${e.sleeveName ? ` (${e.sleeveName})` : ''}`
    if (e.kind === 'entry' || e.kind === 'exit') return `${e.kind === 'entry' ? 'Bought' : 'Sold'} ${who}${e.shares ? ` ${e.shares} @ ${money(e.price)}` : ''}`
    return `${e.kind === 'veto' ? 'News veto' : e.kind === 'cancel' ? 'Cancelled' : 'Skipped'} ${who}${e.memo ? ` · ${e.memo}` : ''}`
  }
  const order: Record<string, number> = { entry: 0, exit: 1, veto: 2, cancel: 3, skip: 4 }
  const lines = [...ev].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9)).map(line)
  const head = `${sessionLabel} (paper): ${bought} bought · ${sold} sold · ${skipped} skipped · ${vetoed} vetoed${cancelled ? ` · ${cancelled} cancelled` : ''}`
  return { bought, sold, skipped, vetoed, cancelled, total: ev.length, title: [head, ...lines].join('\n'), key: `${bought}-${sold}-${skipped}-${vetoed}${cancelled ? `-${cancelled}` : ''}` }
}
