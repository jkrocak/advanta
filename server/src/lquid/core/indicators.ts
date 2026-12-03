import { Bar } from './types';

/** Deterministic indicator math. Arrays align with bars; NaN until enough history. */

export function sma(values: number[], n: number): number[] {
  const out = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

export function ema(values: number[], n: number): number[] {
  const out = new Array(values.length).fill(NaN);
  const k = 2 / (n + 1);
  let prev = NaN;
  for (let i = 0; i < values.length; i++) {
    if (i === n - 1) {
      let s = 0;
      for (let j = 0; j < n; j++) s += values[j];
      prev = s / n;
      out[i] = prev;
    } else if (i >= n) {
      prev = values[i] * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

export function trueRange(bars: Bar[]): number[] {
  return bars.map((b, i) =>
    i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c)),
  );
}

/** Wilder ATR */
export function atr(bars: Bar[], n = 14): number[] {
  const tr = trueRange(bars);
  const out = new Array(bars.length).fill(NaN);
  let prev = NaN;
  for (let i = 0; i < bars.length; i++) {
    if (i === n - 1) {
      let s = 0;
      for (let j = 0; j < n; j++) s += tr[j];
      prev = s / n;
      out[i] = prev;
    } else if (i >= n) {
      prev = (prev * (n - 1) + tr[i]) / n;
      out[i] = prev;
    }
  }
  return out;
}

/** Wilder RSI */
export function rsi(closes: number[], n = 14): number[] {
  const out = new Array(closes.length).fill(NaN);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    const g = Math.max(ch, 0);
    const l = Math.max(-ch, 0);
    if (i <= n) {
      gain += g;
      loss += l;
      if (i === n) {
        gain /= n;
        loss /= n;
        out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
      }
    } else {
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
  }
  return out;
}

/** Wilder ADX */
export function adx(bars: Bar[], n = 14): number[] {
  const len = bars.length;
  const out = new Array(len).fill(NaN);
  if (len < 2 * n + 1) return out;
  const tr = trueRange(bars);
  const pdm = new Array(len).fill(0);
  const mdm = new Array(len).fill(0);
  for (let i = 1; i < len; i++) {
    const up = bars[i].h - bars[i - 1].h;
    const dn = bars[i - 1].l - bars[i].l;
    pdm[i] = up > dn && up > 0 ? up : 0;
    mdm[i] = dn > up && dn > 0 ? dn : 0;
  }
  let str = 0, sp = 0, sm = 0;
  for (let i = 1; i <= n; i++) {
    str += tr[i];
    sp += pdm[i];
    sm += mdm[i];
  }
  const dx: number[] = new Array(len).fill(NaN);
  for (let i = n; i < len; i++) {
    if (i > n) {
      str = str - str / n + tr[i];
      sp = sp - sp / n + pdm[i];
      sm = sm - sm / n + mdm[i];
    }
    const pdi = (100 * sp) / str;
    const mdi = (100 * sm) / str;
    dx[i] = pdi + mdi === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / (pdi + mdi);
  }
  let a = 0;
  for (let i = n; i < 2 * n; i++) a += dx[i];
  a /= n;
  out[2 * n - 1] = a;
  for (let i = 2 * n; i < len; i++) {
    a = (a * (n - 1) + dx[i]) / n;
    out[i] = a;
  }
  return out;
}

/** Highest high over the n bars ending at i-1 (excludes bar i). */
export function priorHigh(bars: Bar[], n: number): number[] {
  return bars.map((_, i) => {
    if (i < n) return NaN;
    let m = -Infinity;
    for (let j = i - n; j < i; j++) m = Math.max(m, bars[j].h);
    return m;
  });
}

/** Lowest low over the n bars ending at i-1 (excludes bar i). */
export function priorLow(bars: Bar[], n: number): number[] {
  return bars.map((_, i) => {
    if (i < n) return NaN;
    let m = Infinity;
    for (let j = i - n; j < i; j++) m = Math.min(m, bars[j].l);
    return m;
  });
}

/** On-balance volume */
export function obv(bars: Bar[]): number[] {
  const out: number[] = [];
  let v = 0;
  bars.forEach((b, i) => {
    if (i > 0) v += b.c > bars[i - 1].c ? b.v : b.c < bars[i - 1].c ? -b.v : 0;
    out.push(v);
  });
  return out;
}

export interface IndicatorSet {
  close: number[];
  sma5: number[];
  sma20: number[];
  sma50: number[];
  sma200: number[];
  atr14: number[];
  rsi14: number[];
  rsi2: number[];
  adx14: number[];
  vol50: number[];
  obv: number[];
}

export function computeIndicators(bars: Bar[]): IndicatorSet {
  const close = bars.map((b) => b.c);
  return {
    close,
    sma5: sma(close, 5),
    sma20: sma(close, 20),
    sma50: sma(close, 50),
    sma200: sma(close, 200),
    atr14: atr(bars, 14),
    rsi14: rsi(close, 14),
    rsi2: rsi(close, 2),
    adx14: adx(bars, 14),
    vol50: sma(bars.map((b) => b.v), 50),
    obv: obv(bars),
  };
}
