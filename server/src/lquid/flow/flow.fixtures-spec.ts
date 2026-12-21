/** Deterministic fixtures for the Flow view tests (excluded from the build by the *spec.ts pattern; not a test file). */
import { B5, etMs, M1, M1_MS, M5_MS, rthOpenMs } from './flow.core';

export const D = '2026-12-17'; // Thursday
export const PD = '2026-12-16'; // Wednesday
export const ET = (d: string, hh: number, mm: number, ss = 0) => etMs(d, hh, mm) + ss * 1000;

export const m1 = (d: string, hh: number, mm: number, o: number, h: number, l: number, c: number, v = 1000): M1 => ({ t: etMs(d, hh, mm), o, h, l, c, v });

/** 5m bar k (0 = 09:30) of session d */
export function b5(d: string, k: number, o: number, h: number, l: number, c: number, v = 1000): B5 {
  const t = rthOpenMs(d) + k * M5_MS;
  return { t, end: t + M5_MS, o, h, l, c, v, n: 5, s: d };
}
export const series = (d: string, rows: [number, number, number, number][], k0 = 0) => rows.map((r, i) => b5(d, k0 + i, ...r));

/** seeded PRNG (mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a full RTH session of 1m bars (390, or 210 on an early close) as a seeded random walk from p0 */
export function walk1m(d: string, p0: number, seed: number, minutes = 390, vol = 0.0012): M1[] {
  const r = rng(seed);
  const out: M1[] = [];
  let p = p0;
  const open = rthOpenMs(d);
  for (let i = 0; i < minutes; i++) {
    const o = p;
    const c = Math.max(1, o * (1 + (r() - 0.5) * 2 * vol));
    const h = Math.max(o, c) * (1 + r() * vol * 0.6);
    const l = Math.min(o, c) * (1 - r() * vol * 0.6);
    out.push({ t: open + i * M1_MS, o: +o.toFixed(4), h: +h.toFixed(4), l: +l.toFixed(4), c: +c.toFixed(4), v: Math.round(500 + r() * 4000) });
    p = c;
  }
  return out.map((b) => ({ ...b, h: Math.max(b.h, b.o, b.c), l: Math.min(b.l, b.o, b.c) }));
}

/** a 5m series as a seeded random walk (for replay) */
export function walk5m(d: string, p0: number, seed: number, n = 78, vol = 0.004): B5[] {
  const r = rng(seed);
  const out: B5[] = [];
  let p = p0;
  for (let k = 0; k < n; k++) {
    const o = p;
    const jump = r() < 0.08 ? (r() - 0.5) * 8 * vol : 0; // occasional displacement
    const c = Math.max(1, o * (1 + (r() - 0.5) * 2 * vol + jump));
    const h = Math.max(o, c) * (1 + r() * vol);
    const l = Math.min(o, c) * (1 - r() * vol);
    out.push(b5(d, k, +o.toFixed(4), +h.toFixed(4), +l.toFixed(4), +c.toFixed(4), Math.round(1e4 + r() * 5e4)));
    p = c;
  }
  return out;
}
