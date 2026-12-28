/**
 * LQ-18: the liquidity reading recorded on every buy signal (liquidity_read@1.0.0). docs/LIQUIDITY-CHECK.md has the
 * reason, goal, exit and the rules in plain words.
 *
 * MEASUREMENT ONLY. Nothing here blocks, resizes or changes an order: the verdict (pass / caution / would-veto) is what
 * the check WOULD say, recorded next to the news, shelf, volume and skeptic checks so forward results can show whether
 * it would have avoided losers. Whether it ever becomes a veto is a separate review (LQ-19).
 *
 * Estimated structural liquidity from price and volume bars (not Level 2), per timeframe: monthly and weekly (completed
 * periods only, built from the daily bars), daily (up to the signal bar), 4-hour and 1-hour (completed bars from the
 * intraday job's stored 1h bars, when it has them). Only bars that ended before the decision are read.
 *
 * The level rules are the liquidity map's (LQ-17, client/src/lib/liquidity.ts), which use the Flow view's swing and
 * order-block formulas. This is its own copy next to the trading code: trading never reads the Flow view or the client.
 * Pure functions, no I/O, no randomness: the same bars always give the same reading. Change a rule only with a written
 * reason and a new version.
 */
import { Bar } from './types';
import { periodBars } from './cipher';
import { derive4h, hourBarEnd, IBar } from './intraday';

export const LIQ_READ_RULES = Object.freeze({
  version: 'liquidity_read@1.0.0',
  /** bars read per timeframe (the newest ones before the decision) */
  window: { month: 60, week: 104, day: 250, '4h': 120, '1h': 140 } as Record<LiqTf, number>,
  /** a timeframe with fewer bars than this is not read */
  minBars: 20,
  swingN: 2, // a swing high (low): above (below) the 2 bars on each side, strictly
  obDisplace: 2.0, // order block: a leg of >= 2 x the candle's range that breaks the last confirmed swing
  obMaxLeg: 3,
  volMin: 0.25, // a level's weight: its bar's volume / the median volume, clamped
  volMax: 4,
  swingW: 3, // a swing level counts 3 times
  obW: 2, // an order block counts 2 times its candle's weight
  /** resting levels within this many median bar ranges of the price count toward the pull */
  reachRanges: 6,
  /** pull = (above - below) / (above + below); at or past +-pullMin it points up / down */
  pullMin: 0.2,
  /** a timeframe points up (down) at a score of +2 (-2) or more, out of 3 */
  dirMin: 2,
  /** timeframes compared: higher against lower */
  higher: ['month', 'week'] as LiqTf[],
  lower: ['day', '4h', '1h'] as LiqTf[],
  /** fewer readable timeframes than this: caution, not enough to judge */
  minTfs: 2,
});

export type LiqTf = 'month' | 'week' | 'day' | '4h' | '1h';
export const LIQ_TFS: LiqTf[] = ['month', 'week', 'day', '4h', '1h'];
export type LiqDir = 'up' | 'down' | 'flat';
export type LiqVerdict = 'pass' | 'caution' | 'would_veto';
export type LiqAlign = 'aligned_up' | 'aligned_down' | 'conflict' | 'mixed' | 'unknown';

interface B { d: string; o: number; h: number; l: number; c: number; v: number }
export interface LiqZoneRead { lo: number; hi: number; distPct: number; state?: string }
export interface LiqTfRead {
  tf: LiqTf;
  status: 'ok' | 'not enough bars' | 'no bars';
  bars: number;
  /** the last bar read (its date, or date and time for intraday) */
  last?: string;
  price?: number;
  /** resting estimated liquidity (weighted levels not yet taken) within reach above and below the price */
  above?: number;
  below?: number;
  /** -1 (all below) .. +1 (all above) */
  pull?: number;
  reachPct?: number;
  swingHigh?: LiqZoneRead | null; // nearest untested swing high above
  swingLow?: LiqZoneRead | null; // nearest untested swing low below
  eqHighs?: LiqZoneRead | null; // nearest equal highs above (not taken out)
  eqLows?: LiqZoneRead | null;
  obBull?: LiqZoneRead | null; // nearest live bullish order block at or below
  obBear?: LiqZoneRead | null; // nearest live bearish order block at or above
  vwap?: number | null;
  vsVwapPct?: number | null;
  poc?: number | null;
  vsPocPct?: number | null;
  /** +1 / -1 per rule: pull, VWAP, nearest order block */
  parts?: { pull: number; vwap: number; ob: number };
  score?: number;
  direction?: LiqDir;
}
export interface LiquidityReading {
  v: string;
  symbol: string;
  asOf: string;
  tfs: Partial<Record<LiqTf, LiqTfRead>>;
  higher: LiqDir | null;
  lower: LiqDir | null;
  overall: LiqDir | null;
  alignment: LiqAlign;
  verdict: LiqVerdict;
  reasons: string[];
}

const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const r4 = (x: number | null | undefined) => (x == null || !fin(x) ? null : Math.round(x * 1e4) / 1e4);
const pct = (x: number) => Math.round(x * 1e4) / 100; // a share, as a percent with 2 decimals
const median = (xs: number[]) => { const s = xs.filter(fin).sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
const clean = (bars: B[]) => bars.filter((b) => b && fin(b.o) && fin(b.h) && fin(b.l) && fin(b.c) && b.h >= b.l);

/** swing highs and lows: strictly above (below) the N bars on each side */
export function swingsOf(b: B[], N = LIQ_READ_RULES.swingN) {
  const highs: { i: number; p: number }[] = [], lows: { i: number; p: number }[] = [];
  for (let i = N; i < b.length - N; i++) {
    let hi = true, lo = true;
    for (let k = 1; k <= N; k++) { if (!(b[i].h > b[i - k].h && b[i].h > b[i + k].h)) hi = false; if (!(b[i].l < b[i - k].l && b[i].l < b[i + k].l)) lo = false; }
    if (hi) highs.push({ i, p: b[i].h });
    if (lo) lows.push({ i, p: b[i].l });
  }
  return { highs, lows };
}

export interface ObRead { side: 'bull' | 'bear'; low: number; high: number; k: number; state: 'untested' | 'held' | 'broken' }
/** order blocks bar by bar (the liquidity map's and Flow's rule) */
export function orderBlocksOf(B: B[]): ObRead[] {
  const R = LIQ_READ_RULES;
  const zones: (ObRead & { at: number })[] = [], used = new Set<number>();
  let swH: number | null = null, swL: number | null = null;
  for (let j = 0; j < B.length; j++) {
    const bar = B[j];
    for (const z of zones) {
      if (z.state === 'broken' || z.at >= j) continue;
      const past = z.side === 'bull' ? bar.c < z.low : bar.c > z.high;
      const enters = z.side === 'bull' ? bar.l <= z.high : bar.h >= z.low;
      if (past) z.state = 'broken';
      else if (enters && z.state === 'untested') z.state = 'held';
    }
    if (j >= 4) {
      const i = j - 2, x = B[i], nb = [B[i - 2], B[i - 1], B[i + 1], B[i + 2]];
      if (nb.every((y) => x.h > y.h)) swH = x.h;
      if (nb.every((y) => x.l < y.l)) swL = x.l;
    }
    for (const side of ['bull', 'bear'] as const) {
      const opp = (b: B) => (side === 'bull' ? b.c < b.o : b.c > b.o);
      if (opp(bar)) continue;
      let k = -1;
      for (let q = j - 1; q >= Math.max(0, j - R.obMaxLeg); q--) if (opp(B[q])) { k = q; break; }
      if (k < 0 || used.has(k)) continue;
      const ob = B[k];
      if (ob.h === ob.l || ob.o === ob.c) continue;
      const closes = B.slice(k + 1, j + 1).map((b) => b.c);
      const leg = side === 'bull' ? Math.max(...closes) - ob.c : ob.c - Math.min(...closes);
      const sw = side === 'bull' ? swH : swL;
      const bos = sw != null && (side === 'bull' ? bar.c > sw : bar.c < sw);
      if (leg >= R.obDisplace * (ob.h - ob.l) && bos) { used.add(k); zones.push({ side, low: ob.l, high: ob.h, k, state: 'untested', at: j }); }
    }
  }
  return zones.map(({ at: _at, ...z }) => z);
}

/** volume-profile point of control (28 rows, each bar's volume spread over the rows its range touches); null without volume */
function pocOf(b: B[], n = 28): number | null {
  const k = b.filter((x) => x.v > 0);
  if (!k.length) return null;
  const lo = Math.min(...k.map((x) => x.l)), hi = Math.max(...k.map((x) => x.h));
  if (!(hi > lo)) return null;
  const step = (hi - lo) / n, idx = (p: number) => Math.max(0, Math.min(n - 1, Math.floor((p - lo) / step)));
  const rows = new Array(n).fill(0);
  for (const x of k) { const a = idx(x.l), z = idx(x.h), s = x.v / (z - a + 1); for (let i = a; i <= z; i++) rows[i] += s; }
  let poc = 0;
  for (let i = 1; i < n; i++) if (rows[i] > rows[poc] * (1 + 1e-9)) poc = i; // ties: the lower row (fixed, documented)
  return lo + (poc + 0.5) * step;
}

/** One timeframe's reading from its bars (oldest first, all ended before the decision). */
export function readTimeframe(tf: LiqTf, raw: B[]): LiqTfRead {
  const R = LIQ_READ_RULES;
  const b = clean(raw).slice(-R.window[tf]);
  if (!b.length) return { tf, status: 'no bars', bars: 0 };
  if (b.length < R.minBars) return { tf, status: 'not enough bars', bars: b.length, last: b[b.length - 1].d };
  const n = b.length, price = b[n - 1].c;
  const medV = median(b.map((x) => x.v).filter((v) => v > 0));
  const wOf = (x: B) => (medV > 0 ? Math.max(R.volMin, Math.min(R.volMax, (x.v > 0 ? x.v : 0) / medV)) : 1);
  const { highs, lows } = swingsOf(b);
  const swH = new Set(highs.map((s) => s.i)), swL = new Set(lows.map((s) => s.i));
  const reach = R.reachRanges * median(b.map((x) => x.h - x.l));
  const takenHigh = (i: number) => { for (let j = i + 1; j < n; j++) if (b[j].h >= b[i].h) return true; return false; };
  const takenLow = (i: number) => { for (let j = i + 1; j < n; j++) if (b[j].l <= b[i].l) return true; return false; };

  // resting levels still live at the last bar: each bar's high above and low below the price, swings weigh more
  let above = 0, below = 0;
  for (let i = 0; i < n - 1; i++) {
    const w = wOf(b[i]);
    if (b[i].h > price && b[i].h - price <= reach && !takenHigh(i)) above += w * (swH.has(i) ? R.swingW : 1);
    if (b[i].l < price && price - b[i].l <= reach && !takenLow(i)) below += w * (swL.has(i) ? R.swingW : 1);
  }
  const obs = orderBlocksOf(b).filter((z) => z.state !== 'broken');
  for (const z of obs) {
    const w = R.obW * wOf(b[z.k]);
    if (z.low > price && z.low - price <= reach) above += w;
    else if (z.high < price && price - z.high <= reach) below += w;
  }
  const pull = above + below > 0 ? (above - below) / (above + below) : 0;

  const zoneAbove = (lo: number, hi: number, state?: string): LiqZoneRead => ({ lo: r4(lo)!, hi: r4(hi)!, distPct: pct(Math.max(0, lo - price) / price), ...(state ? { state } : {}) });
  const zoneBelow = (lo: number, hi: number, state?: string): LiqZoneRead => ({ lo: r4(lo)!, hi: r4(hi)!, distPct: pct(Math.max(0, price - hi) / price), ...(state ? { state } : {}) });
  const upSw = highs.filter((s) => s.p > price && !takenHigh(s.i)).sort((x, y) => x.p - y.p)[0];
  const dnSw = lows.filter((s) => s.p < price && !takenLow(s.i)).sort((x, y) => y.p - x.p)[0];
  // equal highs (lows): 2+ untested swing highs (lows) within a quarter of the median bar range of each other
  const tol = 0.25 * median(b.map((x) => x.h - x.l));
  const eq = (sw: { i: number; p: number }[], hi: boolean) => {
    const live = sw.filter((s) => (hi ? s.p > price && !takenHigh(s.i) : s.p < price && !takenLow(s.i))).sort((x, y) => (hi ? x.p - y.p : y.p - x.p));
    for (let a = 0; a + 1 < live.length; a++) if (Math.abs(live[a + 1].p - live[a].p) <= tol) return [Math.min(live[a].p, live[a + 1].p), Math.max(live[a].p, live[a + 1].p)] as const;
    return null;
  };
  const eqh = eq(highs, true), eql = eq(lows, false);
  const bull = obs.filter((z) => z.side === 'bull' && z.low <= price).sort((x, y) => y.high - x.high)[0];
  const bear = obs.filter((z) => z.side === 'bear' && z.high >= price).sort((x, y) => x.low - y.low)[0];
  const bullD = bull ? Math.max(0, price - bull.high) : Infinity, bearD = bear ? Math.max(0, bear.low - price) : Infinity;

  let pv = 0, vv = 0;
  for (const x of b) { const v = x.v > 0 ? x.v : 0; pv += ((x.h + x.l + x.c) / 3) * v; vv += v; }
  const vwap = vv > 0 ? pv / vv : null;
  const poc = pocOf(b);

  const parts = {
    pull: pull >= R.pullMin ? 1 : pull <= -R.pullMin ? -1 : 0,
    vwap: vwap == null ? 0 : price > vwap ? 1 : price < vwap ? -1 : 0,
    ob: bullD === Infinity && bearD === Infinity ? 0 : bullD < bearD && bullD <= reach ? 1 : bearD < bullD && bearD <= reach ? -1 : 0,
  };
  const score = parts.pull + parts.vwap + parts.ob;
  return {
    tf, status: 'ok', bars: n, last: b[n - 1].d, price: r4(price)!,
    above: r4(above)!, below: r4(below)!, pull: r4(pull)!, reachPct: pct(reach / price),
    swingHigh: upSw ? zoneAbove(upSw.p, upSw.p) : null,
    swingLow: dnSw ? zoneBelow(dnSw.p, dnSw.p) : null,
    eqHighs: eqh ? zoneAbove(eqh[0], eqh[1]) : null,
    eqLows: eql ? zoneBelow(eql[0], eql[1]) : null,
    obBull: bull ? zoneBelow(bull.low, bull.high, bull.state) : null,
    obBear: bear ? zoneAbove(bear.low, bear.high, bear.state) : null,
    vwap: r4(vwap), vsVwapPct: vwap ? pct(price / vwap - 1) : null,
    poc: r4(poc), vsPocPct: poc ? pct(price / poc - 1) : null,
    parts, score, direction: score >= R.dirMin ? 'up' : score <= -R.dirMin ? 'down' : 'flat',
  };
}

/** a group of timeframes points the way most of its readable ones do; null when none is readable */
export function groupDir(reads: (LiqTfRead | undefined)[]): LiqDir | null {
  const ok = reads.filter((r): r is LiqTfRead => r?.status === 'ok');
  if (!ok.length) return null;
  const s = ok.reduce((a, r) => a + (r.direction === 'up' ? 1 : r.direction === 'down' ? -1 : 0), 0);
  return s > 0 ? 'up' : s < 0 ? 'down' : 'flat';
}

export function alignmentOf(higher: LiqDir | null, lower: LiqDir | null): LiqAlign {
  if (!higher || !lower) return 'unknown';
  if (higher === lower && higher !== 'flat') return higher === 'up' ? 'aligned_up' : 'aligned_down';
  if ((higher === 'up' && lower === 'down') || (higher === 'down' && lower === 'up')) return 'conflict';
  return 'mixed';
}

const TF_WORD: Record<LiqTf, string> = { month: 'monthly', week: 'weekly', day: 'daily', '4h': '4-hour', '1h': '1-hour' };

/**
 * The verdict for a BUY (recorded only):
 *  - would-veto: the higher timeframes (monthly, weekly) and the lower ones (daily, 4-hour, 1-hour) both point down;
 *  - caution: one of the two groups points down, or fewer than 2 timeframes could be read;
 *  - pass: otherwise.
 */
export function liquidityVerdict(tfs: Partial<Record<LiqTf, LiqTfRead>>): Pick<LiquidityReading, 'higher' | 'lower' | 'overall' | 'alignment' | 'verdict' | 'reasons'> {
  const R = LIQ_READ_RULES;
  const higher = groupDir(R.higher.map((t) => tfs[t]));
  const lower = groupDir(R.lower.map((t) => tfs[t]));
  const overall = groupDir(LIQ_TFS.map((t) => tfs[t]));
  const alignment = alignmentOf(higher, lower);
  const okN = LIQ_TFS.filter((t) => tfs[t]?.status === 'ok').length;
  const dirs = LIQ_TFS.filter((t) => tfs[t]?.status === 'ok').map((t) => `${TF_WORD[t]} ${tfs[t]!.direction}`).join(', ');
  const reasons: string[] = [];
  let verdict: LiqVerdict = 'pass';
  if (higher === 'down' && lower === 'down') { verdict = 'would_veto'; reasons.push(`Liquidity points down on the higher and the lower timeframes (${dirs})`); }
  else if (higher === 'down' || lower === 'down') { verdict = 'caution'; reasons.push(`Liquidity points down on the ${higher === 'down' ? 'higher (monthly, weekly)' : 'lower (daily, 4-hour, 1-hour)'} timeframes (${dirs})`); }
  if (okN < R.minTfs) { if (verdict === 'pass') verdict = 'caution'; reasons.push(`Only ${okN} timeframe${okN === 1 ? '' : 's'} had enough bars to read`); }
  if (verdict === 'pass') reasons.push(`No timeframe group points down (${dirs})`);
  return { higher, lower, overall, alignment, verdict, reasons };
}

export interface LiquidityInput {
  symbol: string;
  /** the instant of the decision; nothing that ended after it is read */
  asOfMs: number;
  /** completed daily bars up to the decision, oldest first */
  daily: Bar[];
  /** the stored 1h bars (any range; the ones that ended after asOfMs are dropped); null = the intraday job has none */
  h1?: IBar[] | null;
}

export function readLiquidity(inp: LiquidityInput): LiquidityReading {
  const h1 = (inp.h1 ?? []).filter((x) => fin(x.t) && hourBarEnd(x.t) <= inp.asOfMs);
  const tfs: Partial<Record<LiqTf, LiqTfRead>> = {
    month: readTimeframe('month', periodBars(inp.daily, 'month')),
    week: readTimeframe('week', periodBars(inp.daily, 'week')),
    day: readTimeframe('day', inp.daily),
  };
  if (h1.length) {
    // derive4h emits a 4h block only when its last 1h bar is present, and h1 holds only bars that already ended
    tfs['4h'] = readTimeframe('4h', derive4h(h1));
    tfs['1h'] = readTimeframe('1h', h1);
  }
  return { v: LIQ_READ_RULES.version, symbol: inp.symbol, asOf: new Date(inp.asOfMs).toISOString(), tfs, ...liquidityVerdict(tfs) };
}
