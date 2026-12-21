/**
 * The Flow view's tracked list: exactly 50 symbols, deterministic and frozen (spec v1, Section 6 guard 2).
 * 11 SPDR sector ETFs + SPY + QQQ (13), plus 37 universe_v1 leaders: the top 3 per sector by 20-day average dollar
 * volume (close x volume, from lq_daily_bars) over the 20 sessions ending FLOW_UNIVERSE_ASOF, then the 4 best 4th-placed
 * names. The anchor date never moves, so the list is the same on every run; a new list means a new anchor (and a note).
 */
import { UNIVERSE_ADDED, UNIVERSE_BASE } from '../universe';

export const FLOW_UNIVERSE_ASOF = '2026-12-18';
export const FLOW_UNIVERSE_SIZE = 50;
export const FLOW_ADV_DAYS = 20;
export const FLOW_ADV_MIN_DAYS = 15;

/** lq_companies.sector (Nasdaq names) -> SPDR sector ETF */
export const SECTOR_ETF: Record<string, string> = {
  Technology: 'XLK', Finance: 'XLF', 'Health Care': 'XLV', Energy: 'XLE', Industrials: 'XLI', 'Consumer Discretionary': 'XLY',
  'Consumer Staples': 'XLP', Utilities: 'XLU', 'Basic Materials': 'XLB', 'Real Estate': 'XLRE', Telecommunications: 'XLC',
};
export const SECTOR_LABEL: Record<string, string> = {
  XLK: 'Technology', XLF: 'Financials', XLV: 'Health care', XLE: 'Energy', XLI: 'Industrials', XLY: 'Discretionary',
  XLP: 'Staples', XLU: 'Utilities', XLB: 'Materials', XLRE: 'Real estate', XLC: 'Communication',
};
export const SECTOR_ETFS = ['XLK', 'XLF', 'XLV', 'XLE', 'XLI', 'XLY', 'XLP', 'XLU', 'XLB', 'XLRE', 'XLC'];
export const INDEX_ETFS = ['SPY', 'QQQ'];

export const universeV1 = (): string[] => [...new Set([...UNIVERSE_BASE, ...UNIVERSE_ADDED.map((r) => r[0])])];

export interface Candidate { symbol: string; sector: string | null; bars: { d: string; c: number; v: number }[] }
export interface Tracked { symbol: string; kind: 'sector' | 'index' | 'stock'; etf: string | null; adv: number | null; rank: number | null }
export interface FlowUniverse { asOf: string; size: number; symbols: Tracked[]; note: string | null }

/** 20-day average dollar volume over the sessions ending asOf; null under FLOW_ADV_MIN_DAYS bars. */
export function adv20(bars: Candidate['bars'], asOf: string): number | null {
  const w = bars.filter((b) => b.d <= asOf && Number.isFinite(b.c) && Number.isFinite(b.v)).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-FLOW_ADV_DAYS);
  if (w.length < FLOW_ADV_MIN_DAYS) return null;
  return w.reduce((a, b) => a + b.c * b.v, 0) / w.length;
}

export function buildUniverse(cands: Candidate[], asOf = FLOW_UNIVERSE_ASOF): FlowUniverse {
  const fixed: Tracked[] = [...SECTOR_ETFS.map((s) => ({ symbol: s, kind: 'sector' as const, etf: s, adv: null, rank: null })), ...INDEX_ETFS.map((s) => ({ symbol: s, kind: 'index' as const, etf: null, adv: null, rank: null }))];
  const need = FLOW_UNIVERSE_SIZE - fixed.length;
  const bySector = new Map<string, { symbol: string; adv: number }[]>();
  for (const c of cands) {
    const etf = c.sector ? SECTOR_ETF[c.sector] : undefined;
    const a = adv20(c.bars, asOf);
    if (!etf || a == null || fixed.some((f) => f.symbol === c.symbol)) continue;
    bySector.set(etf, [...(bySector.get(etf) ?? []), { symbol: c.symbol, adv: a }]);
  }
  for (const l of bySector.values()) l.sort((a, b) => b.adv - a.adv || (a.symbol < b.symbol ? -1 : 1));
  const picked: Tracked[] = [];
  const take = (etf: string, i: number) => { const x = bySector.get(etf)![i]; picked.push({ symbol: x.symbol, kind: 'stock', etf, adv: x.adv, rank: i + 1 }); };
  for (const etf of SECTOR_ETFS) for (let i = 0; i < 3 && i < (bySector.get(etf)?.length ?? 0); i++) take(etf, i);
  // fill to 37: the best 4th-placed names first, then anything left, by dollar volume
  for (const depth of [3, Infinity]) {
    const pool = SECTOR_ETFS.flatMap((etf) => (bySector.get(etf) ?? []).map((x, i) => ({ etf, i, ...x }))).filter((x) => (depth === 3 ? x.i === 3 : x.i > 3) && !picked.some((p) => p.symbol === x.symbol));
    pool.sort((a, b) => b.adv - a.adv || (a.symbol < b.symbol ? -1 : 1));
    for (const x of pool) { if (picked.length >= need) break; take(x.etf, x.i); }
  }
  const order = (t: Tracked) => SECTOR_ETFS.indexOf(t.etf!);
  picked.sort((a, b) => order(a) - order(b) || a.rank! - b.rank!);
  const symbols = [...fixed, ...picked];
  return { asOf, size: symbols.length, symbols, note: symbols.length < FLOW_UNIVERSE_SIZE ? `only ${symbols.length} symbols had a sector and ${FLOW_ADV_MIN_DAYS}+ daily bars by ${asOf}` : null };
}
