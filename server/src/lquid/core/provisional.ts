import { Bar } from './types';
import { IBar } from './intraday';
import { CheckItem } from './strategies';
import { etParts } from '../market-time';

/**
 * provisional_watch@1.0.0 (Jeremy, t2339u + t2340u). During market hours the current price is used as a
 * provisional close and the SAME documented entry conditions are recomputed. A stock whose conditions are all met
 * provisionally is listed as "Likely" on the waiting list. It is NOT a signal: it never creates an order or a trade.
 * Only the normal runs (nightly for daily, the bar close for 1h / 4h) create orders, exactly as before.
 * Pure helpers here; I/O lives in provisional.service.ts.
 */
export type WatchTf = 'daily' | 'weekly' | '1h' | '4h';

export interface TfRule {
  tf: WatchTf;
  /** what settles a provisional row (confirmed or didn't confirm) */
  settles: string;
  /** when the row moves off the waiting list into the review section */
  clears: string;
  review: string;
  /** strategies on this clock today */
  active: boolean;
}

/** One clear rule per timeframe (t2340u). */
export const WATCH_TF: Readonly<Record<WatchTf, TfRule>> = Object.freeze({
  daily: { tf: 'daily', settles: 'the nightly run after the close (the real signal is decided there)', clears: 'the next session morning, at the first watch step at or after 09:25 ET (8:25 CT)', review: 'Yesterday', active: true },
  weekly: { tf: 'weekly', settles: 'the nightly run that completes the weekly bar (Friday close)', clears: 'the morning after the next weekly bar settles', review: 'Last week', active: false },
  '1h': { tf: '1h', settles: 'the 1h bar close (the hourly pass decides the real signal)', clears: 'once the next 1h bar has been processed', review: 'Last bar', active: true },
  '4h': { tf: '4h', settles: 'the 4h bar close (09:30–13:30 or 13:30–16:00 ET)', clears: 'once the next 4h bar has been processed', review: 'Last bar', active: true },
} as Record<WatchTf, TfRule>);

export const WATCH = Object.freeze({
  version: 'provisional_watch@1.0.0',
  everyMin: 15,
  /** first and last watch step of the session, ET hhmm */
  firstHm: 945,
  lastHm: 1559,
  morningClearHm: 925,
  quoteBatch: 20,
  spacingMs: 1000,
  quoteCacheMs: 5 * 60e3,
});

export interface Quote { symbol: string; price: number; high: number; low: number; volume: number; prevClose: number | null; time: number; prePrice?: number | null; preTime?: number | null; postPrice?: number | null; postTime?: number | null }

/** Yahoo v7 spark (batch) → quotes from each symbol's meta. `price`/`time` are the regular session (used by fills and marks); pre/post prints are attached for 23/5 display only. */
export function parseSpark(json: any): Quote[] {
  const out: Quote[] = [];
  for (const r of json?.spark?.result ?? []) {
    const m = r?.response?.[0]?.meta;
    if (!m || !isFinite(m.regularMarketPrice)) continue;
    const num = (x: any) => (typeof x === 'number' && isFinite(x) && x > 0 ? x : null);
    const ts = (x: any) => (typeof x === 'number' && isFinite(x) && x > 0 ? x * 1000 : null);
    out.push({
      symbol: String(r.symbol || m.symbol).toUpperCase(),
      price: m.regularMarketPrice,
      high: m.regularMarketDayHigh ?? m.regularMarketPrice,
      low: m.regularMarketDayLow ?? m.regularMarketPrice,
      volume: m.regularMarketVolume ?? 0,
      prevClose: m.chartPreviousClose ?? m.previousClose ?? null,
      time: (m.regularMarketTime ?? 0) * 1000,
      prePrice: num(m.preMarketPrice),
      preTime: ts(m.preMarketTime),
      postPrice: num(m.postMarketPrice),
      postTime: ts(m.postMarketTime),
    });
  }
  return out;
}

const hmOf = (now: Date) => { const p = etParts(now); return { p, hm: p.hour * 100 + p.minute }; };
const weekday = (p: { weekday: string }) => p.weekday !== 'Sat' && p.weekday !== 'Sun';

/** The 15-minute watch slot due now ('YYYY-MM-DD HH:MM' ET), or null outside 09:45–15:59 ET on weekdays. */
export function watchSlot(now = new Date()): string | null {
  const { p, hm } = hmOf(now);
  if (!weekday(p) || hm < WATCH.firstHm || hm > WATCH.lastHm) return null;
  const m = Math.floor(p.minute / WATCH.everyMin) * WATCH.everyMin;
  return `${p.date} ${String(p.hour).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Next watch step strictly after `now` (a real instant, UTC on the wire; the browser shows it in the viewer's zone). */
export function nextWatchAt(now = new Date()): Date {
  const step = WATCH.everyMin * 60e3;
  let t = Math.floor(now.getTime() / step) * step + step;
  for (let k = 0; k < 8 * 96; k++, t += step) {
    const { p, hm } = hmOf(new Date(t));
    if (weekday(p) && hm >= WATCH.firstHm && hm <= WATCH.lastHm) return new Date(t);
  }
  return new Date(t);
}

/** Morning clear due: a weekday at or after 09:25 ET. Returns today's ET date (rows from earlier sessions clear). */
export function morningClearDate(now = new Date()): string | null {
  const { p, hm } = hmOf(now);
  return weekday(p) && hm >= WATCH.morningClearHm ? p.date : null;
}

/** A quote belongs to today's regular session (holidays and stale feeds are skipped, never guessed). */
export const quoteIsToday = (q: Quote, now = new Date()) => q.time > 0 && etParts(new Date(q.time)).date === etParts(now).date;

/** Provisional daily bar for today: open = today's first 1h bar open (else the previous close); H/L/V so far; close = price now. */
export function provisionalDailyBar(date: string, q: Quote, todays1h: IBar[], lastClose: number): Bar {
  const o = todays1h[0]?.o ?? q.prevClose ?? lastClose;
  const c = q.price;
  return { d: date, o, h: Math.max(q.high, o, c), l: Math.min(q.low, o, c), c, v: q.volume };
}

const SLOTS_1H = [930, 1030, 1130, 1230, 1330, 1430, 1530];
/** Start of the forming 1h and 4h bars now (epoch ms + ET label), or null outside the session. */
export function formingSlots(now = new Date()): { h1: { t: number; d: string }; h4: { t: number; d: string } } | null {
  const { p, hm } = hmOf(now);
  if (!weekday(p) || hm < 930 || hm >= 1600) return null;
  const at = (slot: number) => {
    const mins = p.hour * 60 + p.minute - (Math.floor(slot / 100) * 60 + (slot % 100));
    const t = Math.floor(now.getTime() / 60e3) * 60e3 - mins * 60e3;
    return { t, d: `${p.date} ${String(Math.floor(slot / 100)).padStart(2, '0')}:${String(slot % 100).padStart(2, '0')}` };
  };
  const s1 = [...SLOTS_1H].reverse().find((s) => hm >= s)!;
  return { h1: at(s1), h4: at(hm < 1330 ? 930 : 1330) };
}

/**
 * Forming 1h bar: open = the last completed 1h close (approximation: the true open of the forming hour is not in the
 * batch quote), high/low = the highest/lowest price seen this hour by the watch, close = price now, volume = today's
 * volume minus today's completed 1h bars.
 */
export function formingHourBar(slot: { t: number; d: string }, closed1h: IBar[], q: Quote, seen: { h: number; l: number } | null, date: string): IBar {
  const prev = closed1h[closed1h.length - 1];
  const o = prev?.c ?? q.prevClose ?? q.price;
  const doneVol = closed1h.filter((b) => b.s === date && b.t < slot.t).reduce((s, b) => s + b.v, 0);
  const c = q.price;
  return { d: slot.d, s: date, t: slot.t, o, h: Math.max(o, c, seen?.h ?? c), l: Math.min(o, c, seen?.l ?? c), c, v: Math.max(0, q.volume - doneVol) };
}

/** The level that decides each rule set today (shown as "trigger"): the value of its trigger condition. */
const TRIGGER: Record<string, RegExp> = {
  pullback_rsi2: /RSI/,
  base_breakout: /pivot/,
  pead: /reaction window/,
  cipher_confluence: /second green dot/,
  range_reversion: /Entry zone/,
  double7_pullback: /lowest close/,
  high52_momentum: /52-week/,
  wolfe_wave: /Five alternating/,
};
export function triggerText(kind: string, items: CheckItem[]): string {
  const re = TRIGGER[kind];
  const it = re ? items.find((x) => re.test(x.rule)) : null;
  return it ? `${it.rule}: ${it.value}` : '';
}

export const missingOf = (items: CheckItem[]) => items.filter((x) => !x.pass && !x.scored && !x.na).map((x) => `${x.rule} (${x.value})`);

/** Outcome of a confirmed row from its real order (record only). */
export function outcomeOf(o: any): { orderStatus: string; filled: boolean | null; fillPrice: number | null; fillDate: string | null; skipReason: string | null; text: string } {
  if (!o) return { orderStatus: 'none', filled: false, fillPrice: null, fillDate: null, skipReason: null, text: "no order: didn't confirm" };
  const s = o.status;
  if (s === 'filled') return { orderStatus: s, filled: true, fillPrice: o.fillPrice ?? null, fillDate: o.fillDate ?? null, skipReason: null, text: `filled ${o.fillDate ?? ''} at ${o.fillPrice != null ? '$' + Number(o.fillPrice).toFixed(2) : 'n/a'}` };
  if (s === 'pending') return { orderStatus: s, filled: null, fillPrice: null, fillDate: null, skipReason: null, text: 'waiting for the next open' };
  return { orderStatus: s, filled: false, fillPrice: null, fillDate: null, skipReason: o.statusReason ?? s, text: `${s}: ${o.statusReason ?? ''}`.trim() };
}
