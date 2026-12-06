/**
 * Strategy variants (docs/STRATEGY-VARIANTS.md). PURE and READ-ONLY: given a flagged buy and the daily bars, work out what three
 * "arms" would have done. It places nothing, writes nothing and feeds no decision. Same bars + same inputs = same answer.
 *
 *   take  : the parent default. Buy as the strategy said (the real fill if it filled, else the next open).
 *   wait  : buy only after a trigger (price confirms or the skeptic re-run clears), within MAX_WAIT sessions, at the next open.
 *   skeptic: what the skeptic would have done: take x its size multiplier (VETO = 0).
 *
 * Every arm is measured to the SAME end date (the take-now entry session + h - 1), as a return on the capital the order was
 * given. An arm that is not in the market at the end date scores 0 (cash). That keeps the arms comparable.
 */
import { Bar } from './types';

export const VARIANTS_RULES = {
  version: 'variants_v1@1.0.0',
  horizons: [1, 3, 5, 10] as const,
  /** sessions after the decision session the wait arm may take to trigger */
  maxWait: 5,
  /** the horizon the promotion test reads */
  primaryHorizon: 5,
  /** matched flagged trades needed before a variant is called */
  minSample: 20,
  /** |t| of the paired difference needed */
  minT: 2,
};
export type Horizon = (typeof VARIANTS_RULES.horizons)[number];
export type ArmKey = 'take' | 'wait' | 'skeptic';
export type Rets = Record<number, number | null>;

export interface ArmInput {
  /** intraday sleeves decide inside the signal day, daily sleeves after the signal close */
  kind: 'daily' | 'intraday';
  signalDate: string;
  refPrice: number;
  /** the real fill, when the order filled */
  fillPrice?: number | null;
  fillDate?: string | null;
  /** skeptic size multiplier (0 for a VETO) */
  mult: number;
  /** completed daily bars, oldest first */
  bars: Bar[];
  /** per session after the decision session, k = 1..maxWait: did the skeptic re-run PASS at that close? null = no such bar yet */
  cleared: (boolean | null)[];
}

export interface TakeArm { status: 'pending' | 'in'; entryDate: string | null; entryPrice: number; ret: Rets; last: number | null }
export interface WaitArm {
  /** waiting: still inside the window, no trigger | buy_next_open: triggered, the entry bar is not here yet | entered | expired: no trigger in time (nothing bought) */
  status: 'waiting' | 'buy_next_open' | 'entered' | 'expired' | 'pending';
  trigger: 'price' | 'cleared' | 'price+cleared' | null;
  triggerDate: string | null;
  entryDate: string | null;
  entryPrice: number | null;
  sessionsLeft: number;
  ret: Rets;
}
export interface Arms { take: TakeArm; wait: WaitArm; skeptic: { ret: Rets } }

const H = VARIANTS_RULES.horizons;
/** the decision session s0: daily = the signal day (decided after its close); intraday = the session before the signal day (it is still forming) */
export function decisionIdx(kind: 'daily' | 'intraday', signalDate: string, bars: Bar[]): number {
  signalDate = signalDate.slice(0, 10); // intraday orders carry 'YYYY-MM-DD HH:MM'
  let sig = -1;
  for (let i = 0; i < bars.length; i++) if (bars[i].d <= signalDate) sig = i;
  const here = sig >= 0 && bars[sig].d === signalDate;
  return kind === 'daily' ? sig : here ? sig - 1 : sig;
}
const pct = (end: number, entry: number) => (entry > 0 ? end / entry - 1 : null);

export function computeArms(a: ArmInput): Arms {
  const { bars } = a;
  a = { ...a, signalDate: a.signalDate.slice(0, 10) };
  const s0 = decisionIdx(a.kind, a.signalDate, bars);

  // ---- take: the parent default
  let ti = s0 + 1; // first session in which the order can be live (daily: next open; intraday: the signal day)
  if (a.fillDate) { const f = bars.findIndex((b) => b.d === a.fillDate); if (f >= 0) ti = f; }
  const tBar = bars[ti];
  const entryPrice = a.fillPrice && a.fillPrice > 0 ? a.fillPrice : a.kind === 'intraday' ? a.refPrice : tBar?.o ?? a.refPrice;
  const takeIn = !!tBar && ti > s0;
  const takeRet: Rets = {};
  for (const h of H) { const e = bars[ti + h - 1]; takeRet[h] = takeIn && e ? pct(e.c, entryPrice) : null; }
  const last = takeIn && bars.length ? pct(bars[bars.length - 1].c, entryPrice) : null;
  const take: TakeArm = { status: takeIn ? 'in' : 'pending', entryDate: takeIn ? tBar.d : null, entryPrice, ret: takeRet, last };

  // ---- wait: buy after a trigger, next open, within maxWait sessions of the decision
  const wait: WaitArm = { status: 'waiting', trigger: null, triggerDate: null, entryDate: null, entryPrice: null, sessionsLeft: VARIANTS_RULES.maxWait, ret: {} };
  if (s0 < 0) wait.status = 'pending';
  else {
    let hit = -1; let how: WaitArm['trigger'] = null;
    for (let k = 1; k <= VARIANTS_RULES.maxWait; k++) {
      const i = s0 + k;
      if (!bars[i]) break;
      const price = bars[i].c > bars[i - 1].h; // closed above the prior session's high
      const clr = a.cleared[k - 1] === true;
      wait.sessionsLeft = VARIANTS_RULES.maxWait - k;
      if (price || clr) { hit = i; how = price && clr ? 'price+cleared' : price ? 'price' : 'cleared'; break; }
    }
    if (hit >= 0) {
      wait.trigger = how; wait.triggerDate = bars[hit].d;
      const eb = bars[hit + 1];
      if (eb) { wait.status = 'entered'; wait.entryDate = eb.d; wait.entryPrice = eb.o; } else wait.status = 'buy_next_open';
    } else if (!bars[s0 + VARIANTS_RULES.maxWait]) {
      wait.status = 'waiting';
      wait.sessionsLeft = Math.max(0, VARIANTS_RULES.maxWait - Math.max(0, bars.length - 1 - s0));
    } else { wait.status = 'expired'; wait.sessionsLeft = 0; }
    const we = wait.status === 'entered' ? bars.findIndex((b) => b.d === wait.entryDate) : -1;
    for (const h of H) {
      const endI = ti + h - 1;
      const e = bars[endI];
      if (!takeIn || !e) { wait.ret[h] = null; continue; }
      if (wait.status === 'entered' && we <= endI && wait.entryPrice) wait.ret[h] = pct(e.c, wait.entryPrice);
      else wait.ret[h] = 0; // not in the market at the end date: cash
    }
  }
  const sk: Rets = {};
  for (const h of H) sk[h] = takeRet[h] == null ? null : takeRet[h]! * Math.max(0, Math.min(1, a.mult));
  return { take, wait, skeptic: { ret: sk } };
}

/* ---------------- roll-up ---------------- */
export interface Pair { take: number; arm: number }
export interface ArmStat { n: number; mean: number | null; win: number | null; diff: number | null; t: number | null; status: 'collecting' | 'candidate' | 'worse' | 'no clear edge' }

export function statFor(pairs: Pair[], h: number = VARIANTS_RULES.primaryHorizon): ArmStat {
  const n = pairs.length;
  if (!n) return { n: 0, mean: null, win: null, diff: null, t: null, status: 'collecting' };
  const mean = pairs.reduce((s, p) => s + p.arm, 0) / n;
  const win = pairs.filter((p) => p.arm > 0).length / n;
  const d = pairs.map((p) => p.arm - p.take);
  const dm = d.reduce((s, x) => s + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(d.reduce((s, x) => s + (x - dm) ** 2, 0) / (n - 1)) : 0;
  const t = n > 1 && sd > 1e-12 ? dm / (sd / Math.sqrt(n)) : null;
  let status: ArmStat['status'] = 'collecting';
  if (n >= VARIANTS_RULES.minSample && h === VARIANTS_RULES.primaryHorizon) status = t != null && t >= VARIANTS_RULES.minT && dm > 0 ? 'candidate' : t != null && t <= -VARIANTS_RULES.minT ? 'worse' : 'no clear edge';
  return { n, mean, win, diff: dm, t, status };
}

/** pairs of (take, arm) returns for the rows where both have matured at horizon h */
export function pairsAt(rows: { arms: Arms }[], arm: ArmKey, h: number): Pair[] {
  const out: Pair[] = [];
  for (const r of rows) {
    const t = r.arms.take.ret[h];
    const x = arm === 'take' ? t : arm === 'wait' ? r.arms.wait.ret[h] : r.arms.skeptic.ret[h];
    if (t != null && x != null) out.push({ take: t, arm: x });
  }
  return out;
}
