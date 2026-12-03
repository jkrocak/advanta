export const usd = (x: number | null | undefined, d = 2) =>
  x == null || !isFinite(x) ? '—' : x.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d })
export const num = (x: number | null | undefined, d = 2) => (x == null || !isFinite(x) ? '—' : x.toFixed(d))
export const pct = (x: number | null | undefined, d = 1, sign = false) =>
  x == null || !isFinite(x) ? '—' : `${sign && x > 0 ? '+' : ''}${(x * 100).toFixed(d)}%`
export const r = (x: number | null | undefined) => (x == null || !isFinite(x) ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(2)}R`)
export const phaseColor: Record<string, string> = {
  accumulation: 'text-sky-300 bg-sky-500/10 ring-sky-400/30',
  markup: 'text-lq-soft bg-lq-green/15 ring-lq-green/40',
  distribution: 'text-amber-300 bg-amber-500/10 ring-amber-400/30',
  markdown: 'text-rose-300 bg-rose-500/10 ring-rose-400/30',
  uncertain: 'text-lq-muted bg-white/5 ring-white/10',
}
