/**
 * One paper trade told in plain words (display only), for the trade detail panel: what was bought and why, what it
 * risks, where it ends, and how it is doing. Built only from the row the page already has (GET /lquid/portfolio rows:
 * open, pending, closed, skipped / vetoed / cancelled); nothing is estimated beyond simple arithmetic on those numbers.
 */
import { usd } from '../format'
import { day } from './sleeves'
import { daysBetween, exitLabel } from './trades'
import type { Example } from './strategyExamples'

export type TradeKind = 'open' | 'pending' | 'closed' | 'skip' | 'veto' | 'cancel'
export interface TradeRow {
  kind: TradeKind
  id: string
  symbol: string
  strategyId: string
  shares?: number | null
  entry?: number | null
  stop?: number | null
  target?: number | null
  price?: number | null
  exit?: number | null
  r?: number | null
  openR?: number | null
  pnl?: number | null
  unrealized?: number | null
  entryDate?: string | null
  exitDate?: string | null
  signalDate?: string | null
  refPrice?: number | null
  maxEntry?: number | null
  exitReason?: string | null
  reason?: string | null
  partials?: { shares: number; price: number }[] | null
  reservedShares?: number | null
}

export interface Story {
  headline: string
  tone: 'up' | 'down' | 'flat' | 'wait' | 'muted'
  lines: string[]
  /** stop-to-target distances in R, for the drawn bar (null when the trade has no stop) */
  plan: { riskPerShare: number; riskTotal: number | null; targetR: number | null; nowR: number | null } | null
}

const fin = (x: unknown): x is number => typeof x === 'number' && isFinite(x)
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${usd(Math.abs(v))}`
const rTxt = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}R`
const KIND_WORD: Record<'skip' | 'veto' | 'cancel', string> = { skip: 'skipped', veto: 'vetoed', cancel: 'cancelled' }

/** Plain sentences for one trade. `name` is the strategy's short name; `exits` the guide's "how a trade ends". */
export function tradeStory(t: TradeRow, name: string, exits?: string | null): Story {
  const sh = fin(t.shares) ? t.shares : null
  const hasStop = fin(t.entry) && fin(t.stop) && t.stop > 0 && t.stop < t.entry
  const riskPerShare = hasStop ? (t.entry as number) - (t.stop as number) : null
  const plan = riskPerShare
    ? {
        riskPerShare,
        riskTotal: sh ? riskPerShare * sh : null,
        targetR: fin(t.target) && t.target > (t.entry as number) ? (t.target - (t.entry as number)) / riskPerShare : null,
        nowR: t.kind === 'open' ? (fin(t.openR) ? t.openR : fin(t.price) ? (t.price - (t.entry as number)) / riskPerShare : null) : t.kind === 'closed' && fin(t.r) ? t.r : null,
      }
    : null
  const lines: string[] = []

  if (t.kind === 'open') {
    lines.push(`${name} bought ${sh ?? 'some'} shares of ${t.symbol} at ${usd(t.entry)} on ${day(t.entryDate)}.`)
    if (plan && fin(t.stop)) lines.push(`The stop at ${usd(t.stop)} ends the trade if it falls that far: a loss of about ${plan.riskTotal != null ? usd(plan.riskTotal, 0) : usd(plan.riskPerShare) + ' a share'}. That amount is 1R.`)
    if (fin(t.target) && plan?.targetR != null) lines.push(`The target is ${usd(t.target)}, ${plan.targetR.toFixed(1)}R above the buy.`)
    else if (!hasStop && !fin(t.stop) && exits) { if (t.partials?.length) lines.push('Part was already sold at its sell levels; the rest is held.'); lines.push(`No stop loss. ${exits}`) } // a strategy without a stop (alab_channel)
    else if (t.partials?.length) lines.push('Half was already sold at the target; the rest runs with its stop.')
    else if (exits) lines.push(`No fixed target: ${exits.charAt(0).toLowerCase() + exits.slice(1)}`)
    if (fin(t.price)) {
      const pnl = fin(t.unrealized) ? t.unrealized : sh && fin(t.entry) ? sh * (t.price - t.entry) : null
      lines.push(`Now ${usd(t.price)}${pnl != null ? `: ${signed(pnl)}` : ''}${plan?.nowR != null ? ` (${rTxt(plan.nowR)})` : ''} since the buy.`)
    }
    const up = fin(t.unrealized) ? t.unrealized : 0
    return { headline: `Open · ${up >= 0 ? 'up' : 'down'} since the buy`, tone: up > 0 ? 'up' : up < 0 ? 'down' : 'flat', lines, plan }
  }

  if (t.kind === 'pending') {
    lines.push(`${name} signalled ${t.symbol} on the ${day(t.signalDate)} close${fin(t.refPrice) ? `, at ${usd(t.refPrice)}` : ''}.`)
    lines.push(`It buys at the next open${fin(t.maxEntry) ? ` if the open is ${usd(t.maxEntry)} or lower (a gap above that cancels it)` : ''}.`)
    lines.push(fin(t.reservedShares) && t.reservedShares > 0 ? `${t.reservedShares} shares of room are held for it under the portfolio caps.` : 'The portfolio caps decide at the open whether there is room for it.')
    lines.push('It passed the news check when it was queued; the skeptic checks it again at the fill (in shadow mode it only records).')
    return { headline: 'Waiting for the open', tone: 'wait', lines, plan }
  }

  if (t.kind === 'closed') {
    const held = daysBetween(t.entryDate, t.exitDate)
    lines.push(`${name} bought ${sh ?? 'some'} shares of ${t.symbol} at ${usd(t.entry)} on ${day(t.entryDate)}.`)
    lines.push(`Sold at ${usd(t.exit)} on ${day(t.exitDate)}${held != null ? `, ${held} day${held === 1 ? '' : 's'} later` : ''}: ${exitLabel(t.exitReason).toLowerCase()}.`)
    if (fin(t.pnl)) lines.push(`Result: ${signed(t.pnl)}${fin(t.r) ? ` (${rTxt(t.r)})` : ''}.${fin(t.r) ? (t.r >= 1 ? ' It made at least what it risked.' : t.r <= -0.9 ? ' About the full planned loss: the stop did its job.' : '') : ''}`)
    const p = fin(t.pnl) ? t.pnl : 0
    return { headline: p > 0 ? 'Closed · win' : p < 0 ? 'Closed · loss' : 'Closed · even', tone: p > 0 ? 'up' : p < 0 ? 'down' : 'flat', lines, plan }
  }

  const word = KIND_WORD[t.kind]
  lines.push(`${name} signalled ${t.symbol} on ${day(t.signalDate)}${fin(t.refPrice) ? ` at ${usd(t.refPrice)}` : ''}, but the order was ${word}.`)
  if (t.reason) lines.push(`Why: ${t.reason}.`.replace(/\.\.$/, '.'))
  lines.push(t.kind === 'skip' ? 'Skipped orders are kept so the caps can be judged later; nothing was bought.' : t.kind === 'veto' ? 'A veto blocks a buy on bad company news; nothing was bought.' : 'Nothing was bought.')
  return { headline: `Not taken · ${word}`, tone: 'muted', lines, plan: null }
}

/** The same trade as a chart example (entry, stop and target lines; candles through a few sessions after the exit). */
export function toExample(t: TradeRow): Example {
  const status: Example['status'] = t.kind === 'open' ? 'open' : t.kind === 'closed' ? 'closed' : t.kind === 'pending' ? 'pending' : 'cancelled'
  const entry = fin(t.entry) ? t.entry : fin(t.refPrice) ? t.refPrice : null
  return {
    symbol: t.symbol, status, side: 'long', entryDate: t.entryDate ?? t.signalDate ?? null, exitDate: t.exitDate ?? null,
    entry, stop: fin(t.stop) ? t.stop : null, target: fin(t.target) ? t.target : null, exit: fin(t.exit) ? t.exit : null, r: fin(t.r) ? t.r : fin(t.openR) ? t.openR : null, note: null,
  }
}

/** Portfolio payload rows to TradeRow (one place, so the Trades and Sleeves pages agree). */
export function rowOf(kind: TradeKind, o: any): TradeRow {
  return {
    kind, id: String(o._id ?? o.id ?? `${kind}-${o.symbol}-${o.signalDate ?? o.entryDate}`), symbol: o.symbol, strategyId: o.strategyId ?? o.sleeve,
    shares: o.shares ?? null, entry: o.entry ?? null, stop: o.stop ?? o.state?.initialStop ?? o.state?.stop ?? null, target: o.target ?? (kind === 'closed' ? o.state?.target ?? null : null), price: o.price ?? null, exit: o.exit ?? null,
    r: o.r ?? null, openR: o.openR ?? null, pnl: o.pnl ?? null, unrealized: o.unrealized ?? null, entryDate: o.entryDate ?? null, exitDate: o.exitDate ?? null,
    signalDate: o.signalDate ?? o.when ?? null, refPrice: o.refPrice ?? null, maxEntry: o.maxEntry ?? null, exitReason: o.exitReason ?? null,
    reason: o.statusReason ?? o.reason ?? null, partials: o.partials ?? null, reservedShares: o.reserved?.shares ?? null,
  }
}
