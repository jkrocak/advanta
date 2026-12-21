/**
 * Order Blocks / Flow view: pure functions (spec v1 LOCKED, docs/FLOW-VIEW.md). Read-only, watch and learn: nothing here
 * places orders, emits strategy signals or writes anywhere. Every metric is computed from closed regular-session (RTH)
 * bars only: 1-minute bars from Yahoo, aggregated into 09:30-aligned closed 5-minute bars.
 */
import { coreCloseHm, etParts, isSessionDay, prevSessionDay } from '../market-time';

export const FLOW_VERSION = 'flow_view@1.0.0';
export const M1_MS = 60_000;
export const M5_MS = 300_000;
/** a 5-minute bar is treated as closed this long after its end (Yahoo's last 1m bar settles); stricter than now >= barTime + 60 s */
export const SETTLE_MS = 30_000;
export const PROFILE_ROWS = 28;
export const VA_SHARE = 0.7;
export const VWAP_BAND = 0.0005; // ±0.05 %
export const FLAT_BAND = 0.001; // ±0.10 % (breadth)
export const BUY_BULL = 0.55;
export const BUY_BEAR = 0.45;
export const OB_DISPLACE = 2.0; // leg >= 2.0 x the OB candle's full range
export const OB_MAX_LEG = 3; // within <= 3 closed 5m bars
export const OB_PROX_PCT = 1.5; // proximity points scale over 0 - 1.5 %
export const HALT_MS = 10 * M1_MS; // no 1m print for 10+ minutes in RTH = halted
const EPS = 1e-9;

export interface M1 { t: number; o: number; h: number; l: number; c: number; v: number }
export interface B5 { t: number; end: number; o: number; h: number; l: number; c: number; v: number; n: number; s: string }
export type Dir = 'bull' | 'bear' | 'neutral';
export type Side = 'bull' | 'bear';

// ---------- time ----------

/** UTC ms of hh:mm America/New_York on date d (DST-safe). */
export function etMs(d: string, hh: number, mm: number): number {
  for (const off of [5, 4]) {
    const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), hh + off, mm);
    const p = etParts(new Date(t));
    if (p.date === d && p.hour === hh && p.minute === mm) return t;
  }
  throw new Error(`no ET time ${d} ${hh}:${mm}`);
}
export const rthOpenMs = (d: string) => etMs(d, 9, 30);
export function rthCloseMs(d: string) {
  const c = coreCloseHm(d); // 13:00 on NYSE early closes (market-time.ts)
  return etMs(d, c.hour, c.minute);
}
export const etDate = (t: number) => etParts(new Date(t)).date;
export function hhmm(t: number) {
  const p = etParts(new Date(t));
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

export type SessionState = 'pre' | 'waiting' | 'live' | 'post' | 'closed';
export interface FlowSession { state: SessionState; today: string; showDate: string; cut: number; live: boolean }

/**
 * Which session the view shows and the cut (end of the last closed 5m bar, settled) its numbers stop at.
 * pre-market / overnight / weekend / holiday: the last completed session, frozen. 09:30-09:35: waiting for the first
 * 5m close (still the prior session). RTH: today up to the last closed 5m bar. After the close: today, frozen at the close.
 */
export function flowSession(now: number): FlowSession {
  const p = etParts(new Date(now));
  const d = p.date;
  const hm = p.hour * 60 + p.minute;
  const frozen = (state: SessionState, day: string): FlowSession => ({ state, today: d, showDate: day, cut: rthCloseMs(day), live: false });
  if (!isSessionDay(d)) return frozen('closed', prevSessionDay(d));
  const open = rthOpenMs(d), close = rthCloseMs(d);
  if (now < open) return frozen(hm >= 4 * 60 ? 'pre' : 'closed', prevSessionDay(d));
  if (now < close + SETTLE_MS) { // the last 5m bar settles before the post-close freeze
    const k = Math.floor((now - SETTLE_MS - open) / M5_MS);
    if (k < 1) return frozen('waiting', prevSessionDay(d));
    return { state: 'live', today: d, showDate: d, cut: Math.min(close, open + k * M5_MS), live: true };
  }
  return { state: hm < 20 * 60 ? 'post' : 'closed', today: d, showDate: d, cut: close, live: false };
}

// ---------- bars ----------

const finite = (b: any) => b && [b.o, b.h, b.l, b.c].every((x) => typeof x === 'number' && isFinite(x)) && b.h >= b.l;

/** RTH 1m bars of session d that are closed by `cut` (bar start + 60 s <= cut). Extended-hours bars never pass. */
export function rthBars(bars: M1[], d: string, cut = Infinity): M1[] {
  if (!isSessionDay(d)) return [];
  const open = rthOpenMs(d), close = rthCloseMs(d);
  return bars
    .filter((b) => finite(b) && b.t >= open && b.t + M1_MS <= close && b.t + M1_MS <= cut)
    .map((b) => ({ ...b, v: Number.isFinite(b.v) && b.v > 0 ? b.v : 0 }))
    .sort((a, b) => a.t - b.t);
}

/** Session dates (ET) present in the 1m bars, oldest first. */
export const sessionsIn = (bars: M1[]) => [...new Set(bars.map((b) => etDate(b.t)))].filter(isSessionDay).sort();

/**
 * 09:30-aligned closed 5m bars of session d from its RTH 1m bars. A 5m bar exists only once it has closed (end <= cut)
 * and only from real 1m bars: a minute with no 1m bar is not invented, and a 5m slot with none is left out.
 */
export function to5m(m1: M1[], d: string, cut = Infinity): B5[] {
  const open = rthOpenMs(d), close = rthCloseMs(d);
  const out = new Map<number, B5>();
  for (const b of m1) {
    const k = Math.floor((b.t - open) / M5_MS);
    const t = open + k * M5_MS, end = Math.min(close, t + M5_MS);
    if (k < 0 || end > cut) continue;
    const x = out.get(k);
    if (!x) out.set(k, { t, end, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, n: 1, s: d });
    else { x.h = Math.max(x.h, b.h); x.l = Math.min(x.l, b.l); x.c = b.c; x.v += b.v; x.n++; }
  }
  return [...out.values()].sort((a, b) => a.t - b.t);
}

// ---------- check 1: VWAP ----------

/** RTH cumulative VWAP: Σ(TP x V) / Σ V with TP = (H + L + C) / 3. null when Σ V = 0 (never NaN). */
export function vwap(m1: M1[]): number | null {
  let pv = 0, v = 0;
  for (const b of m1) { pv += ((b.h + b.l + b.c) / 3) * b.v; v += b.v; }
  return v > 0 ? pv / v : null;
}

/** VWAP at each 5m close (for the charts). */
export function vwapAt(m1: M1[], b5: B5[]): (number | null)[] {
  let pv = 0, v = 0, i = 0;
  return b5.map((x) => {
    while (i < m1.length && m1[i].t < x.end) { pv += ((m1[i].h + m1[i].l + m1[i].c) / 3) * m1[i].v; v += m1[i].v; i++; }
    return v > 0 ? pv / v : null;
  });
}

// ---------- check 2: volume profile, POC, 70 % value area ----------

export interface Profile { lo: number; hi: number; step: number; rows: number[]; poc: number; pocPrice: number; vah: number; val: number; vaLo: number; vaHi: number; total: number }

/**
 * Volume profile over the RTH session low-high in PROFILE_ROWS equal rows; each 1m bar's volume is spread evenly over the
 * rows its range touches. POC = busiest row (tie: midpoint closer to VWAP, then the upper row). 70 % value area grows one
 * row at a time from the POC, taking the busier of the next row above and below (tie: closer to the POC, then upper).
 * A flat session (high = low) is one row (POC = VAH = VAL). Σ V = 0 gives null.
 */
export function profile(m1: M1[], vw: number | null, nRows = PROFILE_ROWS): Profile | null {
  const total = m1.reduce((a, b) => a + b.v, 0);
  if (!m1.length || !(total > 0)) return null;
  const lo = Math.min(...m1.map((b) => b.l)), hi = Math.max(...m1.map((b) => b.h));
  const n = hi > lo ? nRows : 1, step = hi > lo ? (hi - lo) / n : 0;
  const idx = (p: number) => (step > 0 ? Math.max(0, Math.min(n - 1, Math.floor((p - lo) / step))) : 0);
  const rows = new Array(n).fill(0);
  for (const b of m1) {
    if (!(b.v > 0)) continue;
    const a = idx(b.l), z = idx(b.h), share = b.v / (z - a + 1);
    for (let i = a; i <= z; i++) rows[i] += share;
  }
  const mid = (i: number) => lo + (i + 0.5) * step;
  const same = (x: number, y: number) => Math.abs(x - y) <= EPS * Math.max(1, Math.abs(x), Math.abs(y));
  let poc = 0;
  for (let i = 1; i < n; i++) {
    if (rows[i] > rows[poc] && !same(rows[i], rows[poc])) poc = i;
    else if (same(rows[i], rows[poc])) {
      const di = vw == null ? 0 : Math.abs(mid(i) - vw), dp = vw == null ? 0 : Math.abs(mid(poc) - vw);
      if (di < dp - EPS || (same(di, dp) && i > poc)) poc = i; // closer to VWAP, then the upper row
    }
  }
  let L = poc, R = poc, s = rows[poc];
  while (s < VA_SHARE * total - EPS * total && (L > 0 || R < n - 1)) {
    const up = R < n - 1 ? rows[R + 1] : -1, dn = L > 0 ? rows[L - 1] : -1;
    let takeUp: boolean;
    if (up < 0) takeUp = false;
    else if (dn < 0) takeUp = true;
    else if (!same(up, dn)) takeUp = up > dn;
    else takeUp = R + 1 - poc <= poc - (L - 1); // tie: closer to the POC, then the upper row
    if (takeUp) { R++; s += rows[R]; } else { L--; s += rows[L]; }
  }
  return { lo, hi, step, rows, poc, pocPrice: step > 0 ? mid(poc) : lo, vah: lo + (R + 1) * step, val: lo + L * step, vaLo: L, vaHi: R, total };
}

// ---------- check 3: volume pressure (est. from 1m bars) ----------

export interface Pressure { buy: number; sell: number; buyShare: number | null; netDelta: number | null }

/**
 * 1m bar polarity: close > open = buying volume, close < open = selling. A doji uses the prior 1m close, else the prior
 * sign. The opening bar as a doji has no prior: its volume splits 50/50 (sign 0), and a later doji with no prior sign
 * splits too. Estimated from 1m bars, not bid/ask tape. Σ V = 0 gives nulls.
 */
export function pressure(m1: M1[]): Pressure {
  let buy = 0, sell = 0, delta = 0, prevSign = 0, prevC: number | null = null, v = 0;
  for (const b of m1) {
    let sg: number;
    if (b.c > b.o) sg = 1;
    else if (b.c < b.o) sg = -1;
    else if (prevC != null && b.c > prevC) sg = 1;
    else if (prevC != null && b.c < prevC) sg = -1;
    else sg = prevSign;
    if (sg > 0) buy += b.v; else if (sg < 0) sell += b.v; else { buy += b.v / 2; sell += b.v / 2; }
    delta += sg * b.v;
    v += b.v;
    prevSign = sg;
    prevC = b.c;
  }
  return v > 0 ? { buy, sell, buyShare: buy / v, netDelta: delta } : { buy: 0, sell: 0, buyShare: null, netDelta: null };
}

// ---------- the three checks ----------

export interface Check { key: 'vwap' | 'poc' | 'pressure'; dir: Dir | null; text: string; value: number | null }

export function checkVwap(price: number, vw: number | null): Check {
  if (vw == null) return { key: 'vwap', dir: null, text: 'No volume', value: null };
  const d = (price - vw) / vw;
  const dir: Dir = d > VWAP_BAND ? 'bull' : d < -VWAP_BAND ? 'bear' : 'neutral';
  return { key: 'vwap', dir, value: d, text: dir === 'bull' ? 'Above VWAP' : dir === 'bear' ? 'Below VWAP' : 'At VWAP' };
}

/** above the POC row = bull, below = bear, inside the POC row = neutral (the value area is context: above / inside / below). */
export function checkPoc(price: number, pf: Profile | null): Check {
  if (!pf) return { key: 'poc', dir: null, text: 'No volume', value: null };
  const half = pf.step / 2;
  const d = (price - pf.pocPrice) / pf.pocPrice;
  const dir: Dir = price > pf.pocPrice + half + EPS ? 'bull' : price < pf.pocPrice - half - EPS ? 'bear' : 'neutral';
  const va = price > pf.vah ? 'above value' : price < pf.val ? 'below value' : 'in value';
  return { key: 'poc', dir, value: d, text: `${dir === 'bull' ? 'Above POC' : dir === 'bear' ? 'Below POC' : 'At POC'} · ${va}` };
}

export function checkPressure(p: Pressure): Check {
  if (p.buyShare == null) return { key: 'pressure', dir: null, text: 'No volume', value: null };
  const dir: Dir = p.buyShare >= BUY_BULL ? 'bull' : p.buyShare <= BUY_BEAR ? 'bear' : 'neutral';
  return { key: 'pressure', dir, value: p.buyShare, text: dir === 'bull' ? 'Buy volume heavier' : dir === 'bear' ? 'Sell volume heavier' : 'Volume balanced' };
}

// ---------- order blocks (closed 5m bars, one-way states) ----------

export type ObState = 'untested' | 'held' | 'broken';
export interface Zone {
  id: string; side: Side; low: number; high: number; obT: number; obSession: string;
  confirmedAt: number; state: ObState; heldAt: number | null; brokenAt: number | null; direct: boolean;
}
export interface Swing { i: number; price: number; at: number }
export interface ObBook { bars: B5[]; zones: Zone[]; swingHigh: Swing | null; swingLow: Swing | null; used: Set<number> }

export const newBook = (): ObBook => ({ bars: [], zones: [], swingHigh: null, swingLow: null, used: new Set() });

/**
 * Feed one closed 5m bar. Order: (1) states of zones confirmed earlier move one way on this bar's close;
 * (2) a 2-bar-each-side swing at j-2 is confirmed; (3) a new order block confirmed by this bar is added (its states start
 * with the next bar). Nothing already confirmed is ever moved, re-dated or resized.
 *
 * Bullish OB: the last bearish candle k before a leg up of <= 3 bars whose furthest close is >= 2.0 x k's full range above
 * k's close, with a break of structure: this bar closes above the most recent confirmed swing high. Zone = k's wick
 * (low-high). Bearish: the mirror. k and the confirming bar are in the same session. H = L and doji candles never qualify.
 * States: untested -> held (a closed bar's range enters the zone, close not past the far edge) -> broken (a closed bar
 * closes strictly past the far edge; a wick alone never breaks). untested -> broken directly is allowed (not counted held).
 */
export function stepBook(bk: ObBook, bar: B5): ObBook {
  const j = bk.bars.length;
  bk.bars.push(bar);
  for (const z of bk.zones) {
    if (z.state === 'broken' || z.confirmedAt > bar.t) continue;
    const past = z.side === 'bull' ? bar.c < z.low : bar.c > z.high;
    const enters = z.side === 'bull' ? bar.l <= z.high : bar.h >= z.low;
    if (past) { if (z.state === 'untested') z.direct = true; z.state = 'broken'; z.brokenAt = bar.end; }
    else if (enters && z.state === 'untested') { z.state = 'held'; z.heldAt = bar.end; }
  }
  const B = bk.bars;
  if (j >= 4) {
    const i = j - 2, x = B[i];
    if ([B[i - 2], B[i - 1], B[i + 1], B[i + 2]].every((y) => x.h > y.h)) bk.swingHigh = { i, price: x.h, at: bar.end };
    if ([B[i - 2], B[i - 1], B[i + 1], B[i + 2]].every((y) => x.l < y.l)) bk.swingLow = { i, price: x.l, at: bar.end };
  }
  for (const side of ['bull', 'bear'] as Side[]) {
    const opp = (b: B5) => (side === 'bull' ? b.c < b.o : b.c > b.o);
    if (opp(bar)) continue; // the leg is made of non-opposite candles; k is the last opposite one before it
    let k = -1;
    for (let q = j - 1; q >= Math.max(0, j - OB_MAX_LEG); q--) if (opp(B[q])) { k = q; break; }
    if (k < 0 || bk.used.has(k)) continue;
    const ob = B[k];
    if (ob.h === ob.l || ob.o === ob.c || ob.s !== bar.s) continue; // zero-range / doji guard, same session
    const legCloses = B.slice(k + 1, j + 1).map((b) => b.c);
    const leg = side === 'bull' ? Math.max(...legCloses) - ob.c : ob.c - Math.min(...legCloses);
    const sw = side === 'bull' ? bk.swingHigh : bk.swingLow;
    const bos = sw != null && (side === 'bull' ? bar.c > sw.price : bar.c < sw.price);
    if (leg >= OB_DISPLACE * (ob.h - ob.l) && bos) {
      bk.used.add(k);
      bk.zones.push({ id: `${side}-${ob.t}`, side, low: ob.l, high: ob.h, obT: ob.t, obSession: ob.s, confirmedAt: bar.end, state: 'untested', heldAt: null, brokenAt: null, direct: false });
    }
  }
  return bk;
}

export function orderBlocks(b5: B5[]): ObBook {
  const bk = newBook();
  for (const b of b5) stepBook(bk, b);
  return bk;
}

/** Bullish: (price - zoneHigh) / price x 100; bearish: (zoneLow - price) / price x 100; 0 inside the zone. */
export function distancePct(z: Pick<Zone, 'side' | 'low' | 'high'>, price: number): number {
  if (price >= z.low && price <= z.high) return 0;
  return z.side === 'bull' ? ((price - z.high) / price) * 100 : ((z.low - price) / price) * 100;
}

/** up to n nearest active (untested / held) zones per side. */
export function nearestActive(zones: Zone[], side: Side, price: number, n = 3): Zone[] {
  return zones
    .filter((z) => z.side === side && z.state !== 'broken')
    .sort((a, b) => Math.abs(distancePct(a, price)) - Math.abs(distancePct(b, price)) || b.confirmedAt - a.confirmedAt)
    .slice(0, n);
}

/** today's one-way transitions: first tests that held, and breaks (a held zone that later breaks counts in both). */
export function obCounts(zones: Zone[], from: number, to: number) {
  const inS = (t: number | null) => t != null && t > from && t <= to;
  return { held: zones.filter((z) => inS(z.heldAt)).length, broken: zones.filter((z) => inS(z.brokenAt)).length };
}

// ---------- descriptive score (not a signal) ----------

export interface SideScore { side: Side; checks: number; checkPts: number; obPts: number; obExists: number; proximity: number; distancePct: number | null; zoneId: string | null; total: number }

/** 25 per aligned check (max 75) + 15 if an untested / held OB exists on that side + up to 10 for distance 0-1.5 %. */
export function sideScore(side: Side, checks: Check[], zones: Zone[], price: number): SideScore {
  const n = checks.filter((c) => c.dir === side).length;
  const near = nearestActive(zones, side, price, 1)[0] ?? null;
  const d = near ? Math.max(0, distancePct(near, price)) : null;
  const prox = d != null && d <= OB_PROX_PCT ? 10 * (1 - d / OB_PROX_PCT) : 0;
  const exists = near ? 15 : 0;
  return { side, checks: n, checkPts: 25 * n, obExists: exists, proximity: prox, obPts: exists + prox, distancePct: d, zoneId: near?.id ?? null, total: 25 * n + exists + prox };
}

/** the strictly dominant side, or null on a tie (a tied stock is on neither list). */
export const dominant = (bull: SideScore, bear: SideScore): Side | null => (bull.total > bear.total + EPS ? 'bull' : bear.total > bull.total + EPS ? 'bear' : null);

export const flatDir = (pct: number | null) => (pct == null ? null : pct > FLAT_BAND ? 'up' : pct < -FLAT_BAND ? 'down' : 'flat');

export function median(xs: number[]): number | null {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
