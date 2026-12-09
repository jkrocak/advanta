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
 *
 * v1.1.0 adds the ENTRY-SELECTION tilt (Jeremy, t2915u): not how much, but how likely. Per strategy x sector and per
 * strategy x stock the same forward results move the entry bar by a bounded amount:
 *   shift = clamp(-slope * (effectiveMeanR_cell - meanR_strategy), -maxEasier, +maxStricter)      (in "span" units)
 *   weak cell   => shift > 0: the setup's score must clear lo + shift*span (a stronger setup), and ranks lower
 *   strong cell => shift < 0: no extra bar (the pass/fail rules are frozen and are the lowest bar allowed) and ranks higher
 * effectiveMeanR_sector = meanR_strategy + lambda_sector * (meanR_sector - meanR_strategy);
 * effectiveMeanR_stock  = effectiveMeanR_sector + lambda_stock * (meanR_stock - effectiveMeanR_sector)   (stock shrinks toward its sector, then the strategy).
 * Never an exclusion: the shift is capped, so a setup strong enough always passes. Strict-pattern strategies are never gated.
 */
import { PORTFOLIO_START } from './portfolio';

export interface WeightBand { minTrades: number; fullTrades: number; min: number; max: number; slope: number }
export interface SelectionBand { minTrades: number; fullTrades: number }
export interface SelectionConfig {
  /** kill switch for the selection tilt alone (config, not env): false = no shift anywhere */
  enabled: boolean;
  sector: SelectionBand;
  stock: SelectionBand;
  /** shift per 1R of effective average-R difference, in span units */
  slope: number;
  /** largest stricter shift (weak cell), in span units */
  maxStricter: number;
  /** largest easier shift (strong cell), in span units (rank bonus only; see core notes) */
  maxEasier: number;
}
export interface WeightingConfig {
  id: 'strategy_weighting';
  version: string;
  /** kill switch (config, not env): false = every multiplier 1.0 and no selection shift */
  enabled: boolean;
  /** forward paper trades only: positions that exited on or after this session */
  since: string;
  /** each trade's R is clipped to this range before averaging */
  rClip: [number, number];
  strategy: WeightBand;
  sector: WeightBand;
  selection: SelectionConfig;
}

export const WEIGHTING_V1: WeightingConfig = Object.freeze({
  id: 'strategy_weighting',
  version: '1.1.0',
  enabled: true,
  since: PORTFOLIO_START,
  rClip: Object.freeze([-2, 3]) as unknown as [number, number],
  strategy: Object.freeze({ minTrades: 20, fullTrades: 60, min: 0.5, max: 1.5, slope: 1 }),
  sector: Object.freeze({ minTrades: 10, fullTrades: 30, min: 0.75, max: 1.25, slope: 0.5 }),
  selection: Object.freeze({
    enabled: true,
    sector: Object.freeze({ minTrades: 10, fullTrades: 30 }),
    stock: Object.freeze({ minTrades: 25, fullTrades: 75 }),
    slope: 0.25,
    maxStricter: 0.25,
    maxEasier: 0.15,
  }),
}) as WeightingConfig;

/**
 * How each strategy's own setup score is read for the selection tilt. Pre-registered, not fitted to any results.
 *   lo   = the lowest score the strategy's frozen rules already accept (the neutral bar: no extra gate at shift 0)
 *   span = one natural width of that score; a shift of 0.25 asks for lo + 0.25 * span
 *   gate = a weak cell may demand a stronger score (only where the score measures setup strength);
 *   rank = the tilt moves the setup up or down the ranking when slots are limited
 * Strict patterns never gate: wolfe_wave's reward:risk is itself a pattern rule, so it is rank-only; the session model
 * has no candidate pool, so it is recorded only. Cipher's score is a ranker (wave-low rise plus a shelf bonus), so rank-only.
 */
export interface SelectionRef { lo: number; span: number; gate: boolean; rank: boolean; strict?: boolean; note: string }
export const SELECTION_REF: Readonly<Record<string, SelectionRef>> = Object.freeze({
  pullback_rsi2: { lo: -5, span: 5, gate: true, rank: true, note: 'score = -RSI(2); rule is RSI(2) < 5' },
  double7_pullback: { lo: -60, span: 40, gate: true, rank: true, note: 'score = -RSI(2); the rule is a 7-day closing low, RSI only ranks' },
  base_breakout: { lo: 1.4, span: 1.4, gate: true, rank: true, note: 'score = breakout volume multiple; rule is >= 1.4x' },
  pead: { lo: 0, span: 0.1, gate: true, rank: true, note: 'score = 2-day reaction vs SPY; rule is > 0' },
  high52_momentum: { lo: 0, span: 0.5, gate: true, rank: true, note: 'score = 6-month return' },
  range_reversion: { lo: 1.5, span: 1.5, gate: true, rank: true, note: 'score = reward:risk to the value-area high; rule is >= 1.5' },
  cipher_confluence: { lo: 0, span: 20, gate: false, rank: true, note: 'score = wave-low rise (+1000 shelf bonus); rank only' },
  wolfe_wave: { lo: 1.5, span: 1.5, gate: false, rank: true, strict: true, note: 'strict pattern: reward:risk is a pattern rule; rank only, never gated' },
  session_model: { lo: 0, span: 1, gate: false, rank: false, strict: true, note: 'strict pattern, no candidate pool: recorded only' },
});
export function selectionRef(family: string): SelectionRef | null {
  return SELECTION_REF[family] ?? SELECTION_REF[family.replace(/_(1h|4h)$/, '')] ?? null;
}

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
export interface SelCell { n: number; meanR: number; lambda: number; shift: number }
export interface WeightTable {
  key: string;
  enabled: boolean;
  since: string;
  /** closed trades counted (after filters) */
  trades: number;
  strategies: Record<string, StrategyStat>;
  /** family -> sector -> stat (only cells with at least one trade) */
  sectors: Record<string, Record<string, SectorStat>>;
  /** v1.1.0: entry-selection shifts per family (absent in 1.0.0 tables = neutral) */
  selection?: Record<string, { n: number; ok: boolean; sector: Record<string, SelCell>; stock: Record<string, SelCell & { sector: string }> }>;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round = (x: number, k = 4) => Math.round(x * 10 ** k) / 10 ** k + 0; // + 0 turns -0 into 0
/** 0 below minTrades, 1 at fullTrades and above, linear between */
export function ramp(n: number, b: WeightBand): number {
  if (n < b.minTrades) return 0;
  if (b.fullTrades <= b.minTrades) return 1;
  return clamp((n - b.minTrades) / (b.fullTrades - b.minTrades), 0, 1);
}

const sramp = (n: number, b: SelectionBand) => ramp(n, { minTrades: b.minTrades, fullTrades: b.fullTrades, min: 0, max: 0, slope: 0 });

/** Compute the weight table from closed forward paper trades. Deterministic: same trades, same table. */
export function computeWeights(trades: ClosedTrade[], c: WeightingConfig = WEIGHTING_V1): WeightTable {
  const [lo, hi] = c.rClip;
  const ok = trades.filter((t) => Number.isFinite(t.r) && (!t.exitDate || t.exitDate.slice(0, 10) >= c.since));
  // a fixed order, so the same trades always add up to the same floats
  ok.sort((a, b) => a.strategyId.localeCompare(b.strategyId) || a.symbol.localeCompare(b.symbol) || String(a.exitDate ?? '').localeCompare(String(b.exitDate ?? '')) || a.r - b.r);
  const byFam = new Map<string, ClosedTrade[]>();
  for (const t of ok) {
    const f = strategyFamily(t.strategyId);
    if (!byFam.has(f)) byFam.set(f, []);
    byFam.get(f)!.push(t);
  }
  const strategies: WeightTable['strategies'] = {};
  const sectors: WeightTable['sectors'] = {};
  let selection: WeightTable['selection'];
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
    const selOk = rs.length >= c.strategy.minTrades; // no selection tilt before the strategy itself has a real sample
    const sel = c.selection;
    const selSector: Record<string, SelCell> = {};
    const effSec = new Map<string, number>();
    for (const [s, cr] of [...bySec.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const cm = cr.reduce((a, r) => a + r, 0) / cr.length;
      const cl = s === NO_SECTOR ? 0 : ramp(cr.length, c.sector);
      const tilt = clamp(1 + c.sector.slope * cl * (cm - mean), c.sector.min, c.sector.max);
      sectors[f][s] = { n: cr.length, meanR: round(cm), lambda: round(cl), tilt: round(tilt) };
      const sl = s === NO_SECTOR || !selOk ? 0 : sramp(cr.length, sel.sector);
      const eff = mean + sl * (cm - mean);
      effSec.set(s, eff);
      selSector[s] = { n: cr.length, meanR: round(cm), lambda: round(sl), shift: round(clamp(-sel.slope * (eff - mean), -sel.maxEasier, sel.maxStricter)) };
    }
    const byStock = new Map<string, { sector: string; rs: number[] }>();
    for (const t of xs) {
      const e = byStock.get(t.symbol) ?? { sector: t.sector || NO_SECTOR, rs: [] };
      e.rs.push(clamp(t.r, lo, hi));
      byStock.set(t.symbol, e);
    }
    const selStock: Record<string, SelCell & { sector: string }> = {};
    for (const [sym, e] of [...byStock.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (e.rs.length < 5) continue; // only cells worth auditing are stored
      const sm = e.rs.reduce((a, r) => a + r, 0) / e.rs.length;
      const sl = !selOk ? 0 : sramp(e.rs.length, sel.stock);
      const parent = effSec.get(e.sector) ?? mean;
      const eff = parent + sl * (sm - parent);
      selStock[sym] = { sector: e.sector, n: e.rs.length, meanR: round(sm), lambda: round(sl), shift: round(clamp(-sel.slope * (eff - mean), -sel.maxEasier, sel.maxStricter)) };
    }
    (selection ??= {})[f] = { n: rs.length, ok: selOk, sector: selSector, stock: selStock };
  }
  return { key: weightingKey(c), enabled: c.enabled, since: c.since, trades: ok.length, strategies, sectors, selection: selection ?? {} };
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

export interface Selection {
  family: string;
  sector: string;
  symbol: string;
  /** 'neutral' (no data or off), 'sector' or 'stock' cell supplied the shift */
  level: 'neutral' | 'sector' | 'stock';
  /** stricter (> 0) or easier (< 0), in span units, 0 = neutral */
  shift: number;
  score: number | null;
  /** the score the setup had to reach (lo + shift * span); null when this strategy is never gated */
  threshold: number | null;
  /** score minus shift * span: what the ranking uses when slots are limited (= score when neutral) */
  adjusted: number | null;
  gated: boolean;
  strict: boolean;
}

/**
 * The entry-selection decision for one candidate. Neutral (shift 0, never gated, adjusted = score) when the tilt is off,
 * there is no table, the strategy or cell has too few trades, or the strategy is unknown. A stock cell, when it has a
 * shift entry, replaces the sector cell (it already shrank toward the sector and the strategy).
 */
export function selectionFor(table: WeightTable | null | undefined, sleeveId: string, sector: string | null | undefined, symbol: string, score: number | null | undefined, on = true, c: WeightingConfig = WEIGHTING_V1): Selection {
  const family = strategyFamily(sleeveId);
  const sec = sector || NO_SECTOR;
  const ref = selectionRef(family);
  const sc = score != null && Number.isFinite(score) ? Number(score) : null;
  const neutral: Selection = { family, sector: sec, symbol, level: 'neutral', shift: 0, score: sc, threshold: null, adjusted: sc, gated: false, strict: !!ref?.strict };
  if (!on || !c.enabled || !c.selection.enabled || !table || table.enabled === false || !ref) return neutral;
  const fam = table.selection?.[family];
  if (!fam?.ok) return neutral;
  const st = fam.stock?.[symbol];
  const sc2 = fam.sector?.[sec];
  const cell = st && st.lambda > 0 ? { level: 'stock' as const, shift: st.shift } : sc2 && sc2.lambda > 0 ? { level: 'sector' as const, shift: sc2.shift } : null;
  if (!cell) return neutral;
  const shift = clamp(Number(cell.shift) || 0, -c.selection.maxEasier, c.selection.maxStricter);
  if (shift === 0) return neutral;
  // cipher stores a +1000 shelf bonus inside the score; the bar is read on the wave part only
  const base = sc != null && family.startsWith('cipher') && sc >= 500 ? sc - 1000 : sc;
  const threshold = ref.gate ? round(ref.lo + shift * ref.span, 6) : null;
  const gated = ref.gate && shift > 0 && base != null && threshold != null && base < threshold;
  const adjusted = ref.rank && sc != null ? round(sc - shift * ref.span, 6) : sc;
  return { family, sector: sec, symbol, level: cell.level, shift: round(shift), score: sc, threshold, adjusted, gated, strict: !!ref.strict };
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
  const sf = new Set([...Object.keys(prev?.selection ?? {}), ...Object.keys(next.selection ?? {})]);
  for (const f of [...sf].sort()) {
    for (const lvl of ['sector', 'stock'] as const) {
      const a = prev?.selection?.[f]?.[lvl] ?? {};
      const b = next.selection?.[f]?.[lvl] ?? {};
      for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
        const x = (a as any)[k]?.shift ?? 0;
        const y = (b as any)[k]?.shift ?? 0;
        if (Math.abs(x - y) >= 0.01) out.push(`${f} selection / ${k}: bar ${x > 0 ? '+' : ''}${x.toFixed(2)} -> ${y > 0 ? '+' : ''}${y.toFixed(2)} (${y > 0 ? 'stricter' : y < 0 ? 'easier' : 'neutral'}, ${(b as any)[k]?.n ?? 0} trades)`);
      }
    }
  }
  return out;
}
