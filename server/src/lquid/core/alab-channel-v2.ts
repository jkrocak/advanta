/**
 * alab_channel@2.0.0 (docs/ALAB-CHANNEL.md): the ALAB channel as one package of two ladders, paper only, a sleeve of the
 * shared portfolio. Replaces 1.0.0 (which never traded) before the first forward session.
 *
 * Requested by Jeremy, Wed Dec 16 2026, 3:03 PM CT: small intraday trades plus bigger daily trades in one package, to
 * see how much of ALAB's sideways action can be captured. Levels locked at creation; judged only by forward paper trading.
 *   Reason: Jeremy asked for an ALAB channel test (v2: capture the intraday swings too).
 *   Goal:   see how much of ALAB's sideways action laddering can capture in forward paper trading.
 *   Exit:   retire the sleeve (tier registry, audit-logged) if the channel breaks down for good or Jeremy ends the test.
 *
 * - X = 15% of equity, fixed when the first buy of a cycle fills (a cycle = the sleeve going from no shares to no shares).
 *   Half for each layer; 4 slices per layer of 25% of the half = 12.5% of X. Fractional shares (4 decimals), like the
 *   session model's units; a slice under $10 is skipped.
 * - Daily layer (bigger swings), on the completed daily bar in the nightly: v1's ladder (D1-D4 at 205/195/185/175, sells
 *   218/229/240/250, selling unit, same-session rule), on this layer's own shares; its ladder resets when it is flat.
 * - 4-hour layer (smaller swings), on lquid's 4-hour bars (09:30-13:30 and 13:30-16:00 ET, built from the 1h bars) in the
 *   market-hours intraday job: slice H1-H4 buys on a 4h close at or below 210/200/190/180 (fill at that close) and sells its
 *   own shares on a 4h close at or above min(its buy close + 4.5%, 240); then it can buy again from the next 4h bar.
 * - A daily close under 175 pauses every new buy in both layers and holds (no selling) until a daily close back at or above 175.
 * - No stop loss. Dollar sizing inside the portfolio caps (never changed); open risk counts 0.
 * Pure functions, no I/O: the nightly and the intraday job apply the events (paper.service.ts).
 */
import { RISK_RAILS } from './strategies';
import { Book, Holding, PortfolioAlloc } from './portfolio';
import { ALAB_CHANNEL_ID, Tranche } from './alab-channel';

const deepFreeze = <T>(o: T): T => {
  Object.values(o as any).forEach((v) => v && typeof v === 'object' && !Object.isFrozen(v) && deepFreeze(v));
  return Object.freeze(o);
};

export const ALAB_CHANNEL_V2 = deepFreeze({
  kind: 'alab_channel',
  id: ALAB_CHANNEL_ID,
  version: '2.0.0',
  name: 'ALAB channel ladder',
  short: 'ALAB channel',
  rung: 'daily',
  locked: true,
  noDesk: true,
  symbol: 'ALAB',
  forwardFrom: '2026-12-17',
  channel: { low: 175, high: 240, mid: 207.5, since: '2026-11-05' },
  allocPct: 0.15,
  /** each layer's share of X, and each slice's share of its layer: 0.5 x 0.25 = 12.5% of X */
  layerFrac: 0.5,
  sliceFrac: 0.25,
  /** fractional shares, rounded down to this many decimals; a slice worth less than minDollars is skipped */
  shareDecimals: 4,
  minDollars: 10,
  belowClose: 175,
  daily: {
    buys: [{ id: 'D1', level: 205 }, { id: 'D2', level: 195 }, { id: 'D3', level: 185 }, { id: 'D4', level: 175 }] as Tranche[],
    sells: [{ id: 'S1', level: 218 }, { id: 'S2', level: 229 }, { id: 'S3', level: 240 }, { id: 'S4', level: 250 }] as Tranche[],
  },
  h4: {
    buys: [{ id: 'H1', level: 210 }, { id: 'H2', level: 200 }, { id: 'H3', level: 190 }, { id: 'H4', level: 180 }] as Tranche[],
    takeProfitPct: 0.045,
    sellCap: 240,
  },
  source: [
    'Jeremy, Wed Dec 16 2026, 2:23 PM CT (v1) and 3:03 PM CT (v2): ALAB has traded in a sideways channel since Nov 5, 2026. v2 puts small 4-hour trades and bigger daily trades into one package. No stop loss: he is happy to hold ALAB long term.',
    'Channel from the daily bars (Yahoo, read Dec 16): upper bound 240 (Nov 11 high 237.76, Nov 19 high 240.05, Dec 1 high 232.45), lower bound 175 (Nov 5 low 177.61, Nov 20 low 176.78, Dec 11 low 174.36; the Nov 25 wick to 167.14 closed back at 190.34), midline 207.5.',
    'Levels set from the channel\'s structure and locked on Dec 16, 2026. Nothing was tuned on past results and no historical simulation was run. Judged only by forward paper trading. Version 1.0.0 (daily ladder only) never traded; 2.0.0 replaced it before the first forward session.',
    'Reason: Jeremy asked for an ALAB channel test. Goal: see how much of ALAB\'s sideways action laddering can capture in forward paper trading. Exit: retire the sleeve if the channel breaks down for good or Jeremy ends the test.',
  ],
  rulesText: {
    entry: [
      'ALAB only, long only. Channel 175 to 240, midline 207.5 (since Nov 5, 2026).',
      'X = 15% of portfolio equity (the one-stock cap), fixed when the first buy of a cycle fills. Half for the daily layer, half for the 4-hour layer; each layer has 4 slices of 12.5% of X. Fractional shares.',
      'Daily layer: buy D1 when ALAB trades at or below 205, D2 at 195, D3 at 185, D4 at 175 (the day\'s low reaches it). Fill at the level, or at the open if it opens below. Each fills once until this layer is flat again.',
      '4-hour layer (09:30-13:30 and 13:30-16:00 ET bars): slice H1 buys on a 4-hour close at or below 210, H2 at 200, H3 at 190, H4 at 180, filled at that close. A slice holds one buy at a time.',
      'A daily close under 175 pauses every new buy in both layers (hold, no selling) until a daily close back at or above 175.',
      'Sized by dollars (there is no stop), inside the portfolio\'s position, strategy, cash-floor and one-stock caps; a cap can shrink or skip a slice (logged). Counts 0 toward the open-risk cap.',
    ],
    exit: [
      'Daily layer: sell S1 at 218, S2 at 229, S3 at 240, S4 at 250 (everything left in this layer); each = this layer\'s shares bought / its buys filled. If a session touches an unfilled buy and sell level, the buys fill and it sells nothing that session.',
      '4-hour layer: each slice sells its own shares on a 4-hour close at or above its buy close + 4.5%, or 240 if that is lower; from the next 4-hour bar it can buy again at its level.',
      'No stop loss, no trailing stop, no time stop. If ALAB breaks down, the shares are held.',
      'A cycle ends when the sleeve holds no shares; the next buy starts a new cycle with a new X.',
    ],
    notes: [
      'The layers keep their own shares: neither sells the other\'s. 5 bp cost per side like every paper strategy.',
      'Forward paper only, from Dec 17, 2026. Version 2.0.0; any change is a new version in its own sleeve.',
      'No stop means no 1R: trades show dollars and percent, not R.',
    ],
  },
  exit: { stopLossPct: null as unknown as number, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: null },
  risk: RISK_RAILS,
});
export type AlabV2Config = typeof ALAB_CHANNEL_V2;
export const alabV2Key = () => `${ALAB_CHANNEL_V2.id}@${ALAB_CHANNEL_V2.version}`;

export interface Slice { held: number; cost: number; buyClose: number; target: number; at: string }
export interface StateV2 {
  version: '2.0.0';
  cycle: number;
  open: boolean;
  X: number | null;
  cycleStart: string | null;
  below: boolean;
  above: boolean;
  /** last daily session processed (nightly) and last 4h bar processed (intraday job, bar start epoch ms) */
  lastDate: string | null;
  lastT4h: number;
  daily: { buysFilled: string[]; sellsFilled: string[]; bought: number; held: number; cost: number };
  h4: Record<string, Slice | null>;
  /** the open cycle's totals (both layers) */
  totals: { bought: number; boughtCost: number; sold: number; soldProceeds: number; realized: number };
}
export const initialV2 = (): StateV2 => ({
  version: '2.0.0', cycle: 0, open: false, X: null, cycleStart: null, below: false, above: false, lastDate: null, lastT4h: 0,
  daily: { buysFilled: [], sellsFilled: [], bought: 0, held: 0, cost: 0 },
  h4: { H1: null, H2: null, H3: null, H4: null },
  totals: { bought: 0, boughtCost: 0, sold: 0, soldProceeds: 0, realized: 0 },
});
/** A stored state that is not 2.0.0's (v1 never traded) starts fresh. */
export const loadV2 = (x: any): StateV2 => (x && x.version === '2.0.0' ? structuredClone(x) : initialV2());
export const heldOf = (s: StateV2) => s.daily.held + Object.values(s.h4).reduce((a, x) => a + (x?.held ?? 0), 0);
export const heldCostOf = (s: StateV2) => s.daily.cost + Object.values(s.h4).reduce((a, x) => a + (x?.cost ?? 0), 0);

export type Layer = 'daily' | '4h';
export type SliceCap = 'slice' | 'position cap' | 'sleeve full' | 'cash floor' | 'stock cap' | 'portfolio paused';
export type V2Event =
  | { kind: 'buy'; layer: Layer; slice: string; level: number; raw: number; price: number; shares: number; dollars: number; binding: SliceCap; X: number; equity: number; cycle: number; shrunk: boolean }
  | { kind: 'sell'; layer: Layer; slice: string; level: number; raw: number; price: number; shares: number; dollars: number; pnl: number; cycle: number }
  | { kind: 'skip'; layer: Layer; slice: string; level: number; reason: string; cycle: number }
  | { kind: 'state'; what: 'below-entered' | 'below-cleared' | 'above-entered' | 'above-cleared' | 'cycle-start' | 'cycle-complete' | 'daily-reset'; close: number; cycle: number; note: string; summary?: { bought: number; sold: number; boughtCost: number; soldProceeds: number; realized: number; days: number; start: string; end: string } };

export interface EnvV2 { book: Book; alloc: PortfolioAlloc; costPerSide: number; canBuy: boolean }

const pctTxt = (x: number) => `${Math.round(x * 1000) / 10}%`;
const floorTo = (x: number, dp: number) => Math.floor(x * 10 ** dp + 1e-9) / 10 ** dp;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);

/** Fractional shares for one slice: its dollars, cut by the portfolio caps that apply without a stop (read, never changed). */
export function sizeSlice(book: Book, q: { price: number; dollars: number }, A: PortfolioAlloc, c: AlabV2Config = ALAB_CHANNEL_V2): { shares: number; binding: SliceCap; skip?: string } {
  if (book.paused) return { shares: 0, binding: 'portfolio paused', skip: `portfolio paused (${pctTxt(A.drawdownPause)} drawdown rule)` };
  const E = book.equity, H = book.holdings;
  const sum = (f: (h: Holding) => boolean, g: (h: Holding) => number) => H.filter(f).reduce((s, h) => s + g(h), 0);
  const room: [SliceCap, number][] = [
    ['sleeve full', E * A.maxSleevePct - sum((h) => h.sleeve === c.id, (h) => h.cost)],
    ['cash floor', book.cash - sum((h) => !!h.reserved, (h) => h.cost) - E * (1 - A.maxDeployedPct)],
    ['stock cap', E * A.maxStockPct - sum((h) => h.symbol === c.symbol, (h) => h.value)],
    ['position cap', E * A.maxPositionPct],
  ];
  let binding: SliceCap = 'slice', dollars = q.dollars;
  for (const [k, v] of room) if (v < dollars) { dollars = v; binding = k; }
  const shares = floorTo(Math.max(0, dollars) / q.price, c.shareDecimals);
  if (shares * q.price < c.minDollars) {
    const skip = binding === 'slice' ? `the slice is under $${c.minDollars}` : binding === 'sleeve full' ? `sleeve full (${pctTxt(A.maxSleevePct)} of equity per strategy)` : binding === 'cash floor' ? `cash floor (keep at least ${pctTxt(1 - A.maxDeployedPct)} in cash)` : binding === 'stock cap' ? `stock cap (${pctTxt(A.maxStockPct)} in one stock across sleeves)` : `position cap (${pctTxt(A.maxPositionPct)} per trade)`;
    return { shares: 0, binding, skip: `${skip}: under $${c.minDollars} of room` };
  }
  return { shares, binding };
}

function bookAdd(env: EnvV2, c: AlabV2Config, dollars: number, value: number) {
  env.book.cash -= dollars;
  const h = env.book.holdings.find((x) => x.sleeve === c.id && x.symbol === c.symbol && !x.reserved);
  if (h) { h.cost += dollars; h.value += value; } else env.book.holdings.push({ sleeve: c.id, symbol: c.symbol, cost: dollars, value, risk: 0, intraday: false });
}

/** One buy for a slice of a layer: starts the cycle (X) if the sleeve is flat; returns the event or a skip. */
function buySlice(s: StateV2, env: EnvV2, c: AlabV2Config, layer: Layer, slice: string, level: number, raw: number, mark: number, when: string, ev: V2Event[]): number {
  const cyc = s.open ? s.cycle : s.cycle + 1;
  if (s.below) { ev.push({ kind: 'skip', layer, slice, level, reason: `below the channel (last daily close under ${c.belowClose}): no new buys`, cycle: cyc }); return 0; }
  if (!env.canBuy) { ev.push({ kind: 'skip', layer, slice, level, reason: 'strategy retired: no new buys (holds and keeps selling by its rules)', cycle: cyc }); return 0; }
  const price = raw * (1 + env.costPerSide);
  const X = s.open ? (s.X as number) : c.allocPct * env.book.equity;
  const want = X * c.layerFrac * c.sliceFrac;
  const z = sizeSlice(env.book, { price, dollars: want }, env.alloc, c);
  if (z.shares <= 0) { ev.push({ kind: 'skip', layer, slice, level, reason: z.skip ?? 'no room', cycle: cyc }); return 0; }
  if (!s.open) {
    Object.assign(s, { cycle: s.cycle + 1, open: true, X, cycleStart: when.slice(0, 10), totals: { bought: 0, boughtCost: 0, sold: 0, soldProceeds: 0, realized: 0 } });
    ev.push({ kind: 'state', what: 'cycle-start', close: mark, cycle: s.cycle, note: `cycle ${s.cycle} starts: X = $${X.toFixed(2)} (${pctTxt(c.allocPct)} of equity $${env.book.equity.toFixed(2)}); $${(X * c.layerFrac * c.sliceFrac).toFixed(2)} a slice` });
  }
  const dollars = z.shares * price;
  s.totals.bought += z.shares; s.totals.boughtCost += dollars;
  bookAdd(env, c, dollars, z.shares * mark);
  ev.push({ kind: 'buy', layer, slice, level, raw, price, shares: z.shares, dollars, binding: z.binding, X, equity: env.book.equity, cycle: s.cycle, shrunk: z.binding !== 'slice' });
  return z.shares;
}

function sellShares(s: StateV2, env: EnvV2, layer: Layer, slice: string, level: number, raw: number, shares: number, costBasis: number, ev: V2Event[]) {
  const price = raw * (1 - env.costPerSide);
  const dollars = shares * price, pnl = dollars - costBasis;
  s.totals.sold += shares; s.totals.soldProceeds += dollars; s.totals.realized += pnl;
  env.book.cash += dollars;
  ev.push({ kind: 'sell', layer, slice, level, raw, price, shares, dollars, pnl, cycle: s.cycle });
}

/** After sells: the cycle ends when the sleeve holds nothing (X resets). */
function closeCycleIfFlat(s: StateV2, end: string, close: number, ev: V2Event[]) {
  if (!s.open || heldOf(s) > 1e-9) return;
  const t = s.totals;
  const summary = { bought: t.bought, sold: t.sold, boughtCost: t.boughtCost, soldProceeds: t.soldProceeds, realized: t.realized, days: daysBetween(s.cycleStart ?? end, end), start: s.cycleStart ?? end, end: end.slice(0, 10) };
  ev.push({ kind: 'state', what: 'cycle-complete', close, cycle: s.cycle, note: `cycle ${s.cycle} complete: realized $${t.realized.toFixed(2)} in ${summary.days} days; X resets`, summary });
  Object.assign(s, { open: false, X: null });
}

/** The daily layer on one completed session (nightly), then the close's below / above flags. v1's ladder on this layer's shares. */
export function stepDailyV2(prev: StateV2, bar: { d: string; o: number; h: number; l: number; c: number }, env: EnvV2, c: AlabV2Config = ALAB_CHANNEL_V2): { state: StateV2; events: V2Event[] } {
  if (bar.d < c.forwardFrom || (prev.lastDate && bar.d <= prev.lastDate)) return { state: prev, events: [] };
  const s: StateV2 = structuredClone(prev);
  const ev: V2Event[] = [];
  const L = s.daily;
  let buyTouched = false;
  for (const t of c.daily.buys) {
    if (L.buysFilled.includes(t.id) || !(bar.l <= t.level)) continue;
    buyTouched = true;
    const raw = Math.min(t.level, bar.o);
    const n = buySlice(s, env, c, 'daily', t.id, t.level, raw, bar.c, bar.d, ev);
    if (n > 0) { const e = ev[ev.length - 1] as Extract<V2Event, { kind: 'buy' }>; L.buysFilled.push(t.id); L.bought += n; L.held += n; L.cost += e.dollars; }
  }
  if (L.held > 0 && !s.below) {
    const touched = c.daily.sells.filter((t) => !L.sellsFilled.includes(t.id) && bar.h >= t.level);
    if (touched.length && buyTouched) {
      for (const t of touched) ev.push({ kind: 'skip', layer: 'daily', slice: t.id, level: t.level, reason: 'same-session rule: this session also touched an unfilled daily buy level; sells can fill from the next session', cycle: s.cycle });
    } else {
      for (const t of touched) {
        if (L.held <= 1e-9) break;
        const last = t.id === c.daily.sells[c.daily.sells.length - 1].id || L.sellsFilled.length + 1 >= L.buysFilled.length;
        const unit = floorTo(L.bought / Math.max(1, L.buysFilled.length), c.shareDecimals);
        const shares = last ? L.held : Math.min(L.held, unit);
        const basis = L.cost * (shares / L.held);
        sellShares(s, env, 'daily', t.id, t.level, Math.max(t.level, bar.o), shares, basis, ev);
        L.held = last ? 0 : floorTo(L.held - shares, c.shareDecimals + 2); L.cost = L.held > 0 ? L.cost - basis : 0;
        L.sellsFilled.push(t.id);
      }
      if (L.held <= 1e-9 && L.buysFilled.length) {
        ev.push({ kind: 'state', what: 'daily-reset', close: bar.c, cycle: s.cycle, note: 'daily layer sold out: its ladder resets' });
        s.daily = { buysFilled: [], sellsFilled: [], bought: 0, held: 0, cost: 0 };
      }
      closeCycleIfFlat(s, bar.d, bar.c, ev);
    }
  }
  if (bar.c < c.belowClose && !s.below) { s.below = true; ev.push({ kind: 'state', what: 'below-entered', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, under ${c.belowClose}: below the channel; no new buys in either layer, holding` }); }
  else if (bar.c >= c.belowClose && s.below) { s.below = false; ev.push({ kind: 'state', what: 'below-cleared', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, back at or above ${c.belowClose}: buying resumes` }); }
  if (bar.c > c.channel.high && !s.above) { s.above = true; ev.push({ kind: 'state', what: 'above-entered', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, above ${c.channel.high}: breakout above the channel (sells keep filling; no buying a breakout)` }); }
  else if (bar.c <= c.channel.high && s.above) { s.above = false; ev.push({ kind: 'state', what: 'above-cleared', close: bar.c, cycle: s.cycle, note: `closed ${bar.c.toFixed(2)}, back inside the channel` }); }
  s.lastDate = bar.d;
  return { state: s, events: ev };
}

/** The 4-hour layer on one completed 4h bar (intraday job): sells first (each slice its own shares), then buys at the close. */
export function step4hV2(prev: StateV2, bar: { t: number; d: string; s: string; c: number }, env: EnvV2, c: AlabV2Config = ALAB_CHANNEL_V2): { state: StateV2; events: V2Event[] } {
  if (bar.s < c.forwardFrom || bar.t <= prev.lastT4h) return { state: prev, events: [] };
  const s: StateV2 = structuredClone(prev);
  const ev: V2Event[] = [];
  const soldNow = new Set<string>();
  if (!s.below) {
    for (const t of c.h4.buys) {
      const x = s.h4[t.id];
      if (!x || x.held <= 0 || bar.c < x.target) continue;
      sellShares(s, env, '4h', t.id, x.target, bar.c, x.held, x.cost, ev);
      s.h4[t.id] = null;
      soldNow.add(t.id);
    }
    closeCycleIfFlat(s, bar.d, bar.c, ev);
  }
  for (const t of c.h4.buys) {
    // a slice that sold on this bar buys again from a later bar ("can re-buy later"): never sell and re-buy at the same close
    if (s.h4[t.id] || soldNow.has(t.id) || bar.c > t.level) continue;
    const n = buySlice(s, env, c, '4h', t.id, t.level, bar.c, bar.c, bar.d, ev);
    if (n > 0) {
      const e = ev[ev.length - 1] as Extract<V2Event, { kind: 'buy' }>;
      s.h4[t.id] = { held: n, cost: e.dollars, buyClose: bar.c, target: Math.min(bar.c * (1 + c.h4.takeProfitPct), c.h4.sellCap), at: bar.d };
    }
  }
  s.lastT4h = bar.t;
  return { state: s, events: ev };
}

/** One line per event (ledger memo and log). */
export function textV2(e: V2Event, c: AlabV2Config = ALAB_CHANNEL_V2): string {
  const L = (l: Layer) => (l === 'daily' ? 'daily' : '4h');
  if (e.kind === 'buy') return `${c.short} ${L(e.layer)} ${e.slice} (≤ ${e.level}) cycle ${e.cycle}: buy ${e.shares} ${c.symbol} @ ${e.price.toFixed(2)}${e.layer === 'daily' && e.raw < e.level ? ' (opened below the level)' : ''}; $${e.dollars.toFixed(2)}${e.shrunk ? ` (cut by the ${e.binding})` : ''}`;
  if (e.kind === 'sell') return `${c.short} ${L(e.layer)} ${e.slice} (≥ ${e.level.toFixed(2)}) cycle ${e.cycle}: sell ${e.shares} ${c.symbol} @ ${e.price.toFixed(2)}; ${e.pnl >= 0 ? '+' : '−'}$${Math.abs(e.pnl).toFixed(2)}`;
  if (e.kind === 'skip') return `${c.short} ${L(e.layer)} ${e.slice} (${e.level}) skipped: ${e.reason}`;
  return `${c.short}: ${e.note}`;
}
