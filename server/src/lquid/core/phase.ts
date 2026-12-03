import { Bar, Phase } from './types';
import { IndicatorSet } from './indicators';

export interface PhaseRead {
  phase: Phase;
  confidence: 'low' | 'medium' | 'high';
  evidence: string[];
  levels: { rangeLow: number; rangeHigh: number; lookback: number };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/**
 * Deterministic Wyckoff-style phase read from daily bars. Rules are
 * deliberately simple and every conclusion carries its evidence.
 *  - markup:    close > SMA50 > SMA200 and SMA50 rising
 *  - markdown:  close < SMA50, SMA50 falling, and close < SMA200 or SMA50 rolling over hard
 *  - sideways (|SMA50 20-day slope| < 4% and ADX < 25):
 *      accumulation if it follows a decline (close < SMA200 or 120-day return < -15%) and OBV is not falling
 *      distribution if it follows an advance (120-day return > +15%) and OBV is falling
 *  - otherwise uncertain
 */
export function classifyPhase(bars: Bar[], ind: IndicatorSet, i = bars.length - 1): PhaseRead {
  const b = bars[i];
  const ev: string[] = [];
  const s50 = ind.sma50[i];
  const s200 = ind.sma200[i];
  const slope50 = i >= 20 && ind.sma50[i - 20] > 0 ? s50 / ind.sma50[i - 20] - 1 : NaN;
  const ret120 = i >= 120 ? b.c / bars[i - 120].c - 1 : NaN;
  const obv60 = i >= 60 ? ind.obv[i] - ind.obv[i - 60] : NaN;
  const adx = ind.adx14[i];
  const lookback = 20;
  let rh = -Infinity;
  let rl = Infinity;
  for (let k = Math.max(0, i - lookback); k < i; k++) {
    rh = Math.max(rh, bars[k].h);
    rl = Math.min(rl, bars[k].l);
  }
  const levels = { rangeLow: Math.min(rl, b.l), rangeHigh: Math.max(rh, b.h), lookback };

  if (!(s50 > 0)) return { phase: 'uncertain', confidence: 'low', evidence: ['not enough history (< 50 bars)'], levels };
  ev.push(`close ${b.c.toFixed(2)} vs SMA50 ${s50.toFixed(2)}${s200 > 0 ? ` / SMA200 ${s200.toFixed(2)}` : ''}`);
  if (!isNaN(slope50)) ev.push(`SMA50 20-day change ${pct(slope50)}`);
  if (!isNaN(ret120)) ev.push(`120-day return ${pct(ret120)}`);
  if (!isNaN(adx)) ev.push(`ADX ${adx.toFixed(0)}`);
  if (!isNaN(obv60)) ev.push(`OBV 60-day change ${obv60 >= 0 ? 'rising' : 'falling'}`);

  const sideways = Math.abs(slope50) < 0.04 && adx < 25;
  if (b.c > s50 && s50 > s200 && slope50 > 0) {
    return { phase: 'markup', confidence: adx >= 25 ? 'high' : 'medium', evidence: ev, levels };
  }
  if (b.c < s50 && slope50 < -0.04 && (b.c < s200 || slope50 < -0.08 || !(s200 > 0))) {
    return { phase: 'markdown', confidence: b.c < s200 && s50 < s200 ? 'high' : 'medium', evidence: ev, levels };
  }
  if (sideways) {
    ev.push(`sideways: SMA50 flat and ADX < 25; ${lookback}-day range ${levels.rangeLow.toFixed(2)}–${levels.rangeHigh.toFixed(2)}`);
    if ((b.c < s200 || ret120 < -0.15) && obv60 >= 0) return { phase: 'accumulation', confidence: 'medium', evidence: ev, levels };
    if (ret120 > 0.15 && obv60 < 0) return { phase: 'distribution', confidence: 'medium', evidence: ev, levels };
  }
  return { phase: 'uncertain', confidence: 'low', evidence: ev, levels };
}

/**
 * Hysteresis: a new raw phase must hold for `confirm` consecutive bars
 * before it replaces the current one. Walks forward over `window` bars.
 */
export function stablePhase(bars: Bar[], ind: IndicatorSet, i = bars.length - 1, confirm = 3, window = 60): PhaseRead & { since: string; raw: Phase } {
  const start = Math.max(50, i - window);
  let current: Phase = 'uncertain';
  let since = bars[start]?.d ?? bars[i].d;
  let cand: Phase | null = null;
  let candCount = 0;
  let candSince = since;
  let last: PhaseRead = classifyPhase(bars, ind, i);
  for (let k = start; k <= i; k++) {
    const r = k === i ? last : classifyPhase(bars, ind, k);
    if (r.phase === current) {
      cand = null;
      candCount = 0;
      continue;
    }
    if (r.phase === cand) candCount++;
    else {
      cand = r.phase;
      candCount = 1;
      candSince = bars[k].d;
    }
    if (candCount >= confirm) {
      current = cand;
      since = candSince;
      cand = null;
      candCount = 0;
    }
  }
  return { ...last, phase: current, since, raw: last.phase, evidence: last.phase !== current ? [...last.evidence, `today's raw read is ${last.phase}; not yet confirmed (${confirm} bars needed)`] : last.evidence };
}
