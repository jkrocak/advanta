/**
 * Bitcoin halving-cycle tracker: WATCH ONLY (Jeremy, Dec 5 2026 10:02 PM CT). Nothing here is a strategy, an account,
 * an order or a signal, and nothing reads into trading. It records where Bitcoin sits in its 4-year supply cycle for the
 * market journal: the next halving estimate, the dates 500 days before and after it, and past cycles for reference.
 */
export const HALVING_INTERVAL = 210_000;
export const NEXT_HALVING_HEIGHT = 1_050_000;
export const WINDOW_DAYS = 500; // the ±500-day marks Jeremy watches (fixed reference, not tuned)
export const AVG_WINDOW_BLOCKS = 2016; // one difficulty period for the recent average block time

/** Past halvings by the UTC date of the block (verified against the block's own timestamp by the job; see `verified`). */
export const PAST_HALVINGS = [
  { n: 1, height: 210_000, date: '2012-11-28' },
  { n: 2, height: 420_000, date: '2016-07-09' },
  { n: 3, height: 630_000, date: '2020-05-11' },
  { n: 4, height: 840_000, date: '2024-04-20' }, // Apr 19 in US time zones, Apr 20 00:09 UTC
] as const;

export const DAY_MS = 86_400_000;
export const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDaysUtc = (d: string, n: number) => utcDate(Date.parse(d + 'T00:00:00Z') + n * DAY_MS);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY_MS);

export interface Estimate {
  tipHeight: number;
  tipTime: number; // unix s
  avgBlockSec: number; // over the last AVG_WINDOW_BLOCKS
  avgFrom: { height: number; time: number };
  blocksLeft: number;
  etaMs: number;
  date: string; // UTC date of the estimated halving block
  entryDate: string; // date - 500 days
  exitDate: string; // date + 500 days
}

/** Next halving from the tip and the average block time over the last window (time per block = Δt / Δheight). */
export function estimate(tip: { height: number; time: number }, back: { height: number; time: number }, target = NEXT_HALVING_HEIGHT): Estimate {
  if (!(tip.height > back.height) || !(tip.time > back.time)) throw new Error('bad block window');
  const avgBlockSec = (tip.time - back.time) / (tip.height - back.height);
  const blocksLeft = Math.max(0, target - tip.height);
  const etaMs = (tip.time + blocksLeft * avgBlockSec) * 1000;
  const date = utcDate(etaMs);
  return { tipHeight: tip.height, tipTime: tip.time, avgBlockSec, avgFrom: back, blocksLeft, etaMs, date, entryDate: addDaysUtc(date, -WINDOW_DAYS), exitDate: addDaysUtc(date, WINDOW_DAYS) };
}

export type Phase = 'before-window' | 'in-500-before' | 'after-halving-500' | 'after-window';
/** Where `today` sits in the cycle between the last halving and the estimated next one. */
export function cyclePosition(today: string, nextDate: string) {
  const last = [...PAST_HALVINGS].reverse().find((h) => h.date <= today) ?? PAST_HALVINGS[0];
  const sinceLast = daysBetween(last.date, today);
  const cycleDays = daysBetween(last.date, nextDate);
  const lastExit = addDaysUtc(last.date, WINDOW_DAYS);
  const entry = addDaysUtc(nextDate, -WINDOW_DAYS);
  const phase: Phase = today < lastExit ? 'after-halving-500' : today >= entry && today < nextDate ? 'in-500-before' : today >= nextDate ? 'after-window' : 'before-window';
  return {
    last: { ...last },
    sinceLast,
    cycleDays,
    cyclePct: cycleDays > 0 ? Math.min(1, sinceLast / cycleDays) : null,
    daysToNext: daysBetween(today, nextDate),
    daysToEntry: daysBetween(today, entry),
    daysToExit: daysBetween(today, addDaysUtc(nextDate, WINDOW_DAYS)),
    lastExit,
    inWindowBefore: phase === 'in-500-before',
    phase,
  };
}

export interface DBar { d: string; c: number }
const closeOn = (bars: DBar[], d: string) => {
  // first close on or after d (bars sorted by d)
  let lo = 0, hi = bars.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m].d < d) lo = m + 1; else hi = m; }
  return lo < bars.length ? bars[lo] : null;
};

/**
 * Past cycles for reference (INFORMATIONAL: not traded, not used to tune). For each halving: BTC close on the first day
 * on or after (halving − 500 d), at the halving, and on (halving + 500 d), plus the highest close in between.
 * A mark before the data's first day is reported as not covered rather than guessed.
 */
export function pastCycles(bars: DBar[], today: string) {
  const first = bars[0]?.d ?? null;
  return PAST_HALVINGS.map((h) => {
    const entry = addDaysUtc(h.date, -WINDOW_DAYS), exit = addDaysUtc(h.date, WINDOW_DAYS);
    const pt = (d: string) => (first && d >= first ? (d <= today ? closeOn(bars, d) : null) : null);
    const e = pt(entry), at = pt(h.date), x = pt(exit);
    const within = e ? bars.filter((b) => b.d >= e.d && b.d <= (x?.d ?? today)) : [];
    const peak = within.reduce<DBar | null>((p, b) => (!p || b.c > p.c ? b : p), null);
    const why = !first ? 'no BTC data' : entry < first ? `data starts ${first}: the −500 d date ${entry} is not covered` : exit > today ? 'cycle still running' : undefined;
    return {
      n: h.n, height: h.height, halving: h.date, entryDate: entry, exitDate: exit,
      entry: e, atHalving: at, exit: x, peak,
      entryToHalving: e && at ? at.c / e.c - 1 : null,
      halvingToExit: at && x ? x.c / at.c - 1 : null,
      entryToExit: e && x ? x.c / e.c - 1 : null,
      ...(why ? { why } : {}),
    };
  });
}

/** Journal tags for a date: halving days and the ±500-day marks (known halvings plus the current estimate). */
export function tagsFor(d: string, nextDate: string | null): string[] {
  const t: string[] = [];
  const all = [...PAST_HALVINGS.map((h) => ({ date: h.date, est: false })), ...(nextDate ? [{ date: nextDate, est: true }] : [])];
  for (const h of all) {
    const s = h.est ? ' (estimated)' : '';
    if (d === h.date) t.push(`halving${s}`);
    if (d === addDaysUtc(h.date, -WINDOW_DAYS)) t.push(`halving −500 d${s}`);
    if (d === addDaysUtc(h.date, WINDOW_DAYS)) t.push(`halving +500 d${s}`);
  }
  return t;
}

/** The countdown block stored on a journal day (and shown on the page). */
export function journalHalving(d: string, est: { date: string; entryDate: string; exitDate: string; tipHeight: number; avgBlockSec: number }, estimatedOn: string) {
  const p = cyclePosition(d, est.date);
  return {
    next: { height: NEXT_HALVING_HEIGHT, date: est.date, entryDate: est.entryDate, exitDate: est.exitDate, estimatedOn, tipHeight: est.tipHeight, avgBlockSec: est.avgBlockSec },
    last: p.last, sinceLast: p.sinceLast, cyclePct: p.cyclePct, daysToNext: p.daysToNext, daysToEntry: p.daysToEntry, daysToExit: p.daysToExit, phase: p.phase, inWindowBefore: p.inWindowBefore,
    watchOnly: true,
  };
}
