/** One consistent color per sleeve (strategy) everywhere: bars, dots, chips. */
export const SLEEVE_COLOR: Record<string, string> = {
  pullback_rsi2: '#3ED67A',
  base_breakout: '#60A5FA',
  pead: '#F59E0B',
  cipher_confluence: '#C084FC',
  range_reversion: '#2DD4BF',
  cipher_confluence_v1_1: '#F472B6',
  range_reversion_1h: '#FACC15',
  range_reversion_4h: '#FB923C',
  double7_pullback: '#A3E635',
  high52_momentum: '#38BDF8',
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
  return `${new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}${hm ? ` ${hm}` : ''}`
}
