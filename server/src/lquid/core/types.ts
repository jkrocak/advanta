/** One daily bar. Dates are exchange-local trading days (YYYY-MM-DD). */
export interface Bar {
  d: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export type Phase = 'accumulation' | 'markup' | 'distribution' | 'markdown' | 'uncertain';

/** One earnings report as published by the data source (never inferred). */
export interface EarningsEvent {
  symbol: string;
  date: string; // announcement date (YYYY-MM-DD)
  time: string; // pre-market | after-hours | not-supplied
  epsActual: number | null;
  epsEstimate: number | null;
  surprisePct: number | null;
  source: string;
}

/** A signal decided after a close; filled (or skipped) at the next open. */
export interface Setup {
  symbol: string;
  strategy: string; // id@version
  signalDate: string;
  refPrice: number; // signal close
  pivot: number | null;
  maxEntry: number | null; // skip if next open is above this; null = no cap
  score: number; // ranks same-day signals (higher first)
  notes: string[];
  /** Per-trade plan for managed strategies (range_reversion): stop and target prices, ATR at the signal. */
  plan?: { stop: number; target: number; atr: number; rewardRisk: number; /** record only (value_return): value levels at the signal */ levels?: { poc: number; val: number; vah: number }; /** record only (two-shelf): the stacked pair at the signal */ shelves?: { lower: number; lowerLow: number; lowerHigh: number; upper: number; upperLow: number; upperHigh: number; gapRows: number } };
}
