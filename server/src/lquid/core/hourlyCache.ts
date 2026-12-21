/**
 * Dec 21, 2026 (performance only; no change to any result): the whole lq_intraday_bars table (about 250 stocks x a year
 * of 1h bars) was read in full many times a minute (the hourly pass reads it per rung and again for the marks, the
 * potential-buys watcher every minute), about 5 s a read, and everything else on the API queued behind it. This keeps
 * one copy in memory and re-reads only when a stock's stored bars changed: a cheap check of (symbol, lastT, updatedAt)
 * per stock, served from an index, decides. Callers get their own array per stock (a shallow copy), as before.
 */
import type { Model } from 'mongoose';
import type { IBar } from './intraday';

type Docs = Map<string, IBar[]>;
let cache: { tf: string; key: string; at: number; docs: Docs } | null = null;
let pending: Promise<Docs> | null = null;
const MAX_AGE_MS = 15 * 60e3; // a full re-read at least this often, whatever the check says

export async function hourlyBars(model: Model<any>, tf: string): Promise<Docs> {
  const marks = await model.find({ tf }, { _id: 0, tf: 1, symbol: 1, lastT: 1, updatedAt: 1 }).lean<any[]>();
  const key = marks.map((m) => `${m.symbol}:${m.lastT ?? ''}:${m.updatedAt ? new Date(m.updatedAt).getTime() : ''}`).sort().join('|');
  if (!cache || cache.tf !== tf || cache.key !== key || Date.now() - cache.at > MAX_AGE_MS) {
    // one read at a time: callers that arrive during a read share it
    pending ??= (async () => {
      try {
        const docs = await model.find({ tf }, { symbol: 1, bars: 1 }).lean<any[]>();
        cache = { tf, key, at: Date.now(), docs: new Map(docs.map((d) => [d.symbol as string, (d.bars ?? []) as IBar[]])) };
        return cache.docs;
      } finally { pending = null; }
    })();
    await pending;
  }
  return new Map([...cache!.docs].map(([s, b]) => [s, b.slice()]));
}
