/**
 * Display-only 23/5 quotes (pre-market, after-hours, overnight).
 * Never used for fills, marks, sizing or signals.
 */
import axios from 'axios';
import { CONTEXT_SYMBOLS, MARKET_SYMBOL } from './lquid.config';
import { SessionInfo, SessionName, sessionOf } from './market-time';
import { parseSpark, Quote } from './core/provisional';

/** Index chips on the Live header: SPY, QQQ, VIX, Dow. */
export const EXT_QUOTE_SYMBOLS = [MARKET_SYMBOL, ...CONTEXT_SYMBOLS];

export type DisplayQuote = {
  symbol: string;
  price: number;
  prevClose: number | null;
  change: number | null;
  time: number;
  kind: 'pre' | 'post' | 'regular';
};

/** Pick the extended print when we are in a 23/5 stretch; otherwise the regular quote. Info only. */
export function displayQuote(q: Quote, session: SessionName): DisplayQuote | null {
  const prev = q.prevClose != null && q.prevClose > 0 ? q.prevClose : null;
  let price = q.price, time = q.time, kind: DisplayQuote['kind'] = 'regular';
  if (session === 'pre' && q.prePrice != null && q.prePrice > 0) { price = q.prePrice; time = q.preTime ?? q.time; kind = 'pre'; }
  else if ((session === 'post' || session === 'night') && q.postPrice != null && q.postPrice > 0) { price = q.postPrice; time = q.postTime ?? q.time; kind = 'post'; }
  else if (session === 'night' && q.prePrice != null && q.prePrice > 0) { price = q.prePrice; time = q.preTime ?? q.time; kind = 'pre'; }
  if (!(price > 0) || !(time > 0)) return null;
  const change = prev != null ? price / prev - 1 : null;
  return { symbol: q.symbol, price, prevClose: prev, change, time, kind };
}

const TTL_MS = 60e3;
let cache: { at: number; session: SessionName; quotes: Record<string, DisplayQuote> } | null = null;

export async function fetchExtendedQuotes(now = new Date()): Promise<{ session: SessionInfo; quotes: Record<string, DisplayQuote> | null }> {
  const session = sessionOf(now);
  if (!session.isExtended) return { session, quotes: null };
  if (cache && cache.session === session.name && Date.now() - cache.at < TTL_MS) return { session, quotes: cache.quotes };
  try {
    const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${EXT_QUOTE_SYMBOLS.map(encodeURIComponent).join(',')}&range=1d&interval=1d`;
    const res = await axios.get(url, { timeout: 8000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
    const quotes: Record<string, DisplayQuote> = {};
    for (const q of parseSpark(res.data)) {
      const d = displayQuote(q, session.name);
      if (d) quotes[d.symbol] = d;
    }
    cache = { at: Date.now(), session: session.name, quotes };
    return { session, quotes };
  } catch {
    return { session, quotes: cache?.quotes ?? null };
  }
}
