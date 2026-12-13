/**
 * Strategies page "Bench (paper, off the floor)" section (display only). Rows come from /api/lquid/lifecycle
 * (benchFamilies) and the HI52 intraday shadow from /api/lquid/hi52-intraday. Each intraday "_live" version is listed
 * right after the close-based strategy it is paired with.
 */
export interface BenchFamily {
  family: string; code: string; name: string; short: string; versions: string[]; side: 'long' | 'short'; trigger: 'close' | 'intraday'
  parent: string | null; parentName: string | null; forwardFrom: string; since: string
  closed: number; open: number; pending: number; avgR: number | null; shrunkR: number | null; winRate: number | null
  rulesText: { entry: string[]; exit: string[]; notes?: string[] } | null; source: string[]
}

/** Close-based families alphabetically, each followed by its intraday version(s). */
export function benchRows(life: { benchFamilies?: BenchFamily[] } | null | undefined): BenchFamily[] {
  const all = [...(life?.benchFamilies ?? [])]
  const key = (r: BenchFamily) => `${r.parent ?? r.family}|${r.parent ? 1 : 0}|${r.family}`
  return all.sort((a, b) => key(a).localeCompare(key(b)))
}

/** The pairing line for an intraday version, or null. */
export const pairText = (r: BenchFamily): string | null => (r.parent ? `Intraday version of ${r.parentName ?? r.parent} (which runs on the close); same rules, enters during the session` : null)

/** Short badges: side, trigger timing, version(s). */
export function badges(r: BenchFamily): string[] {
  const out: string[] = []
  if (r.side === 'short') out.push('short')
  out.push(r.trigger === 'intraday' ? 'intraday' : 'on the close')
  out.push(r.versions.length ? r.versions.join(', ') : '1.0.0')
  return out
}

export const countsText = (r: BenchFamily) => `${r.closed} closed · ${r.open} open · ${r.pending} pending`

export interface ShadowInfo { mode: string; shadowRows?: number; by?: string; at?: string | null }
export function shadowRow(h: ShadowInfo | null | undefined) {
  return {
    title: 'HI52 intraday (shadow)',
    marker: 'practice / shadow: records would-be entries, changes nothing',
    mode: h?.mode ?? 'unknown',
    count: h?.shadowRows ?? 0,
    note: 'high52_momentum@1.1.0 reads the 52-week-high rule during the session and logs what it would have bought, sized against the real portfolio. The portfolio HI52 (1.0.0) keeps trading on the close.',
  }
}
