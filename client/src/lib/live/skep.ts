/**
 * Skeptic badge on Live floor cards (display only, Dec 9, 2026; CC-31). A small shield on a pending paper buy (In Trades
 * "Pending" and Potential Buys order cards) when the skeptic pre-trade check (docs/SKEPTIC.md) logged VETO or REDUCE
 * for it. Read from the order's stored `skeptic` field in `pf.pending`; PASS shows nothing.
 * In shadow mode the verdict is recorded only and the order runs as placed: the badge is dashed and says so.
 * Never feeds a decision. Pure.
 */
export interface SkepTag { verdict: 'VETO' | 'REDUCE'; label: string; short: string; enforced: boolean; title: string }

const RANK = { VETO: 2, REDUCE: 1 } as const

function tagOf(o: any, name: (id: string) => string): SkepTag | null {
  const s = o?.skeptic
  if (!s || (s.verdict !== 'VETO' && s.verdict !== 'REDUCE')) return null
  const enforced = s.enforced === true
  const mult = typeof s.mult === 'number' && s.mult > 0 && s.mult < 1 ? s.mult : null
  const label = s.verdict === 'VETO' ? 'Veto' : mult ? `Trim ×${+mult.toFixed(2)}` : 'Trim'
  const short = s.verdict === 'VETO' ? 'V' : 'T'
  const reason = Array.isArray(s.reasons) && s.reasons[0] ? String(s.reasons[0]) : 'no reason stored'
  const how = enforced
    ? s.verdict === 'VETO' ? 'Skeptic is on: this buy will not be placed.' : `Skeptic is on: this buy is cut to ${mult ? Math.round(mult * 100) + '%' : 'a smaller size'}.`
    : 'Shadow mode: recorded only, the order runs as placed.'
  return { verdict: s.verdict, label, short, enforced, title: `Skeptic ${s.verdict} on ${o.symbol} (${name(o.strategyId)}): ${reason}\n${how} Display only, no rule change.` }
}

/** `strategyId|symbol` -> badge, for pending buys with a VETO or REDUCE verdict. */
export function skepMap(pending: any[] | null | undefined, name: (id: string) => string = (id) => id): Map<string, SkepTag> {
  const out = new Map<string, SkepTag>()
  if (!Array.isArray(pending)) return out
  for (const o of pending) {
    if (!o || (o.side ?? 'buy') !== 'buy' || (o.status ?? 'pending') !== 'pending' || !o.symbol) continue
    const t = tagOf(o, name)
    if (t) out.set(`${o.strategyId}|${o.symbol}`, t)
  }
  return out
}

/** The strictest badge among a card's keys (a stock queued under several strategies); null when none. */
export function skepFor(m: Map<string, SkepTag>, keys: string[] | null | undefined): SkepTag | null {
  let best: SkepTag | null = null
  for (const k of keys ?? []) {
    const t = m.get(k)
    if (t && (!best || RANK[t.verdict] > RANK[best.verdict] || (RANK[t.verdict] === RANK[best.verdict] && t.enforced && !best.enforced))) best = t
  }
  return best
}
