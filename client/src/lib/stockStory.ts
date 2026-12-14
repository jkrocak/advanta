/**
 * One stock in plain words (display only), for the top of the stock page: trend, distance from the high, where the price
 * sits on its heavy-volume shelf, today's volume, news, and how close each strategy is to a signal. Reads only the
 * GET /lquid/stocks/:symbol payload; every sentence restates a number that payload already has.
 */
import { usd } from '../format'

export interface Closeness { id: string; name: string; short: string; met: number; of: number; signal: boolean }
export interface StockStory { lines: { text: string; tone: 'up' | 'down' | 'warn' | 'plain' }[]; strategies: Closeness[] }

const fin = (x: unknown): x is number => typeof x === 'number' && isFinite(x)
const p1 = (x: number) => `${Math.abs(x * 100).toFixed(1)}%`
const SHELF: Record<string, string> = {
  above: 'above its heavy-volume shelf, in thin air where little has traded',
  at_top_edge: 'at the top edge of its heavy-volume shelf',
  inside: 'inside its heavy-volume shelf, where most shares have changed hands',
  at_bottom_edge: 'at the bottom edge of its heavy-volume shelf',
  below: 'below its heavy-volume shelf; the shelf above can act as a ceiling',
}

export function stockStory(a: any): StockStory {
  const lines: StockStory['lines'] = []
  const c = a?.last?.c
  if (fin(c)) lines.push({ text: `${a.symbol} closed at ${usd(c)}${fin(a.change1d) ? `, ${a.change1d >= 0 ? 'up' : 'down'} ${p1(a.change1d)} on the day` : ''}.`, tone: fin(a.change1d) ? (a.change1d >= 0 ? 'up' : 'down') : 'plain' })
  const s50 = a?.indicators?.sma50, s200 = a?.indicators?.sma200
  if (fin(c) && fin(s50) && fin(s200)) {
    const a50 = c > s50, a200 = c > s200
    lines.push(
      a50 && a200 ? { text: 'Uptrend: above both its 50-day and 200-day averages.', tone: 'up' }
        : !a50 && a200 ? { text: 'Long-term uptrend with a short-term pullback: above the 200-day average, below the 50-day.', tone: 'plain' }
          : a50 && !a200 ? { text: 'Below its 200-day average, but bouncing above the 50-day.', tone: 'plain' }
            : { text: 'Downtrend: below both its 50-day and 200-day averages.', tone: 'down' },
    )
  }
  const dd = a?.allTimeHigh?.drawdown
  if (fin(dd)) lines.push(dd > -0.02 ? { text: `At or near its all-time high (${usd(a.allTimeHigh.price)}).`, tone: 'up' } : { text: `${p1(dd)} below its high of ${usd(a.allTimeHigh.price)}.`, tone: dd < -0.3 ? 'down' : 'plain' })
  const z = a?.shelf?.zones?.lookback
  if (z?.ref && SHELF[z.position]) lines.push({ text: `Price is ${SHELF[z.position]} (${usd(z.ref.bottom, 0)}–${usd(z.ref.top, 0)}).`, tone: 'plain' })
  const rv = a?.indicators?.relVol
  if (fin(rv) && rv >= 1.5) lines.push({ text: `Heavy volume today: ${rv.toFixed(1)}× its normal day.`, tone: 'warn' })
  else if (fin(rv) && rv < 0.6) lines.push({ text: `Quiet volume today: ${rv.toFixed(1)}× its normal day.`, tone: 'plain' })
  if (a?.news?.veto) lines.push({ text: `Bad news flagged: new buys are vetoed for now (${String(a.news.vetoReason ?? '').replace(/\.$/, '')}).`, tone: 'down' })

  const strategies: Closeness[] = (a?.strategies ?? []).map((s: any) => {
    const items = Array.isArray(s.checklist) ? s.checklist : []
    return { id: s.id, name: s.name, short: s.short ?? s.name, met: items.filter((x: any) => x?.pass).length, of: items.length, signal: !!s.signal }
  })
  strategies.sort((x, y) => Number(y.signal) - Number(x.signal) || (y.of ? y.met / y.of : 0) - (x.of ? x.met / x.of : 0) || x.short.localeCompare(y.short))
  const sig = strategies.filter((s) => s.signal)
  if (sig.length) lines.push({ text: `Signal today from ${sig.map((s) => s.short).join(', ')}: a simulated buy at the next open (the portfolio caps decide if there is room).`, tone: 'up' })
  else if (strategies.length && strategies[0].of) lines.push({ text: `No signal today. Closest: ${strategies[0].short}, with ${strategies[0].met} of ${strategies[0].of} rules passing.`, tone: 'plain' })
  return { lines, strategies }
}
