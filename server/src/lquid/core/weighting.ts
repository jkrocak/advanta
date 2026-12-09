/**
 * strategy_weighting@1.0.0: adaptive strategy and sector weighting (Jeremy, t2911u, 2026-12-09).
 *
 * Reason: strategies that start winning should get more emphasis, and a strategy may work better on some sectors than
 * others. Goal: size each new paper entry by how its strategy (and that strategy on that sector) has actually done in
 * FORWARD paper trading, inside bounds, never cutting anything out. Exit: WEIGHTING_V1.enabled = false (config) or the
 * `weighting` switch in lq_settings set to off => every multiplier is 1.0 and sizing is exactly portfolio_alloc@1.0.0.
 *
 * No backtests: the only input is closed positions of the shared paper portfolio from PORTFOLIO_START on.
 * Pure functions, no I/O, so the service and the tests use the same numbers.
 *
 *   strategy weight  w = clamp(1 + slope * lambda * meanR, 0.5, 1.5)   lambda ramps 0 -> 1 from 20 to 60 closed trades
 *   sector tilt      t = clamp(1 + slope * lambda * (meanR_cell - meanR_strategy), 0.75, 1.25)   lambda 0 -> 1 from 10 to 30
 *   multiplier       m = w * t   (applied to the risk-per-trade budget only; every portfolio cap still applies)
 *
 * meanR is the average R of closed trades with each R clipped to [-2, +3], so one outlier cannot swing a weight.
 * The sector tilt is relative to the strategy's own average, so it does not count the strategy's edge twice.
 */
import { PORTFOLIO_START } from './portfolio';

export interface WeightBand { minTrades: number; fullTrades: number; min: number; max: number; slope: number }
export interface WeightingConfig {
  id: 'strategy_weighting';
  version: string;
  /** kill switch (config, not env): false = every multiplier 1.0 */
  enabled: boolean;
  /** forward paper trades only: positions that exited on or after this session */
  since: string;
  /** each trade's R is clipped to this range before averaging */
  rClip: [number, number];
  strategy: WeightBand;
  sector: WeightBand;
}

export const WEIGHTING_V1: WeightingConfig = Object.freeze({
  id: 'strategy_weighting',
  version: '1.0.0',
  enabled: true,
  since: PORTFOLIO_START,
  rClip: Object.freeze([-2, 3]) as unknown as [number, number],
  strategy: Object.freeze({ minTrades: 20, fullTrades: 60, min: 0.5, max: 1.5, slope: 1 }),
  sector: Object.freeze({ minTrades: 10, fullTrades: 30, min: 0.75, max: 1.25, slope: 0.5 }),
}) as WeightingConfig;

export const weightingKey = (c: WeightingConfig = WEIGHTING_V1) => `${c.id}@${c.version}`;
/** the sector used when a symbol has none on file (futures, ETFs, new names): it gets no tilt of its own */
export const NO_SECTOR = 'Other';

/** Strategy family: lower case, no `@version`, no trailing `_v1` / `_v1_1` / `-v2.0` (same rule as client strategyCode.ts). */
export function strategyFamily(id: string): string {
  let s = String(id ?? '').trim().toLowerCase();
  s = s.replace(/@.*$/, '');
  s = s.replace(/[_-]v\d+(?:[._]\d+)*$/, '');
  return s;
}

export interface ClosedTrade { strategyId: string; symbol: string; r: number; exitDate?: string; sector?: string | null }
export interface StrategyStat { n: number; meanR: number; winRate: number; lambda: number; weight: number }
export interface SectorStat { n: number; meanR: number; lambda: number; tilt: number }
export interface WeightTable {
  key: string;
  enabled: boolean;
  since: string;
  /** closed trades counted (after filters) */
  trades: number;
  strategies: Record<string, StrategyStat>;
  /** family -> sector -> stat (only cells with at least one trade) */
  sectors: Record<string, Record<string, SectorStat>>;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round = (x: number, k = 4) => Math.round(x * 10 ** k) / 10 ** k;
/** 0 below minTrades, 1 at fullTrades and above, linear between */
export function ramp(n: number, b: WeightBand): number {
  if (n < b.minTrades) return 0;
  if (b.fullTrades <= b.minTrades) return 1;
  return clamp((n - b.minTrades) / (b.fullTrades - b.minTrades), 0, 1);
}

/** Compute the weight table from closed forward paper trades. Deterministic: same trades, same table. */
export function computeWeights(trades: ClosedTrade[], c: WeightingConfig = WEIGHTING_V1): WeightTable {
  const [lo, hi] = c.rClip;
  const ok = trades.filter((t) => Number.isFinite(t.r) && (!t.exitDate || t.exitDate.slice(0, 10) >= c.since));
  const byFam = new Map<string, ClosedTrade[]>();
  for (const t of ok) {
    const f = strategyFamily(t.strategyId);
    if (!byFam.has(f)) byFam.set(f, []);
    byFam.get(f)!.push(t);
  }
  const strategies: WeightTable['strategies'] = {};
  const sectors: WeightTable['sectors'] = {};
  for (const [f, xs] of [...byFam.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const rs = xs.map((t) => clamp(t.r, lo, hi));
    const mean = rs.reduce((s, r) => s + r, 0) / rs.length;
    const lam = ramp(rs.length, c.strategy);
    const w = clamp(1 + c.strategy.slope * lam * mean, c.strategy.min, c.strategy.max);
    strategies[f] = { n: rs.length, meanR: round(mean), winRate: round(xs.filter((t) => t.r > 0).length / xs.length), lambda: round(lam), weight: round(w) };
    const bySec = new Map<string, number[]>();
    for (const t of xs) {
      const s = t.sector || NO_SECTOR;
      if (!bySec.has(s)) bySec.set(s, []);
      bySec.get(s)!.push(clamp(t.r, lo, hi));
    }
    sectors[f] = {};
    for (const [s, cr] of [...bySec.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const cm = cr.reduce((a, r) => a + r, 0) / cr.length;
      const cl = s === NO_SECTOR ? 0 : ramp(cr.length, c.sector);
      const tilt = clamp(1 + c.sector.slope * cl * (cm - mean), c.sector.min, c.sector.max);
      sectors[f][s] = { n: cr.length, meanR: round(cm), lambda: round(cl), tilt: round(tilt) };
    }
  }
  return { key: weightingKey(c), enabled: c.enabled, since: c.since, trades: ok.length, strategies, sectors };
}

export interface Multiplier { family: string; sector: string; strategy: number; tilt: number; mult: number }
export const NEUTRAL: Readonly<Multiplier> = Object.freeze({ family: '', sector: NO_SECTOR, strategy: 1, tilt: 1, mult: 1 });

/**
 * The size multiplier for one new entry. 1.0 when weighting is off, when there is no table yet, or when the strategy
 * or the cell has too few trades. Always inside [strategy.min * sector.min, strategy.max * sector.max].
 */
export function multiplierFor(table: WeightTable | null | undefined, sleeveId: string, sector: string | null | undefined, on = true, c: WeightingConfig = WEIGHTING_V1): Multiplier {
  const family = strategyFamily(sleeveId);
  const sec = sector || NO_SECTOR;
  if (!on || !c.enabled || !table || table.enabled === false) return { ...NEUTRAL, family, sector: sec };
  const w = clamp(Number(table.strategies?.[family]?.weight ?? 1) || 1, c.strategy.min, c.strategy.max);
  const t = clamp(Number(table.sectors?.[family]?.[sec]?.tilt ?? 1) || 1, c.sector.min, c.sector.max);
  return { family, sector: sec, strategy: w, tilt: t, mult: round(w * t) };
}

/** What moved between two tables (for the weekly review): families / cells whose multiplier changed by >= 0.01. */
export function diffWeights(prev: WeightTable | null | undefined, next: WeightTable): string[] {
  const out: string[] = [];
  const fams = new Set([...Object.keys(prev?.strategies ?? {}), ...Object.keys(next.strategies)]);
  for (const f of [...fams].sort()) {
    const a = prev?.strategies?.[f]?.weight ?? 1;
    const b = next.strategies[f]?.weight ?? 1;
    if (Math.abs(a - b) >= 0.01) out.push(`${f}: x${a.toFixed(2)} -> x${b.toFixed(2)} (${next.strategies[f]?.n ?? 0} trades, mean ${(next.strategies[f]?.meanR ?? 0).toFixed(2)}R)`);
    const secs = new Set([...Object.keys(prev?.sectors?.[f] ?? {}), ...Object.keys(next.sectors[f] ?? {})]);
    for (const s of [...secs].sort()) {
      const x = prev?.sectors?.[f]?.[s]?.tilt ?? 1;
      const y = next.sectors[f]?.[s]?.tilt ?? 1;
      if (Math.abs(x - y) >= 0.01) out.push(`${f} / ${s}: x${x.toFixed(2)} -> x${y.toFixed(2)} (${next.sectors[f]?.[s]?.n ?? 0} trades)`);
    }
  }
  return out;
}
