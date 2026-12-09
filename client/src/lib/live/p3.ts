/**
 * "Power of Three" chip on the Live header (display only): where today's session_model@1.0.0 day stands.
 * Three linked segments (Asia 18:00–01:00 CT, London 01:00–08:30, New York 08:30–15:00) fill with the clock,
 * and one pip per instrument (ES=F, NQ=F) shows the stored day read from GET /api/lquid/session.
 * Reads only; the session service and its rules are untouched (docs/SESSION-MODEL.md).
 */
export interface SessionDayRow { date: string; symbol: string; status?: string; note?: string; sweep?: string | null; side?: string | null; traded?: boolean; tradeNote?: string; decided?: boolean }
export interface SessionSummary { days?: SessionDayRow[]; instruments?: string[] }
export type SegKey = 'asia' | 'london' | 'ny'
export interface P3Seg { k: SegKey; label: string; fill: number; live: boolean }
export type PipTone = 'in' | 'watch' | 'obs' | 'none' | 'wait'
export interface P3Pip { symbol: string; short: string; tone: PipTone; glyph: string; line: string }
export interface P3 { has: boolean; date: string; phase: SegKey | 'done'; segs: P3Seg[]; pips: P3Pip[]; text: string; title: string; key: string }

const EMPTY: P3 = { has: false, date: '', phase: 'done', segs: [], pips: [], text: '', title: '', key: '' }
const SEGS: { k: SegKey; label: string; from: number; to: number }[] = [
  { k: 'asia', label: 'Asia', from: -6 * 60, to: 60 }, // 18:00 the evening before → 01:00 (minutes from CT midnight of the session day)
  { k: 'london', label: 'London', from: 60, to: 8 * 60 + 30 },
  { k: 'ny', label: 'New York', from: 8 * 60 + 30, to: 15 * 60 },
]
const PHASE_TEXT: Record<SegKey | 'done', string> = { asia: 'Asia', london: 'London', ny: 'NY', done: 'Done' }
const STATUS_LINE: Record<string, string> = {
  waiting: 'waiting for the New York open',
  'no-data': 'no data (too few Asia or London bars)',
  'no-sweep': 'no sweep: London stayed inside the Asia range',
  'both-swept': 'both sides swept: no trade',
  watching: 'swept, watching for the New York reclaim (by 11:00 CT)',
  invalidated: 'void: price broke the sweep extreme first',
  'no-trigger': 'no trigger by 11:00 CT',
  'entry-pending': 'trigger bar closed, entry at the next bar open',
  'bad-reward': 'trigger skipped: reward to risk under 1:1',
  signal: 'signal',
}

/** CT calendar parts of an epoch (handles DST through Intl). */
export function ctParts(ms: number): { date: string; min: number; dow: number } {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' })
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday)
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute), dow }
}
const nextDate = (d: string) => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
const dowOf = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay()
const nice = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** The session day the clock is in: from 18:00 CT it is the next day's Asia session. Weekends have none. */
export function sessionClock(now: number): { date: string; min: number } | null {
  const c = ctParts(now)
  const date = c.min >= 18 * 60 ? nextDate(c.date) : c.date
  const min = c.min >= 18 * 60 ? c.min - 24 * 60 : c.min
  const dow = dowOf(date)
  if (dow === 0 || dow === 6) return null
  return { date, min }
}

function pipOf(symbol: string, row: SessionDayRow | undefined, clockMin: number): P3Pip {
  const short = symbol.replace(/=F$/, '').slice(0, 2)
  if (!row) {
    const line = clockMin < 8 * 60 + 30 ? 'no read yet (first read after 08:30 CT)' : 'no read stored yet'
    return { symbol, short, tone: 'wait', glyph: '·', line }
  }
  const st = row.status ?? 'waiting'
  const sweepTxt = row.sweep === 'low' ? 'London swept the Asia low' : row.sweep === 'high' ? 'London swept the Asia high' : ''
  if (st === 'signal' && row.traded) return { symbol, short, tone: 'in', glyph: '✓', line: `long entered${row.tradeNote ? ` (${row.tradeNote})` : ''}` }
  if (st === 'signal' && row.side === 'short') return { symbol, short, tone: 'obs', glyph: '↓', line: 'short setup observed only (long-only portfolio)' }
  if (st === 'signal') return { symbol, short, tone: 'obs', glyph: '–', line: `long signal, ${row.tradeNote || 'not entered'}` }
  if (st === 'watching' || st === 'entry-pending') return { symbol, short, tone: 'watch', glyph: row.sweep === 'high' ? '↑' : '↓', line: `${sweepTxt ? sweepTxt + '; ' : ''}${STATUS_LINE[st]}` }
  if (st === 'waiting') return { symbol, short, tone: 'wait', glyph: '·', line: STATUS_LINE.waiting }
  return { symbol, short, tone: 'none', glyph: '–', line: `${sweepTxt && st !== 'no-sweep' ? sweepTxt + '; ' : ''}${STATUS_LINE[st] ?? st}` }
}

export function p3Of(summary: SessionSummary | null | undefined, now: number): P3 {
  const clk = sessionClock(now)
  if (!clk) return EMPTY
  const insts = summary?.instruments?.length ? summary.instruments : ['ES=F', 'NQ=F']
  const rows = (summary?.days ?? []).filter((r) => r && r.date === clk.date)
  const segs: P3Seg[] = SEGS.map((s) => ({ k: s.k, label: s.label, fill: Math.max(0, Math.min(1, (clk.min - s.from) / (s.to - s.from))), live: clk.min >= s.from && clk.min < s.to }))
  const phase: SegKey | 'done' = segs.find((s) => s.live)?.k ?? 'done'
  const pips = insts.map((sym) => pipOf(sym, rows.find((r) => r.symbol === sym), clk.min))
  const cur = segs.find((s) => s.live)
  const text = cur ? `${PHASE_TEXT[phase]} ${Math.round(cur.fill * 100)}%` : PHASE_TEXT.done
  const title = [
    `Power of Three (session_model, paper) · ${nice(clk.date)}`,
    'Asia 18:00–01:00 CT · London 01:00–08:30 · New York 08:30–15:00 (trigger by 11:00)',
    `Now: ${cur ? `${cur.label} (${Math.round(cur.fill * 100)}% through)` : 'New York session over (flat by 15:00 CT)'}`,
    ...pips.map((p) => `${p.symbol}: ${p.line}`),
    'Display only, no rule change.',
  ].join('\n')
  return { has: true, date: clk.date, phase, segs, pips, text, title, key: `${clk.date}-${phase}-${pips.map((p) => p.tone).join('')}` }
}
