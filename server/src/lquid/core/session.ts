/**
 * session_model@1.0.0 ("Power of Three"): Asia sets a range, London sweeps one side of it (the fake move), New York
 * delivers the real move the other way. Pure functions, no I/O. All times are US Central (America/Chicago), exact.
 * Every number lives in SESSION_PARAMS and is frozen: a change is a new version, tested separately. Nothing here was
 * fitted to past data. Long side only is traded (the shared paper portfolio is long-only); the mirror short signal is
 * recorded as observed, never traded.
 */
export interface SBar { t: number; o: number; h: number; l: number; c: number }

export const SESSION_PARAMS = Object.freeze({
  tz: 'America/Chicago',
  barMs: 15 * 60e3,
  /** Asia range: bars that START from 18:00 CT the evening before up to (not including) 01:00 CT */
  asia: Object.freeze({ fromPrev: '18:00', to: '01:00', minBars: 22, expected: 28 }),
  /** London: bars that start from 01:00 CT up to (not including) 08:30 CT (the US cash open) */
  london: Object.freeze({ from: '01:00', to: '08:30', minBars: 24, expected: 30 }),
  /** New York: the trigger is the first 15-minute bar that STARTS from 08:30 CT, CLOSES by 11:00 CT and closes back inside the Asia range; flat at 15:00 CT */
  ny: Object.freeze({ from: '08:30', triggerBy: '11:00', flat: '15:00' }),
  instruments: Object.freeze(['ES=F', 'NQ=F']) as unknown as string[],
  minRewardRisk: 1.0,
  costPerSide: 0.0005,
  riskPerTrade: 0.005,
});

/* ---------------- Central-time clock ---------------- */
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: SESSION_PARAMS.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
export function ctParts(ms: number) {
  const o: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { date: `${o.year}-${o.month}-${o.day}`, hour: +o.hour, minute: +o.minute, hm: `${o.hour}:${o.minute}`, weekday: o.weekday };
}
/** Epoch ms of a Central wall-clock time on a calendar date (YYYY-MM-DD, 'HH:MM'). */
export function ctEpoch(date: string, hm: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = hm.split(':').map(Number);
  let t = Date.UTC(y, m - 1, d, h, mi);
  for (let k = 0; k < 3; k++) {
    const p = ctParts(t);
    const local = Date.UTC(+p.date.slice(0, 4), +p.date.slice(5, 7) - 1, +p.date.slice(8, 10), p.hour, p.minute);
    t += Date.UTC(y, m - 1, d, h, mi) - local;
  }
  return t;
}
export const prevDate = (date: string) => new Date(Date.parse(date + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
export const isWeekdayCt = (date: string) => { const w = new Date(date + 'T12:00:00Z').getUTCDay(); return w >= 1 && w <= 5; };

export interface SessionWindows { asiaFrom: number; asiaTo: number; lonFrom: number; lonTo: number; nyFrom: number; triggerBy: number; flat: number }
export function windows(date: string): SessionWindows {
  const P = SESSION_PARAMS;
  return {
    asiaFrom: ctEpoch(prevDate(date), P.asia.fromPrev), asiaTo: ctEpoch(date, P.asia.to),
    lonFrom: ctEpoch(date, P.london.from), lonTo: ctEpoch(date, P.london.to),
    nyFrom: ctEpoch(date, P.ny.from), triggerBy: ctEpoch(date, P.ny.triggerBy), flat: ctEpoch(date, P.ny.flat),
  };
}

export type DayStatus =
  | 'waiting'        // before 08:30 CT, or the Asia / London bars are not complete yet
  | 'no-data'        // too few Asia or London bars (holiday, thin data)
  | 'no-sweep'       // London stayed inside the Asia range
  | 'both-swept'     // London took out both sides: ambiguous, no trade
  | 'watching'       // a side was swept; waiting for the New York trigger
  | 'invalidated'    // price broke the sweep extreme before the trigger
  | 'no-trigger'     // the trigger window (to 11:00 CT) ended without a trigger
  | 'entry-pending'  // trigger bar closed; the next bar's open is not in the data yet
  | 'bad-reward'     // trigger fired but the open is past the target or reward to risk is under 1:1
  | 'signal';        // a tradable signal (long) or an observed one (short, not traded)

export interface DayRead {
  date: string;
  status: DayStatus;
  note: string;
  asia: { hi: number; lo: number; n: number } | null;
  london: { hi: number; lo: number; n: number } | null;
  sweep: 'low' | 'high' | 'both' | 'none' | null;
  side: 'long' | 'short' | null;
  reclaim: number | null;
  triggerT: number | null;
  entryT: number | null;
  entryOpen: number | null;
  entry: number | null;
  stop: number | null;
  target: number | null;
  rewardRisk: number | null;
}

const blank = (date: string): DayRead => ({ date, status: 'waiting', note: '', asia: null, london: null, sweep: null, side: null, reclaim: null, triggerT: null, entryT: null, entryOpen: null, entry: null, stop: null, target: null, rewardRisk: null });
const f2 = (x: number) => x.toFixed(2);

/**
 * Read one New York session date from 15-minute bars (ascending, any extra bars ignored). `now` limits the read to bars that
 * had closed (a bar is complete once start + 15 min <= now), so the same function serves the live service and the tests.
 */
export function readDay(bars: SBar[], date: string, now: number): DayRead {
  const P = SESSION_PARAMS, W = windows(date), r = blank(date);
  const done = (b: SBar) => b.t + P.barMs <= now;
  const inW = (b: SBar, a: number, z: number) => b.t >= a && b.t < z && done(b);
  if (now < W.nyFrom) return { ...r, note: 'before 08:30 CT' };
  const asia = bars.filter((b) => inW(b, W.asiaFrom, W.asiaTo));
  const lon = bars.filter((b) => inW(b, W.lonFrom, W.lonTo));
  if (asia.length < P.asia.minBars || lon.length < P.london.minBars) return { ...r, status: 'no-data', note: `Asia ${asia.length}/${P.asia.expected} bars, London ${lon.length}/${P.london.expected} bars` };
  const aHi = Math.max(...asia.map((b) => b.h)), aLo = Math.min(...asia.map((b) => b.l));
  const lHi = Math.max(...lon.map((b) => b.h)), lLo = Math.min(...lon.map((b) => b.l));
  r.asia = { hi: aHi, lo: aLo, n: asia.length };
  r.london = { hi: lHi, lo: lLo, n: lon.length };
  const swLow = lLo < aLo, swHigh = lHi > aHi;
  r.sweep = swLow && swHigh ? 'both' : swLow ? 'low' : swHigh ? 'high' : 'none';
  if (r.sweep === 'none') return { ...r, status: 'no-sweep', note: `London ${f2(lLo)}–${f2(lHi)} stayed inside Asia ${f2(aLo)}–${f2(aHi)}` };
  if (r.sweep === 'both') return { ...r, status: 'both-swept', note: 'London took out both sides of the Asia range' };
  r.side = swLow ? 'long' : 'short';
  const long = r.side === 'long';
  r.reclaim = long ? aLo : aHi; // the swept Asia level: the trigger is a close back inside the range
  const ny = bars.filter((b) => b.t >= W.nyFrom && b.t + P.barMs <= W.triggerBy && done(b));
  for (const b of ny) {
    if (long ? b.l <= lLo : b.h >= lHi) return { ...r, status: 'invalidated', note: `price broke the sweep extreme ${f2(long ? lLo : lHi)} before the trigger` };
    if (long ? b.c > r.reclaim : b.c < r.reclaim) {
      r.triggerT = b.t;
      const next = bars.find((x) => x.t === b.t + P.barMs);
      if (!next) return { ...r, status: 'entry-pending', note: `triggered on the ${ctParts(b.t).hm} CT bar; waiting for the next open` };
      const raw = next.o;
      const entry = long ? raw * (1 + P.costPerSide) : raw * (1 - P.costPerSide);
      const stop = long ? lLo : lHi, target = long ? aHi : aLo;
      const risk = long ? entry - stop : stop - entry, reward = long ? target - entry : entry - target;
      r.entryT = next.t; r.entryOpen = raw; r.entry = entry; r.stop = stop; r.target = target;
      r.rewardRisk = risk > 0 ? reward / risk : null;
      if (!(risk > 0) || !(reward > 0) || r.rewardRisk! < P.minRewardRisk) return { ...r, status: 'bad-reward', note: `entry ${f2(entry)}, stop ${f2(stop)}, target ${f2(target)}: reward to risk ${r.rewardRisk == null ? 'n/a' : f2(r.rewardRisk)}:1 is under ${P.minRewardRisk}:1` };
      return { ...r, status: 'signal', note: `${long ? 'London swept the Asia low' : 'London swept the Asia high'}; closed back ${long ? 'above' : 'below'} the Asia ${long ? 'low' : 'high'} ${f2(r.reclaim)} on the ${ctParts(b.t).hm} CT bar; reward to risk ${f2(r.rewardRisk)}:1` };
    }
  }
  const lastEnd = ny.length ? ny[ny.length - 1].t + P.barMs : W.nyFrom;
  return { ...r, status: now >= W.triggerBy || lastEnd >= W.triggerBy ? 'no-trigger' : 'watching', note: now >= W.triggerBy ? 'no trigger before 11:00 CT' : `${long ? 'Asia low' : 'Asia high'} swept in London; waiting for a close back ${long ? 'above' : 'below'} ${f2(r.reclaim)}` };
}

export interface SessionExit { t: number; price: number; reason: 'stop' | 'target' | 'flat' }
/**
 * Step a long position through bars from its entry bar on. Stop first when one bar touches both (a gap through a level
 * fills at the open); flat = the close of the bar that ends at 15:00 CT. Exit prices carry the per-side cost.
 */
export function stepLong(pos: { entryT: number; stop: number; target: number }, bars: SBar[], date: string, afterT = -1): SessionExit | null {
  const P = SESSION_PARAMS, W = windows(date);
  for (const b of bars) {
    if (b.t < pos.entryT || b.t <= afterT) continue;
    if (b.t + P.barMs > W.flat) break;
    if (b.l <= pos.stop) return { t: b.t, price: Math.min(pos.stop, b.o) * (1 - P.costPerSide), reason: 'stop' };
    if (b.h >= pos.target) return { t: b.t, price: Math.max(pos.target, b.o) * (1 - P.costPerSide), reason: 'target' };
    if (b.t + P.barMs === W.flat) return { t: b.t, price: b.c * (1 - P.costPerSide), reason: 'flat' };
  }
  return null;
}
