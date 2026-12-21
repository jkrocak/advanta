/**
 * The Flow view's only outside contacts, both read-only:
 *  - FlowDb: reads lq_daily_bars (split-adjusted prior closes, 20-day dollar volume for the frozen list) and
 *    lq_companies (sector). Finds and aggregates with $match / $project only; nothing is ever written.
 *  - FlowFeed: Yahoo chart API, range=5d & interval=1m (Section 6 guard 1), regular-session bars.
 */
import axios from 'axios';
import type { Connection } from 'mongoose';
import { M1 } from './flow.core';

export const FLOW_DB = 'FLOW_DB';
export const FLOW_FEED = 'FLOW_FEED';

export interface DailyRow { symbol: string; bars: { d: string; c: number; v: number }[] }
export interface FlowDb {
  dailyWindow(symbols: string[], from: string, to: string): Promise<DailyRow[]>;
  sectors(symbols: string[]): Promise<{ symbol: string; sector: string | null }[]>;
}

export function mongoFlowDb(conn: Connection): FlowDb {
  const col = (name: string) => conn.db!.collection(name);
  return {
    dailyWindow: async (symbols, from, to) =>
      (await col('lq_daily_bars')
        .aggregate([
          { $match: { symbol: { $in: symbols } } },
          { $project: { _id: 0, symbol: 1, bars: { $filter: { input: '$bars', as: 'b', cond: { $and: [{ $gte: ['$$b.d', from] }, { $lte: ['$$b.d', to] }] } } } } },
        ])
        .toArray()) as any,
    sectors: async (symbols) => (await col('lq_companies').find({ symbol: { $in: symbols } }, { projection: { _id: 0, symbol: 1, sector: 1 } }).toArray()) as any,
  };
}

export class FlowRateLimited extends Error {
  constructor(public readonly symbol: string) { super(`Yahoo 429 on ${symbol}`); }
}
export interface FlowFeed { fetch1m(symbol: string): Promise<M1[]> }

export class YahooFlowFeed implements FlowFeed {
  async fetch1m(symbol: string): Promise<M1[]> {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1m&includePrePost=false`;
    let res: any;
    try {
      res = await axios.get(url, { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
    } catch (e: any) {
      if (e?.response?.status === 429) throw new FlowRateLimited(symbol);
      throw e;
    }
    return parseChart(res.data);
  }
}

/** Yahoo chart JSON -> 1m bars (bar start in ms); rows with a missing price are dropped, never filled. */
export function parseChart(data: any): M1[] {
  const r = data?.chart?.result?.[0];
  const ts: number[] = r?.timestamp ?? [];
  const q = r?.indicators?.quote?.[0] ?? {};
  const out: M1[] = [];
  ts.forEach((t, i) => {
    const b = { t: t * 1000, o: q.open?.[i], h: q.high?.[i], l: q.low?.[i], c: q.close?.[i], v: q.volume?.[i] ?? 0 };
    if ([b.o, b.h, b.l, b.c].every((x) => typeof x === 'number' && isFinite(x))) out.push({ ...b, v: typeof b.v === 'number' && isFinite(b.v) ? b.v : 0 });
  });
  return out;
}
