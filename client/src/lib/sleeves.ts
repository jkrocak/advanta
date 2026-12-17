/** One muted color per sleeve (strategy), used only as a small dot or a thin bar segment. Never green or red (those mean gain/loss or good/bad). */
export const SLEEVE_COLOR: Record<string, string> = {
  pullback_rsi2: '#9AA7B8',
  base_breakout: '#C6A875',
  pead: '#B39BC8',
  cipher_confluence: '#8FB7B3',
  range_reversion: '#C98E7D',
  cipher_confluence_v1_1: '#C792AE',
  range_reversion_1h: '#D8C46A',
  range_reversion_4h: '#A68B6D',
  double7_pullback: '#7F9FB5',
  high52_momentum: '#B8B0A0',
  wolfe_wave: '#A3B58F',
  session_model: '#8FA9C9',
  alab_channel: '#C9A0DC',
}
export const CASH_COLOR = '#24392B'
export const sleeveColor = (id: string) => SLEEVE_COLOR[id] ?? '#8FA396'
export const signed = (x: number | null | undefined, f: (v: number) => string) => (x == null || !isFinite(x) ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${f(Math.abs(x))}`)
/** 'YYYY-MM-DD' (or 'YYYY-MM-DD HH:MM') as 'Dec 2' / 'Dec 2 10:30'. */
export const day = (d?: string | null) => {
  if (!d) return '—'
  const [ymd, hm] = String(d).split(' ')
  const [y, m, dd] = ymd.split('-').map(Number)
  if (!y || !m || !dd) return String(d)
  return `${new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`
}
