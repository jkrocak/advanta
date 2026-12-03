export const usd = (x: number | null | undefined, d = 2) =>
  x == null || !isFinite(x) ? '—' : x.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d })
export const num = (x: number | null | undefined, d = 2) => (x == null || !isFinite(x) ? '—' : x.toFixed(d))
export const pct = (x: number | null | undefined, d = 1, sign = false) =>
  x == null || !isFinite(x) ? '—' : `${sign && x > 0 ? '+' : ''}${(x * 100).toFixed(d)}%`
export const r = (x: number | null | undefined) => (x == null || !isFinite(x) ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(2)}R`)
export const phaseColor: Record<string, string> = {
  accumulation: 'text-lq-text/80 bg-white/5 ring-white/10',
  markup: 'text-lq-soft bg-white/5 ring-white/10',
  distribution: 'text-lq-text/80 bg-white/5 ring-white/10',
  markdown: 'text-rose-300 bg-white/5 ring-white/10',
  uncertain: 'text-lq-muted bg-white/5 ring-white/10',
}
