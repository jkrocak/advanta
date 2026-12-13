/**
 * Intraday ("_live") triggers for bench strategies (docs/INTRADAY-TRIGGER-SPEC.md, live_trigger@1.0.0). Pure, no I/O.
 *
 * A live version is its close-based parent with the SAME rules and only the trigger timing changed:
 *  - slow context is frozen at the open: completed daily bars up to the prior session (profiles, shelves, push / trigger
 *    windows, earnings, the $5 filter, the market filter as of the prior close);
 *  - the ONE stated rule change: the stop uses the PRIOR session's ATR(14), because today's ATR needs today's full range;
 *  - the condition is read on the live price: the parent's evaluator runs on a provisional session bar whose close is the
 *    live quote (these parents read only the session's close, never its high, low, open or volume);
 *  - a false-trigger guard: the condition must hold on two consecutive 5-minute sweeps;
 *  - on the entry day, stops and targets are tested only on data AFTER the fill (no leak from earlier prints).
 */
import { makeContext, evaluate, CheckResult, SignalContext, StrategyConfig } from './strategies';
import { IBar } from './intraday';
import { Bar } from './types';

export const LIVE_TRIGGER_VERSION = 'live_trigger@1.0.0';
export const LIVE = Object.freeze({
  sweepMin: 5, // quote sweep cadence (ET wall-clock grid), regular hours only
  armAtr: 1, // armed when the trigger is within 1 x ATR of the reference price
  armProbes: 4, // probe prices per side across +-1 ATR when arming
  slippage: 0.0005, // 5 bp on top of the 5 bp cost per side
  hourMs: 60 * 60e3,
});

/** A live config: the parent with its own family id, rules unchanged, trigger timing intraday. */
export function liveOf(parent: StrategyConfig, id: string, short: string): StrategyConfig {
  const c: any = JSON.parse(JSON.stringify(parent));
  delete c.family;
  Object.assign(c, {
    id,
    version: '1.0.0',
    name: `${parent.name} (intraday trigger)`,
    short,
    trigger: 'intraday',
    parent: parent.family ?? parent.id,
    source: [
      ...parent.source,
      `Intraday version of ${parent.family ?? parent.id}@${parent.version} (docs/INTRADAY-TRIGGER-SPEC.md, Jeremy 2026-12-13 3:31 PM CT: "If we meet those conditions at any point, then I say we go ahead with it"). Rules unchanged except trigger timing: context frozen at the prior close, the condition read on the live price every 5 minutes and held on two consecutive sweeps, fill at that quote plus 5 bp slippage (plus the 5 bp cost), and the stop from the prior session's ATR(14). Bench only, paired with its close-based parent.`,
    ],
  });
  const freeze = (o: any) => { Object.values(o).forEach((v) => v && typeof v === 'object' && freeze(v)); return Object.freeze(o); };
  return freeze(c) as StrategyConfig;
}

export const isLive = (cfg: Pick<StrategyConfig, 'trigger'>) => cfg.trigger === 'intraday';

/** Truncate a context to the sessions BEFORE `date` (frozen context for that day). Indicators are causal, so slicing is exact. */
export function frozenBefore(ctx: SignalContext, date: string): SignalContext {
  const n = ctx.bars.findIndex((b) => b.d >= date);
  if (n < 0) return ctx;
  const bars = ctx.bars.slice(0, n);
  const ind: any = {};
  for (const [k, v] of Object.entries(ctx.ind)) ind[k] = Array.isArray(v) ? v.slice(0, n) : v;
  return makeContext(ctx.symbol, bars, ind, ctx.marketUp, ctx.marketClose, ctx.earnings);
}

/**
 * Evaluate a live config at `price` on `today`, given the context frozen at the prior close. The provisional session bar
 * carries the live price as its close; ATR for the session is the prior session's ATR; the market filter is the prior
 * session's reading.
 */
export function liveEvaluate(cfg: StrategyConfig, frozen: SignalContext, today: string, price: number): CheckResult | null {
  const n = frozen.bars.length;
  if (!n || frozen.bars[n - 1].d >= today || !(price > 0)) return null;
  const bars: Bar[] = [...frozen.bars, { d: today, o: price, h: price, l: price, c: price, v: 0 }];
  const ind: any = {};
  for (const [k, v] of Object.entries(frozen.ind)) ind[k] = Array.isArray(v) ? [...v, k === 'atr14' ? v[n - 1] : NaN] : v;
  const prior = frozen.bars[n - 1].d;
  const ctx = makeContext(frozen.symbol, bars, ind, () => frozen.marketUp(prior), frozen.marketClose, frozen.earnings);
  return evaluate(ctx, n, cfg);
}

/** Armed: some price within +-1 x ATR (prior session's) of `ref` would meet every condition today. */
export function isArmed(cfg: StrategyConfig, frozen: SignalContext, today: string, ref: number): boolean {
  const n = frozen.bars.length;
  const atr = n ? frozen.ind.atr14[n - 1] : NaN;
  if (!(ref > 0) || !isFinite(atr)) return false;
  for (let k = -LIVE.armProbes; k <= LIVE.armProbes; k++) {
    const p = ref + (k / LIVE.armProbes) * LIVE.armAtr * atr;
    if (p > 0 && liveEvaluate(cfg, frozen, today, p)?.allPass) return true;
  }
  return false;
}

/**
 * The two-sweep guard. `prev` is what the previous sweep saw for this strategy and symbol (or null). Confirms only when the
 * condition holds now AND held on the immediately previous sweep, at least one sweep interval earlier.
 */
export interface GuardMark { at: number; slot: number; price: number }
export function guardStep(prev: GuardMark | null, met: boolean, now: number, slot: number, price: number): { next: GuardMark | null; confirm: boolean; firstAt: number | null } {
  if (!met) return { next: null, confirm: false, firstAt: null };
  if (prev && prev.slot === slot - 1 && now - prev.at >= (LIVE.sweepMin * 60e3) / 2) return { next: { at: now, slot, price }, confirm: true, firstAt: prev.at };
  return { next: { at: now, slot, price }, confirm: false, firstAt: null };
}

/**
 * The entry day's bar for stepping a trade filled intraday at `fillT`, built ONLY from data after the fill:
 *  - quotes seen after the fill (`postHigh` / `postLow`);
 *  - 1h bars that start at or after the fill;
 *  - the hour that contains the fill is ambiguous (its high and low may have printed before the fill): it counts only
 *    against the trade, i.e. only if it reaches the stop (the conservative rule: the stop wins); never for the target.
 * Returns null when nothing after the fill is known (the trade is then stepped from the next session as usual).
 */
export function postFillBar(o: { side: 'long' | 'short'; fillT: number; fill: number; stop: number; day: string; postHigh?: number | null; postLow?: number | null; dayClose?: number | null }, hours: IBar[]): Bar | null {
  let h = -Infinity, l = Infinity, close: number | null = null;
  if (o.postHigh != null && isFinite(o.postHigh)) h = Math.max(h, o.postHigh);
  if (o.postLow != null && isFinite(o.postLow)) l = Math.min(l, o.postLow);
  const day = hours.filter((b) => b.d.slice(0, 10) === o.day).sort((a, b) => a.t - b.t);
  for (const b of day) {
    if (b.t >= o.fillT) { h = Math.max(h, b.h); l = Math.min(l, b.l); close = b.c; continue; }
    if (b.t + LIVE.hourMs > o.fillT) { // the hour that contains the fill: only against the trade
      if (o.side === 'long' && b.l <= o.stop) l = Math.min(l, b.l);
      if (o.side === 'short' && b.h >= o.stop) h = Math.max(h, b.h);
      close = b.c;
    }
  }
  if (!isFinite(h) && !isFinite(l)) return null;
  const c = o.dayClose ?? close ?? o.fill;
  return { d: o.day, o: o.fill, h: Math.max(isFinite(h) ? h : o.fill, o.fill, c), l: Math.min(isFinite(l) ? l : o.fill, o.fill, c), c, v: 0 };
}
