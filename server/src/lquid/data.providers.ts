import axios from 'axios';
import { Bar } from './core/types';
import { etDateOf, etParts } from './market-time';

export interface DailyBarProvider {
  readonly name: string;
  /** Split-adjusted daily bars, oldest first. `years` of history. */
  fetchDaily(symbol: string, years: number): Promise<Bar[]>;
}

/** Free, no-key source used until Alpaca paper keys are configured. */
export class YahooDailyProvider implements DailyBarProvider {
  readonly name = 'yahoo-chart';
  async fetchDaily(symbol: string, years: number): Promise<Bar[]> {
    const range = years >= 10 ? '10y' : years >= 5 ? '5y' : years >= 2 ? '2y' : '1y';
    // long ranges sometimes lag the latest session; merge a short range on top
    const long = await this.fetchRange(symbol, range);
    const short = await this.fetchRange(symbol, '1mo').catch(() => [] as Bar[]);
    return dedupe([...long, ...short]);
  }

  /** `utcDates`: date bars by their UTC day (crypto trades 24/7 and Yahoo stamps its daily bars at 00:00 UTC). */
  async fetchRange(symbol: string, range: string, opts: { utcDates?: boolean } = {}): Promise<Bar[]> {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d&events=div%2Csplit`;
    // polite: on HTTP 429 wait and retry (15 s, 45 s), then give up and let the caller report the failure
    let res: any;
    for (let attempt = 0; ; attempt++) {
      try {
        res = await axios.get(url, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
        break;
      } catch (e: any) {
        if (e?.response?.status !== 429 || attempt >= 2) throw e;
        await new Promise((r) => setTimeout(r, attempt === 0 ? 15000 : 45000));
      }
    }
    const r = res.data?.chart?.result?.[0];
    if (!r?.timestamp) throw new Error(`no data for ${symbol}`);
    const q = r.indicators.quote[0];
    const out: Bar[] = [];
    const m = r.meta || {};
    const n = r.timestamp.length;
    r.timestamp.forEach((t: number, i: number) => {
      let o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i], v = q.volume[i] || 0;
      const d = opts.utcDates ? new Date(t * 1000).toISOString().slice(0, 10) : etDateOf(new Date(t * 1000));
      // Yahoo sometimes leaves the latest daily bar's close null after the close.
      // Complete it from the quote meta only if that quote is from this date at/after 16:00 ET.
      if (!opts.utcDates && i === n - 1 && [h, l, c].some((x) => x == null) && m.regularMarketTime) {
        const qt = new Date(m.regularMarketTime * 1000);
        const p = etParts(qt);
        if (p.date === d && p.hour >= 16 && [m.regularMarketPrice, m.regularMarketDayHigh, m.regularMarketDayLow].every((x) => typeof x === 'number')) {
          c = m.regularMarketPrice;
          h = Math.max(m.regularMarketDayHigh, o ?? -Infinity, c);
          l = Math.min(m.regularMarketDayLow, o ?? Infinity, c);
          o = o ?? c;
          v = m.regularMarketVolume || v;
        }
      }
      if ([o, h, l, c].some((x) => x == null || !isFinite(x))) return;
      out.push({ d, o, h, l, c, v });
    });
    return dedupe(out);
  }
}

/** Alpaca market data (used automatically when ALPACA_PAPER_KEY/SECRET are set). */
export class AlpacaDailyProvider implements DailyBarProvider {
  readonly name: string;
  constructor(private key: string, private secret: string, private feed = 'iex') {
    this.name = `alpaca-${feed}`;
  }
  async fetchDaily(symbol: string, years: number): Promise<Bar[]> {
    const start = new Date(Date.now() - years * 365.25 * 864e5).toISOString().slice(0, 10);
    const out: Bar[] = [];
    let token: string | undefined;
    do {
      const res = await axios.get(`https://data.alpaca.markets/v2/stocks/${encodeURIComponent(symbol)}/bars`, {
        timeout: 20000,
        params: { timeframe: '1Day', start, adjustment: 'split', feed: this.feed, limit: 10000, page_token: token },
        headers: { 'APCA-API-KEY-ID': this.key, 'APCA-API-SECRET-KEY': this.secret },
      });
      for (const b of res.data?.bars || []) out.push({ d: etDateOf(new Date(b.t)), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
      token = res.data?.next_page_token || undefined;
    } while (token);
    return dedupe(out);
  }
}

function dedupe(bars: Bar[]): Bar[] {
  const m = new Map<string, Bar>();
  for (const b of bars) m.set(b.d, b);
  return [...m.values()].sort((a, b) => (a.d < b.d ? -1 : 1));
}

/** Data guard: a >3x or <1/3 close-to-close move in the last ~300 bars is treated as bad data. */
export function suspiciousJump(bars: Bar[]): string | null {
  for (let i = Math.max(1, bars.length - 300); i < bars.length; i++) {
    const r = bars[i].c / bars[i - 1].c;
    if (r > 3 || r < 1 / 3) return `close ${bars[i - 1].c.toFixed(2)} → ${bars[i].c.toFixed(2)} on ${bars[i].d}`;
  }
  return null;
}
