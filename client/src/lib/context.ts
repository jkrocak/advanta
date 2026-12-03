import { STAGE_LABEL } from './screener'

const POS: Record<string, string> = { above: 'above shelf', at_top_edge: 'shelf top edge', inside: 'inside shelf', at_bottom_edge: 'shelf bottom edge', below: 'below shelf', no_zone: 'no shelf' }

/** One-line, record-only context (ctx_v1) for tables: stock phase · shelf position · market alignment. */
export function ctxLine(c: any): string {
  if (!c) return '—'
  if (c.error) return 'context unavailable'
  const parts: string[] = []
  if (c.stock?.phase) parts.push(STAGE_LABEL[c.stock.phase] ?? c.stock.phase)
  const wk = c.phases?.week?.phase
  if (wk) parts.push(`weekly ${(STAGE_LABEL[wk] ?? wk).toLowerCase()}`)
  if (c.stock?.shelf?.position) parts.push(POS[c.stock.shelf.position] ?? c.stock.shelf.position)
  if (c.market?.alignment) parts.push(`market ${c.market.alignment}`)
  return parts.length ? parts.join(' · ') : '—'
}
