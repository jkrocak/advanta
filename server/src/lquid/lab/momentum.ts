/**
 * LAB, momentum_first_pullback@1.0.0 (frozen; see docs/LAB-MOMENTUM-FIRST-PULLBACK.md).
 * Forward test of a known idea (Ross Cameron's 1-minute first pullback). Rules are fixed here and never tuned;
 * a change is a new version tested separately. Paper/simulated only: nothing in the trading path reads lab output.
 * Pure functions, no I/O.
 */
export const LAB_IDEA = 'momentum_first_pullback';
export const LAB_VERSION = '1.0.0';
export const LAB_ID = `${LAB_IDEA}@${LAB_VERSION}`;

export const RULES = Object.freeze({
  minRelVol: 5, // today's volume so far / 3-month average daily volume
  minGainPct: 10, // % up on the day
  minPrice: 2,
  maxPrice: 20,
  maxFloat: 20_000_000,
  windowEt: { from: 7 * 60, to: 10 * 60 }, // entries only 07:00–10:00 ET
  flatEt: 10 * 60 + 30, // any open simulated trade is closed at the 10:30 ET bar close
  maxRetrace: 0.5, // pullback must retrace < 50% of the surge
  surgeLookback: 30, // bars before the surge high in which the surge low is found
  minSurgePct: 0.05, // the surge (low → high) must be at least 5%
  targetR: 2, // target = 2 × risk
  slippage: 0.0025, // 0.25% against us on every simulated fill
  toppingTail: { wickToBody: 2, wickToRange: 0.5 }, // exit substitute for tape reading
  day: { maxLossR: -2, giveBackFrac: 0.5, giveBackMinPeakR: 2, maxConsecLosses: 2 },
});

export type Pillar = { value: number | boolean | null; pass: boolean | null }; // null = unknown (never counts as passed)
export interface Pillars { relVol: Pillar; gain: Pillar; price: Pillar; float: Pillar; news: Pillar; topGainer: boolean }

export function pillars(x: { price: number | null; changePct: number | null; volume: number | null; avgVolume: number | null; float: number | null; news: boolean | null; topGainer: boolean }): Pillars {
  const rv = x.volume != null && x.avgVolume ? x.volume / x.avgVolume : null;
  const p = (v: number | boolean | null, ok: (v: any) => boolean): Pillar => ({ value: v, pass: v == null ? null : ok(v) });
  return {
    relVol: p(rv, (v) => v >= RULES.minRelVol),
    gain: p(x.changePct, (v) => v >= RULES.minGainPct),
    price: p(x.price, (v) => v >= RULES.minPrice && v <= RULES.maxPrice),
    float: p(x.float, (v) => v < RULES.maxFloat),
    news: p(x.news, (v) => v === true),
    topGainer: x.topGainer,
  };
}
/** All five pillars pass (news may be replaced by being the day's #1 gainer). Unknown = not passed. */
export function qualifies(p: Pillars) {
  const news = p.news.pass === true || p.topGainer;
  return p.relVol.pass === true && p.gain.pass === true && p.price.pass === true && p.float.pass === true && news;
}

export interface Bar { t: number; o: number; h: number; l: number; c: number; v: number; m: number } // m = minutes after midnight ET
export interface SimTrade {
  symbol: string; entryAt: number; entry: number; stop: number; target: number; risk: number
  exitAt: number | null; exit: number | null; reason: string | null; r: number | null; open: boolean; setup: Record<string, number>
}

function ema(vals: number[], n: number) { const k = 2 / (n + 1); const out: number[] = []; vals.forEach((v, i) => out.push(i ? v * k + out[i - 1] * (1 - k) : v)); return out; }
function vwap(b: Bar[]) { let pv = 0, vv = 0; return b.map((x) => { pv += ((x.h + x.l + x.c) / 3) * x.v; vv += x.v; return vv ? pv / vv : x.c; }); }

/**
 * Simulate one stock for one day on 1-minute bars (premarket included), only looking for entries at or after
 * `fromT` (the time the stock first passed all pillars). At most one trade per stock per day (no re-entry).
 * Fills are pessimistic and fixed: entry at the open of the bar AFTER the trigger bar + slippage; stop/target
 * exits at the level (stop also takes slippage, or the bar open if it gapped through); if a bar touches both the
 * stop and the target, the stop is assumed first. Halts and gaps inside a bar are not modelled.
 */
export function simulate(symbol: string, bars: Bar[], fromT: number): SimTrade | null {
  if (bars.length < 15) return null;
  const closes = bars.map((b) => b.c), e9 = ema(closes, 9), vw = vwap(bars);
  const S = RULES.slippage;
  for (let j = 2; j < bars.length - 1; j++) {
    const b = bars[j];
    if (b.t < fromT || b.m < RULES.windowEt.from || b.m >= RULES.windowEt.to) continue;
    // trigger: the first candle to make a new high over the previous candle, after a pullback from a surge high
    if (!(b.h > bars[j - 1].h)) continue;
    let k = -1, sh = -Infinity; // surge high = highest high before the pullback
    for (let i = j - 1; i >= Math.max(0, j - RULES.surgeLookback); i--) if (bars[i].h > sh) { sh = bars[i].h; k = i; }
    if (k < 0 || k >= j - 1) continue; // need at least one pullback candle between the high and the trigger
    let lo = Infinity, li = -1;
    for (let i = Math.max(0, k - RULES.surgeLookback); i <= k; i++) if (bars[i].l < lo) { lo = bars[i].l; li = i; }
    if (!(sh / lo - 1 >= RULES.minSurgePct)) continue;
    let pl = Infinity;
    for (let i = k + 1; i < j; i++) pl = Math.min(pl, bars[i].l);
    if (!((sh - pl) < RULES.maxRetrace * (sh - lo))) continue;
    let gv = 0, gn = 0, rv = 0, rn = 0, broke = false;
    for (let i = li; i < j; i++) { const x = bars[i]; if (x.c >= x.o) { gv += x.v; gn++; } else { rv += x.v; rn++; } }
    for (let i = k + 1; i < j; i++) if (bars[i].c < vw[i] || bars[i].c < e9[i]) broke = true;
    if (broke || !(gn && (rn === 0 || gv / gn > rv / rn))) continue;
    const nb = bars[j + 1];
    const entry = Math.max(nb.o, bars[j - 1].h) * (1 + S);
    const stop = pl;
    if (!(entry > stop)) continue;
    const risk = entry - stop, target = entry + RULES.targetR * risk;
    const t: SimTrade = { symbol, entryAt: nb.t, entry, stop, target, risk, exitAt: null, exit: null, reason: null, r: null, open: true, setup: { surgeLow: lo, surgeHigh: sh, pullbackLow: pl, triggerAt: b.t } };
    const close = (i: number, px: number, why: string) => { t.exitAt = bars[i].t; t.exit = px; t.reason = why; t.r = (px - entry) / risk; t.open = false; };
    for (let i = j + 1; i < bars.length; i++) {
      const x = bars[i];
      if (x.l <= stop) { close(i, Math.min(x.o, stop) * (1 - S), 'stop'); break; }
      if (x.h >= target) { close(i, target, 'target'); break; }
      if (x.m >= RULES.flatEt) { close(i, x.c * (1 - S), 'time'); break; }
      if (i + 1 >= bars.length) break; // the next bar is not here yet: still open
      const body = Math.abs(x.c - x.o), wick = x.h - Math.max(x.c, x.o), range = x.h - x.l;
      if (x.c > entry && range > 0 && wick >= RULES.toppingTail.wickToBody * Math.max(body, 1e-9) && wick >= RULES.toppingTail.wickToRange * range) { close(i + 1, bars[i + 1].o * (1 - S), 'topping_tail'); break; }
      if (x.c < e9[i] || x.c < vw[i]) { close(i + 1, bars[i + 1].o * (1 - S), x.c < vw[i] ? 'below_vwap' : 'below_ema9'); break; }
    }
    return t;
  }
  return null;
}

/** Day walk-away rules, applied to the day's simulated trades in entry order; trades after a stop are dropped. */
export function applyDayRules<T extends { entryAt: number; r: number | null; open: boolean }>(trades: T[]): { kept: T[]; stoppedBy: string | null } {
  const kept: T[] = [];
  let sum = 0, peak = 0, consec = 0;
  for (const t of [...trades].sort((a, b) => a.entryAt - b.entryAt)) {
    const D = RULES.day;
    if (sum <= D.maxLossR) return { kept, stoppedBy: 'max_daily_loss' };
    if (peak >= D.giveBackMinPeakR && sum <= peak * (1 - D.giveBackFrac)) return { kept, stoppedBy: 'gave_back_half' };
    if (consec >= D.maxConsecLosses) return { kept, stoppedBy: 'bearish_theme' };
    kept.push(t);
    if (t.open || t.r == null) continue;
    sum += t.r; peak = Math.max(peak, sum); consec = t.r < 0 ? consec + 1 : 0;
  }
  return { kept, stoppedBy: null };
}
