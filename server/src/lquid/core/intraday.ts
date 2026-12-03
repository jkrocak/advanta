import { Bar } from './types';
import { etParts } from '../market-time';

/**
 * Intraday bars for the timeframe ladder (docs/LQUID-TIMEFRAME-LADDER.md). Pure functions, no I/O.
 *
 * An intraday bar is a normal Bar whose `d` is the ET start time 'YYYY-MM-DD HH:MM' (unique per bar, sortable),
 * plus `t` = start (epoch ms) and `s` = session date. 1h bars come from Yahoo (starts 09:30, 10:30 … 15:30; the
 * last one is a half hour). 4h bars are built from them: 09:30–13:30 and 13:30–16:00 ET.
 * Only COMPLETED bars are ever returned (end + data delay ≤ now), so nothing downstream can see a forming bar.
 */
export type Rung = '1h' | '4h';
export interface IBar extends Bar { t: number; s: string }

export const INTRADAY_DATA_DELAY_MS = 2 * 60e3; // wait this long after a bar's end before treating it as final

/** End of a 1h bar that starts at `t`: one hour later, but never after 16:00 ET of that session. */
export function hourBarEnd(t: number): number {
  const p = etParts(new Date(t));
  const minsToClose = (16 - p.hour) * 60 - p.minute;
  return t + Math.min(60, Math.max(0, minsToClose)) * 60e3;
}

const pad = (n: number) => String(n).padStart(2, '0');
export function etStamp(t: number): { d: string; s: string; hhmm: number } {
  const p = etParts(new Date(t));
  return { d: `${p.date} ${pad(p.hour)}:${pad(p.minute)}`, s: p.date, hhmm: p.hour * 100 + p.minute };
}

/** Parse a Yahoo v8 chart response (interval=60m) into completed regular-session 1h bars. */
export function parseYahooHourly(json: any, nowMs: number, delayMs = INTRADAY_DATA_DELAY_MS): IBar[] {
  const r = json?.chart?.result?.[0];
  if (!r?.timestamp) return [];
  const q = r.indicators?.quote?.[0] ?? {};
  const out: IBar[] = [];
  r.timestamp.forEach((sec: number, k: number) => {
    const t = sec * 1000;
    const o = q.open?.[k], h = q.high?.[k], l = q.low?.[k], c = q.close?.[k], v = q.volume?.[k] ?? 0;
    if ([o, h, l, c].some((x) => x == null || !isFinite(x))) return;
    const st = etStamp(t);
    if (st.hhmm < 930 || st.hhmm >= 1600) return; // regular session only
    if (hourBarEnd(t) + delayMs > nowMs) return; // still forming (or too fresh)
    out.push({ d: st.d, s: st.s, t, o, h, l, c, v });
  });
  return mergeBars([], out);
}

/** Merge by start time (newer data wins), sorted ascending. */
export function mergeBars(a: IBar[], b: IBar[]): IBar[] {
  const m = new Map<number, IBar>();
  for (const x of a) m.set(x.t, x);
  for (const x of b) m.set(x.t, x);
  return [...m.values()].sort((x, y) => x.t - y.t);
}

/**
 * 4h bars from completed 1h bars: per session, 09:30–13:30 (1h starts 09:30–12:30) and 13:30–16:00 (13:30–15:30).
 * A 4h bar is emitted only when its last 1h bar (12:30 or 15:30) is present, i.e. the block is complete.
 */
export function derive4h(h1: IBar[]): IBar[] {
  const groups = new Map<string, IBar[]>();
  for (const b of h1) {
    const hhmm = Number(b.d.slice(11, 13)) * 100 + Number(b.d.slice(14, 16));
    const key = `${b.s}|${hhmm < 1330 ? 'A' : 'B'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(b);
  }
  const out: IBar[] = [];
  for (const [key, bs] of groups) {
    const half = key.slice(-1);
    const last = bs[bs.length - 1].d.slice(11);
    if ((half === 'A' && last !== '12:30') || (half === 'B' && last !== '15:30')) continue;
    out.push({ d: `${bs[0].s} ${half === 'A' ? '09:30' : '13:30'}`, s: bs[0].s, t: bs[0].t, o: bs[0].o, h: Math.max(...bs.map((x) => x.h)), l: Math.min(...bs.map((x) => x.l)), c: bs[bs.length - 1].c, v: bs.reduce((a, x) => a + x.v, 0) });
  }
  return out.sort((x, y) => x.t - y.t);
}

/** Deterministic pseudo-random number in [0, 1) from a string (random-entry control; reproducible). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Ladder sizing (§2): shares = floor(equity × r_tier ÷ risk per share), capped by the per-stock cap, the cash
 * reserve and the account's remaining open-risk budget. Equity = the account's starting equity (as on daily).
 */
export function ladderShares(p: { equity: number; cash: number; entry: number; stop: number; riskPerTrade: number; maxPositionPct: number; minCashReserve: number; openRisk: number; maxOpenRisk: number; heldValue?: number }): { shares: number; binding: string } {
  const rps = p.entry - p.stop;
  if (!(rps > 0)) return { shares: 0, binding: 'stop at or above entry' };
  const lim: [string, number][] = [
    ['risk per trade', Math.floor((p.equity * p.riskPerTrade) / rps)],
    ['15% per stock', Math.floor((p.equity * p.maxPositionPct - (p.heldValue ?? 0)) / p.entry)],
    ['cash reserve', Math.floor((p.cash - p.equity * p.minCashReserve) / p.entry)],
    ['total open risk', Math.floor((p.equity * p.maxOpenRisk - p.openRisk) / rps)],
  ];
  let best = lim[0];
  for (const x of lim) if (x[1] < best[1]) best = x;
  return { shares: Math.max(0, best[1]), binding: best[0] };
}

const BOUNDARIES = ['10:30', '11:30', '12:30', '13:30', '14:30', '15:30', '16:00'];
/**
 * Latest 1h bar end of today's session that is at least `delayMs` old, as 'YYYY-MM-DD HH:MM' ET (the intraday
 * loop's run key), or null before 10:32 ET and on weekends. Exchange holidays simply produce no new bars.
 */
export function dueKey(now = new Date(), delayMs = INTRADAY_DATA_DELAY_MS): string | null {
  const p = etParts(new Date(now.getTime() - delayMs));
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return null;
  const hm = p.hour * 100 + p.minute;
  let last: string | null = null;
  for (const b of BOUNDARIES) if (hm >= Number(b.replace(':', ''))) last = b;
  return last ? `${p.date} ${last}` : null;
}
