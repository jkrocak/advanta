/**
 * Hot hand flame on Live In Trades cards (display only, Dec 9, 2026; CC-31 Live upgrade). The one open paper trade
 * furthest along its R runway gets a small flame tag, but only once it is at least HOT_MIN_R (+0.5R) in profit, so
 * a flat or losing book shows no flame. Uses the same open R as the runway (lib/live/runway.ts, from the stored stop);
 * ties go to the symbol that sorts first so it never flickers. Pure; never feeds a decision.
 */
import { runway } from './runway'

export const HOT_MIN_R = 0.5

export interface HotCard { key: string; symbol: string; pending?: boolean; strats?: unknown[]; entry?: number | null; price?: number | null; stop?: number | null; target?: number | null }
export interface Hot { key: string; r: number; label: string; title: string }

export function hotHand(cards: HotCard[] | null | undefined): Hot | null {
  if (!Array.isArray(cards)) return null
  let best: { c: HotCard; r: number } | null = null
  for (const c of cards) {
    if (!c || c.pending || (c.strats && c.strats.length !== 1)) continue
    const rw = runway(c)
    if (!rw || !Number.isFinite(rw.r) || rw.r < HOT_MIN_R) continue
    if (!best || rw.r > best.r || (rw.r === best.r && c.symbol < best.c.symbol)) best = { c, r: rw.r }
  }
  if (!best) return null
  const label = `+${best.r.toFixed(1)}R`
  return { key: best.c.key, r: best.r, label, title: `Hot hand (paper): ${best.c.symbol} is the furthest-along open trade, ${label} from entry toward its goal (1R = entry minus stop).\nDisplay only, no rule change.` }
}
