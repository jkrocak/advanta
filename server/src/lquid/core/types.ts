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

/** A signal decided after a close; filled (or skipped) at the next open. */
export interface Setup {
  symbol: string;
  strategy: string; // id@version
  signalDate: string;
  refPrice: number; // signal close
  pivot: number;
  maxEntry: number; // skip if next open is above this (buy zone)
  score: number; // breakout volume multiple; ranks same-day signals
  notes: string[];
}
