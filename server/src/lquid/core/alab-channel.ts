/**
 * alab_channel@1.0.0 (docs/ALAB-CHANNEL.md): an ALAB-only channel ladder, paper only, a sleeve of the shared portfolio.
 *
 * Requested by Jeremy, Wed Dec 16 2026, 2:23 PM CT. Levels fixed from the channel's structure on Dec 16 and locked; nothing
 * was tuned on past results. Any change to a level or rule ships as a new version in its own sleeve.
 *   Reason: Jeremy asked for an ALAB channel test.
 *   Goal:   see whether laddering a channel Jeremy identifies works in forward paper trading.
 *   Exit:   retire the sleeve (tier registry, audit-logged) if the channel breaks down for good or Jeremy ends the test.
 *
 * Pure functions, no I/O: the nightly (paper.service.ts) applies the events to the ledger, the position and cash, and the
 * tests use exactly the same decisions. Evaluated once per session on ALAB's completed daily bar (spec section 10: daily
 * bars; a buy level is touched when the low is at or below it, a sell level when the high is at or above it).
 */
import { RISK_RAILS } from './strategies';
import { Book, Holding, PortfolioAlloc } from './portfolio';

export const ALAB_CHANNEL_ID = 'alab_channel';

const deepFreeze = <T>(o: T): T => {
  Object.values(o as any).forEach((v) => v && typeof v === 'object' && !Object.isFrozen(v) && deepFreeze(v));
  return Object.freeze(o);
};

export interface Tranche { id: string; level: number }

export const ALAB_CHANNEL_V1 = deepFreeze({
  kind: 'alab_channel',
  id: ALAB_CHANNEL_ID,
  version: '1.0.0',
  name: 'ALAB channel ladder',
  short: 'ALAB channel',
  rung: 'daily',
  locked: true,
  /** no desk on the baked floor art (like the session model); shows on the Trade Rail, the lists, Strategies and the portfolio */
  noDesk: true,
  symbol: 'ALAB',
  /** first session it may trade (the first session after it was locked on Dec 16, 2026); forward paper only */
  forwardFrom: '2026-12-17',
  channel: { low: 175, high: 240, mid: 207.5, since: '2026-11-05' },
  /** buy ladder, in order (each fills once per cycle); size = trancheFrac of X */
  buys: [{ id: 'B1', level: 205 }, { id: 'B2', level: 195 }, { id: 'B3', level: 185 }, { id: 'B4', level: 175 }] as Tranche[],
  /** sell ladder, in order (each fills once per cycle); S4 sells everything left */
  sells: [{ id: 'S1', level: 218 }, { id: 'S2', level: 229 }, { id: 'S3', level: 240 }, { id: 'S4', level: 250 }] as Tranche[],
  /** X = this share of portfolio equity (the one-stock cap), fixed in dollars when a cycle's first buy fills */
  allocPct: 0.15,
  trancheFrac: 0.25,
  /** a daily close under this = below the channel: stop adding, hold, no selling */
  belowClose: 175,
  source: [
    'Jeremy, Wed Dec 16 2026, 2:23 PM CT: ALAB has traded in a sideways channel since Nov 5, 2026 (after falling from 499.48 on Jun 30). Scale in on dips, scale out on rallies, no stop loss: he is happy to hold ALAB long term.',
    'Channel from the daily bars (Yahoo, read Dec 16): upper bound 240 (Nov 11 high 237.76, Nov 19 high 240.05, Dec 1 high 232.45), lower bound 175 (Nov 5 low 177.61, Nov 20 low 176.78, Dec 11 low 174.36; the Nov 25 wick to 167.14 closed back at 190.34), midline 207.5. Horizontal, no slope.',
    'Levels set from the channel\'s structure and locked on Dec 16, 2026. Nothing was tuned on past results and no historical simulation was run. Judged only by forward paper trading.',
    'Reason: Jeremy asked for an ALAB channel test. Goal: see whether laddering a channel Jeremy identifies works in forward paper trading. Exit: retire the sleeve if the channel breaks down for good or Jeremy ends the test.',
  ],
  rulesText: {
    entry: [
      'ALAB only, long only. Channel 175 to 240, midline 207.5 (since Nov 5, 2026).',
      'X = 15% of portfolio equity (the one-stock cap), fixed in dollars when the first buy of a cycle fills. Each buy = 25% of X, whole shares rounded down.',
      'Buy B1 when ALAB trades at or below 205, B2 at 195, B3 at 185, B4 at 175. Each fills once per cycle; a session that trades through several levels fills each one. Fill at the level, or at the open if it opens below it.',
      'Below the channel = a daily close under 175: no new buys, hold, no selling. Adding resumes after a daily close back at or above 175.',
      'If one session touches an unfilled buy level and an unfilled sell level, the buys fill and nothing is sold that session.',
      'Sized by dollars (there is no stop), still inside the portfolio\'s position, strategy, cash-floor and one-stock caps; a cap can shrink or skip a buy (logged). Counts 0 toward the open-risk cap.',
    ],
    exit: [
      'Sell S1 at 218, S2 at 229, S3 at 240 (the upper bound), S4 at 250 (everything left). Each fills once per cycle; fill at the level, or at the open if it opens above it.',
      'Each sell = the shares bought in the cycle divided by the number of buys filled, so the position is fully sold by the time that many sells fill (the last one takes what rounding left).',
      'No stop loss, no trailing stop, no time stop. If ALAB breaks down, the position is held.',
      'A cycle ends when the position is back to zero after at least one buy; the next buy at 205 or lower starts a new cycle with a new X. No buying a breakout.',
    ],
    notes: [
      'Daily bars: a level is touched when the day\'s low (buys) or high (sells) reaches it. 5 bp cost per side like every paper strategy.',
      'Forward paper only, from the first session after it was locked (Dec 17, 2026). Version 1.0.0; any change is a new version in its own sleeve.',
      'No stop means no 1R: trades show dollars and percent, not R.',
    ],
  },
  /** compatibility with the sleeve views (there is no stop: stopLossPct null, never used for sizing) */
  exit: { stopLossPct: null as unknown as number, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: null },
  risk: RISK_RAILS,
});
export type AlabChannelConfig = typeof ALAB_CHANNEL_V1;
export const alabKey = (c: AlabChannelConfig = ALAB_CHANNEL_V1) => `${c.id}@${c.version}`;

/** The sleeve's ladder state, kept on the portfolio account between sessions. */
export interface ChannelState {
  version: string;
  /** cycles started so far (the open cycle's number while one is open) */
  cycle: number;
  /** a cycle is open (at least one buy filled, shares not yet back to zero) */
  open: boolean;
  /** X in dollars for the open cycle (null while flat) */
  X: number | null;
  buysFilled: string[];
  sellsFilled: string[];
  /** shares bought / sold in the open cycle, held now, average cost of what is held, realized dollars of the open cycle */
  bought: number;
  sold: number;
  held: number;
  avgCost: number;
  boughtCost: number;
  soldProceeds: number;
  realized: number;
  cycleStart: string | null;
  /** below the channel (the last close was under belowClose) */
  below: boolean;
  /** above the channel (the last close was over the upper bound): recorded only */
  above: boolean;
  lastDate: string | null;
}
export const initialState = (c: AlabChannelConfig = ALAB_CHANNEL_V1): ChannelState => ({
  version: c.version, cycle: 0, open: false, X: null, buysFilled: [], sellsFilled: [], bought: 0, sold: 0, held: 0, avgCost: 0, boughtCost: 0, soldProceeds: 0, realized: 0, cycleStart: null, below: false, above: false, lastDate: null,
});

export interface Bar { d: string; o: number; h: number; l: number; c: number }

/** Room the portfolio caps leave for one dollar-sized buy (no stop): the position, strategy, cash-floor and one-stock caps. */
export type DollarCap = 'tranche' | 'position cap' | 'sleeve full' | 'cash floor' | 'stock cap' | 'portfolio paused';
export interface DollarSize { shares: number; binding: DollarCap; limits: Partial<Record<DollarCap, number>>; skip?: string }

const pctTxt = (x: number) => `${Math.round(x * 1000) / 10}%`;
/**
 * Shares for one tranche: the tranche's dollars at the fill price, then the smallest of the portfolio limits that apply to
 * a buy without a stop (the same formulas as sizeEntry in core/portfolio.ts; the risk-per-trade and open-risk limits need a
 * stop and do not apply, and this sleeve's open risk counts as 0). Caps are read, never changed.
 */
export function sizeTranche(book: Book, q: { sleeve: string; symbol: string; price: number; dollars: number }, A: PortfolioAlloc): DollarSize {
  if (book.paused) return { shares: 0, binding: 'portfolio paused', limits: {}, skip: `portfolio paused (${pctTxt(A.drawdownPause)} drawdown rule)` };
  const E = book.equity, H = book.holdings;
  const sum = (f: (h: Holding) => boolean, g: (h: Holding) => number) => H.filter(f).reduce((s, h) => s + g(h), 0);
  const reservedCost = sum((h) => !!h.reserved, (h) => h.cost);
  const sh = (dollars: number) => Math.max(0, Math.floor(dollars / q.price + 1e-9));
  const limits: DollarSize['limits'] = {
    tranche: sh(q.dollars),
    'position cap': sh(E * A.maxPositionPct),
    'sleeve full': sh(E * A.maxSleevePct - sum((h) => h.sleeve === q.sleeve, (h) => h.cost)),
    'cash floor': sh(book.cash - reservedCost - E * (1 - A.maxDeployedPct)),
    'stock cap': sh(E * A.maxStockPct - sum((h) => h.symbol === q.symbol, (h) => h.value)),
  };
  // the tranche itself binds when no cap cuts it; otherwise the tightest cap (portfolio-level caps first on ties)
  const order: DollarCap[] = ['sleeve full', 'cash floor', 'stock cap', 'position cap'];
  let binding: DollarCap = 'tranche', shares = limits.tranche as number;
  for (const k of order) { const v = limits[k]; if (v != null && v < shares) { shares = v; binding = k; } }
  const out: DollarSize = { shares, binding, limits };
  if (shares < 1) {
    out.skip = binding === 'sleeve full' ? `sleeve full (${pctTxt(A.maxSleevePct)} of equity per strategy)`
      : binding === 'cash floor' ? `cash floor (keep at least ${pctTxt(1 - A.maxDeployedPct)} in cash)`
      : binding === 'stock cap' ? `stock cap (${pctTxt(A.maxStockPct)} in one stock across sleeves)`
      : binding === 'position cap' ? `position cap (${pctTxt(A.maxPositionPct)} per trade) allows less than 1 share`
      : 'the tranche\'s dollars buy less than 1 share';
  }
  return out;
}

export type ChannelEvent =
  | { kind: 'buy'; tranche: string; level: number; raw: number; price: number; shares: number; dollars: number; binding: DollarCap; limits: DollarSize['limits']; X: number; equity: number; cycle: number; newCycle: boolean; shrunk: boolean }
  | { kind: 'sell'; tranche: string; level: number; raw: number; price: number; shares: number; dollars: number; pnl: number; cycle: number; all: boolean }
  | { kind: 'skip'; tranche: string; level: number; reason: string; cycle: number }
  | { kind: 'state'; what: 'below-entered' | 'below-cleared' | 'above-entered' | 'above-cleared' | 'cycle-complete' | 'cycle-start'; close: number; cycle: number; note: string; summary?: { bought: number; sold: number; boughtCost: number; soldProceeds: number; realized: number; days: number; start: string; end: string } };

export interface DayEnv {
  /** portfolio equity and the book for sizing (this sleeve's own holding included) */
  book: Book;
  alloc: PortfolioAlloc;
  costPerSide: number;
  /** the tier registry says the sleeve may open new buys (false = retired: hold, keep selling by the ladder) */
  canBuy: boolean;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);

/**
 * One completed session. Order inside the session: buys (each touched, unfilled tranche, B1 first), then sells (each
 * touched, unfilled tranche, S1 first) unless a buy level was touched this session (the same-session rule), then the
 * close updates the below / above flags. Returns the new state and the events to apply (fills, skips, state changes).
 */
export function stepChannelDay(prev: ChannelState, bar: Bar, env: DayEnv, c: AlabChannelConfig = ALAB_CHANNEL_V1): { state: ChannelState; events: ChannelEvent[] } {
  const s: ChannelState = { ...prev, buysFilled: [...prev.buysFilled], sellsFilled: [...prev.sellsFilled] };
  const ev: ChannelEvent[] = [];
  if (bar.d < c.forwardFrom || (prev.lastDate && bar.d <= prev.lastDate)) return { state: prev, events: [] };
  const cost = env.costPerSide;

  // 1) buys: not while below the channel (from the previous close)
  let buyTouched = false;
  for (const t of c.buys) {
    if (s.buysFilled.includes(t.id) || !(bar.l <= t.level)) continue;
    buyTouched = true;
    const cyc = s.open ? s.cycle : s.cycle + 1;
    if (s.below) { ev.push({ kind: 'skip', tranche: t.id, level: t.level, reason: `below the channel (last close under ${c.belowClose}): no new buys`, cycle: cyc }); continue; }
    if (!env.canBuy) { ev.push({ kind: 'skip', tranche: t.id, level: t.level, reason: 'strategy retired: no new buys (holds and keeps selling by the ladder)', cycle: cyc }); continue; }
    const raw = Math.min(t.level, bar.o);
    const price = raw * (1 + cost);
    const newCycle = !s.open;
    const X = newCycle ? c.allocPct * env.book.equity : (s.X as number);
    const z = sizeTranche(env.book, { sleeve: c.id, symbol: c.symbol, price, dollars: X * c.trancheFrac }, env.alloc);
    if (z.shares < 1) { ev.push({ kind: 'skip', tranche: t.id, level: t.level, reason: z.skip ?? 'no room', cycle: cyc }); continue; }
    if (newCycle) {
      s.cycle += 1; s.open = true; s.X = X; s.cycleStart = bar.d; s.bought = 0; s.sold = 0; s.boughtCost = 0; s.soldProceeds = 0; s.realized = 0; s.held = 0; s.avgCost = 0; s.sellsFilled = [];
      ev.push({ kind: 'state', what: 'cycle-start', close: bar.c, cycle: s.cycle, note: `cycle ${s.cycle} starts: X = $${X.toFixed(2)} (${pctTxt(c.allocPct)} of equity $${env.book.equity.toFixed(2)})` });
    }
    const dollars = z.shares * price;
    s.avgCost = (s.held * s.avgCost + dollars) / (s.held + z.shares);
    s.held += z.shares; s.bought += z.shares; s.boughtCost += dollars;
    s.buysFilled.push(t.id);
    // the book sees the fill (cash spent, holding grows) so the next tranche in the same session is sized against it
    env.book.cash -= dollars;
    const h = env.book.holdings.find((x) => x.sleeve === c.id && x.symbol === c.symbol && !x.reserved);
    if (h) { h.cost += dollars; h.value += z.shares * bar.c; } else env.book.holdings.push({ sleeve: c.id, symbol: c.symbol, cost: dollars, value: z.shares * bar.c, risk: 0, intraday: false });
    const want = Math.floor((X * c.trancheFrac) / price + 1e-9);
    ev.push({ kind: 'buy', tranche: t.id, level: t.level, raw, price, shares: z.shares, dollars, binding: z.binding, limits: z.limits, X, equity: env.book.equity, cycle: s.cycle, newCycle, shrunk: z.shares < want });
  }

  // 2) sells: only while shares are held, not while below the channel, not in a session that touched an unfilled buy level
  if (s.held > 0 && !s.below) {
    const touched = c.sells.filter((t) => !s.sellsFilled.includes(t.id) && bar.h >= t.level);
    if (touched.length && buyTouched) {
      for (const t of touched) ev.push({ kind: 'skip', tranche: t.id, level: t.level, reason: 'same-session rule: this session also touched an unfilled buy level; sells can fill from the next session', cycle: s.cycle });
    } else {
      for (const t of touched) {
        if (s.held <= 0) break;
        const last = t.id === c.sells[c.sells.length - 1].id || s.sellsFilled.length + 1 >= s.buysFilled.length;
        const unit = Math.floor(s.bought / Math.max(1, s.buysFilled.length) + 1e-9);
        const shares = last ? s.held : Math.min(s.held, Math.max(1, unit));
        const raw = Math.max(t.level, bar.o);
        const price = raw * (1 - cost);
        const pnl = shares * (price - s.avgCost);
        s.held -= shares; s.sold += shares; s.soldProceeds += shares * price; s.realized += pnl;
        s.sellsFilled.push(t.id);
        ev.push({ kind: 'sell', tranche: t.id, level: t.level, raw, price, shares, dollars: shares * price, pnl, cycle: s.cycle, all: s.held === 0 });
      }
      if (s.open && s.held === 0) {
        const summary = { bought: s.bought, sold: s.sold, boughtCost: s.boughtCost, soldProceeds: s.soldProceeds, realized: s.realized, days: daysBetween(s.cycleStart ?? bar.d, bar.d), start: s.cycleStart ?? bar.d, end: bar.d };
        ev.push({ kind: 'state', what: 'cycle-complete', close: bar.c, cycle: s.cycle, note: `cycle ${s.cycle} complete: bought ${s.bought}, sold ${s.sold}, realized $${s.realized.toFixed(2)} in ${summary.days} days; the ladders reset`, summary });
        Object.assign(s, { open: false, X: null, buysFilled: [], sellsFilled: [], avgCost: 0 });
      }
    }
  }

  // 3) the close: below / above the channel
  if (bar.c < c.belowClose && !s.below) { s.below = true; ev.push({ kind: 'state', what: 'below-entered', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, under ${c.belowClose}: below the channel; no new buys, holding` }); }
  else if (bar.c >= c.belowClose && s.below) { s.below = false; ev.push({ kind: 'state', what: 'below-cleared', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, back at or above ${c.belowClose}: adding resumes next session` }); }
  if (bar.c > c.channel.high && !s.above) { s.above = true; ev.push({ kind: 'state', what: 'above-entered', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, above ${c.channel.high}: breakout above the channel (sells keep filling by the ladder; no buying a breakout)` }); }
  else if (bar.c <= c.channel.high && s.above) { s.above = false; ev.push({ kind: 'state', what: 'above-cleared', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, back inside the channel` }); }
  s.lastDate = bar.d;
  return { state: s, events: ev };
}

/** Plain one-line text for a fill / skip / state event (the ledger memo and the log). */
export function eventText(e: ChannelEvent, c: AlabChannelConfig = ALAB_CHANNEL_V1): string {
  if (e.kind === 'buy') return `${c.short} ${e.tranche} (≤ ${e.level}) cycle ${e.cycle}: buy ${e.shares} ${c.symbol} @ ${e.price.toFixed(2)}${e.raw < e.level ? ' (opened below the level)' : ''}; $${e.dollars.toFixed(2)} of a $${(e.X * c.trancheFrac).toFixed(2)} tranche${e.shrunk ? ` (shrunk by the ${e.binding})` : ''}`;
  if (e.kind === 'sell') return `${c.short} ${e.tranche} (≥ ${e.level}) cycle ${e.cycle}: sell ${e.shares} ${c.symbol} @ ${e.price.toFixed(2)}${e.raw > e.level ? ' (opened above the level)' : ''}; ${e.pnl >= 0 ? '+' : '−'}$${Math.abs(e.pnl).toFixed(2)}${e.all ? '; position closed' : ''}`;
  if (e.kind === 'skip') return `${c.short} ${e.tranche} (${e.level}) skipped: ${e.reason}`;
  return `${c.short}: ${e.note}`;
}
