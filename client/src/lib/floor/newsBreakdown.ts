/**
 * LQ-16: the AI news breakdown on the floor (docs/NEWS-BREAKDOWN.md). Display only. The server writes it before the open
 * and three times in the session from the stored news, checks every claim against the stories it cites, and sends the
 * themes matched to the stocks the floor has now (In trade / Watching, those first). Here: the short ribbon line per
 * theme, and the shapes the panel reads.
 */
import type { NewsItem } from './newsRibbon'
import { ago } from './newsRibbon'
import { clip } from './ticker'

export type Direction = 'up' | 'down'
export type Confidence = 'low' | 'medium' | 'high'
export interface BdEffect { name: string; symbol: string | null; kind: 'company' | 'sector' | 'region'; direction: Direction; confidence: Confidence; why: string; stories: string[] }
export interface BdSource { id: string; headline: string; source: string; url: string | null; publishedAt: string; also: string[] }
export interface BdOurs { symbol: string; flag: 'held' | 'watch'; direction: Direction | null }
export interface BdTheme { id: string; title: string; what: string; whatFromHeadline: boolean; chain: string[]; stories: string[]; effects: BdEffect[]; top: Confidence | null; ours: BdOurs[]; sources: BdSource[] }
export interface Breakdown { id: string; slot: string; date: string; at: string; model: string; version: string; summary: string; stories: number; themes: BdTheme[] }
export interface BdRun { id: string; slot: string; date: string; at: string; status: 'ok' | 'error'; error: string | null; themes: number }
export interface BdView { enabled: boolean; configured: boolean; running: boolean; version: string; slots: { id: string; label: string; et: string }[]; displayOnly: true; breakdown: Breakdown | null; runs: BdRun[] }

export const SLOT_LABEL: Record<string, string> = { pre: 'Before the open', am: 'Morning', mid: 'Midday', pm: 'Afternoon', manual: 'On request' }
export const CONF_LABEL: Record<Confidence, string> = { low: 'Low confidence', medium: 'Medium confidence', high: 'High confidence' }

/** a breakdown older than this is not put on the ribbon (the panel still opens it) */
const RIBBON_AGE = 20 * 3600e3

const CONF_RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 }
/** who the AI expects to move, its two surest: "Missile makers ▲, Airlines ▼" (the symbol when it names one) */
export function movers(t: Pick<BdTheme, 'effects'>, max = 2): string {
  return [...t.effects].sort((a, b) => CONF_RANK[b.confidence] - CONF_RANK[a.confidence]).slice(0, max)
    .map((e) => `${e.kind === 'company' && e.symbol ? e.symbol : e.name} ${e.direction === 'up' ? '▲' : '▼'}`).join(', ')
}

/**
 * One ribbon line per theme: tagged "AI read", its text the meaning the AI drew (not the headline), marked In trade /
 * Watching when it touches one of our stocks, in the up or down colour when the AI expects that stock (or most of what it
 * names) to move that way. Its source line names who is likely to move, how many stories it rests on and when.
 */
export function breakdownRibbon(b: Breakdown | null | undefined, now: number, max = 8): NewsItem[] {
  if (!b || !b.themes?.length || now - Date.parse(b.at) > RIBBON_AGE) return []
  return b.themes.slice(0, max).map((t) => {
    const mine = t.ours[0]
    let tone: NewsItem['tone'] = 'flat'
    if (mine?.direction) tone = mine.direction
    else if (!mine && t.effects.length) {
      const up = t.effects.filter((e) => e.direction === 'up').length, down = t.effects.length - up
      tone = up && !down ? 'up' : down && !up ? 'down' : 'flat'
    }
    const n = t.sources.length, who = movers(t)
    const named = !!mine && who.split(', ').some((w) => w.startsWith(`${mine.symbol} `)) // our stock is already among the movers
    return {
      id: `ai|${b.id}|${t.id}`, ai: t.id, sym: 'AI read', text: clip(t.title), tone,
      flag: mine?.flag, src: [mine && !named ? mine.symbol : '', who,`${n} ${n === 1 ? 'story' : 'stories'}`, ago(b.at, now)].filter(Boolean).join(' · '),
    } as NewsItem
  })
}
