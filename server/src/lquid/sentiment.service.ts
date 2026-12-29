import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { createHash } from 'crypto';
import { relevant } from './core/news';
import { UNIVERSE } from './lquid.config';
import { SENTIMENT_METHOD, ROLLUP, rollupOf, scoreHeadline, utcDay } from './core/sentiment';

/** Capture start: headlines first seen at or after this are phase 'forward' (the only ones a later test may use). */
export const SENTIMENT_START = '2026-12-03T17:30:00.000Z';
export const MARKET = 'MARKET';
const UA = 'LQUID research (admin@lquid.ai)';
const MIN_GAP_MS = 3 * 3600e3; // market feeds: at most every 3 hours (each is one small cached-by-us request)
/** Market-wide public RSS feeds, one request each. */
export const MARKET_FEEDS: { id: string; url: string }[] = [
  { id: 'marketwatch-top', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
  { id: 'marketwatch-markets', url: 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain' },
  // tried and not used: CNBC (HTTP 403 from the server), Nasdaq "Markets" (timeouts from the server), MarketWatch MarketPulse and
  // realtime-headlines (stale: items dated 2025), Yahoo RSS (404). Nothing is retried past a refusal.
];
const MAX_AGE_MS = 3 * 864e5; // a feed whose items are older than this is stale, not news: such items are not stored
const unxml = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
const tag = (x: string, t: string) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? unxml(m[1]) : ''; };
const keyOf = (source: string, s: string) => createHash('sha1').update(source + '|' + s).digest('hex').slice(0, 20);

/**
 * RECORD-ONLY news direction capture. Reads the news cache the existing (polite) news job already fills
 * (lq_news: Nasdaq per-stock RSS daily; Google News history, throttled and backed off), adds three market-wide RSS
 * feeds, scores each headline with sentiment_dir@1.0.0 and appends it to lq_news_sentiment.
 * It injects no paper/strategy/portfolio model and nothing reads its output to trade.
 */
@Injectable()
export class SentimentService {
  private readonly log = new Logger('Sentiment');
  private running = false;
  private backoff = new Map<string, number>(); // feed → earliest next try (ms)
  constructor(
    @InjectModel('News') private readonly news: Model<any>,
    @InjectModel('Company') private readonly company: Model<any>,
    @InjectModel('NewsSentiment') private readonly sent: Model<any>,
    @InjectModel('NewsStatus') private readonly status: Model<any>,
    @InjectModel('DailyBars') private readonly daily: Model<any>,
    @InjectModel('IntradayBars') private readonly hourly: Model<any>,
  ) {}
  private secCache: { t: number; v: any } | null = null;

  /**
   * Live view sector strip (read only, display only; nothing trades on it). Sector per stock comes from lq_companies
   * (Nasdaq quote-summary sector, written by the nightly job); stocks without one are left out. Move per stock:
   * today = latest price (last 1h bar if it is from a newer session than the daily bars, else last daily close) vs the
   * previous session close; week = vs the close 5 sessions earlier. Per sector: plain average over our universe stocks.
   */
  async sectorsLive() {
    if (this.secCache && Date.now() - this.secCache.t < 5 * 60e3) return this.secCache.v;
    const [comps, days, hours] = await Promise.all([
      this.company.find({ symbol: { $in: UNIVERSE } }, { symbol: 1, sector: 1 }).lean<any[]>(),
      this.daily.find({ symbol: { $in: UNIVERSE } }, { symbol: 1, bars: { $slice: -7 } }).lean<any[]>(),
      this.hourly.find({ tf: '1h', symbol: { $in: UNIVERSE } }, { symbol: 1, bars: { $slice: -1 } }).lean<any[]>(),
    ]);
    const hr = new Map(hours.map((h) => [h.symbol, Array.isArray(h.bars) ? h.bars[h.bars.length - 1] : null]));
    const dy = new Map(days.map((d) => [d.symbol, (d.bars || []) as any[]]));
    const agg = new Map<string, { n: number; day: number; week: number; up: number }>();
    const bySymbol: Record<string, { sector: string; day: number | null; week: number | null }> = {};
    let asOf = '';
    for (const c of comps) {
      const sector = String(c.sector || '').trim();
      if (!sector) continue;
      const b = dy.get(c.symbol) || [];
      if (b.length < 7) { bySymbol[c.symbol] = { sector, day: null, week: null }; continue; }
      const h = hr.get(c.symbol);
      const last = b[b.length - 1];
      const fresh = h && h.d && h.c > 0 && String(h.d) > String(last.d);
      const px = fresh ? h.c : last.c;
      const prev = fresh ? last.c : b[b.length - 2].c;
      const base = fresh ? b[b.length - 5].c : b[b.length - 6].c;
      const d1 = prev > 0 ? px / prev - 1 : null, w1 = base > 0 ? px / base - 1 : null;
      const d = String(fresh ? h.d : last.d); if (d > asOf) asOf = d;
      bySymbol[c.symbol] = { sector, day: d1, week: w1 };
      if (d1 == null || w1 == null || !isFinite(d1) || !isFinite(w1)) continue;
      const a = agg.get(sector) ?? { n: 0, day: 0, week: 0, up: 0 };
      a.n++; a.day += d1; a.week += w1; if (d1 > 0) a.up++;
      agg.set(sector, a);
    }
    const sectors = [...agg].map(([sector, a]) => ({ sector, n: a.n, day: a.day / a.n, week: a.week / a.n, up: a.up })).sort((x, y) => y.n - x.n);
    const v = { at: new Date().toISOString(), asOf, source: 'lq_companies.sector (Nasdaq quote summary) + lq_daily_bars / lq_intraday_bars', sectors, bySymbol };
    this.secCache = { t: Date.now(), v };
    return v;
  }

  /** Scheduler hook: cheap, gated to once per 3 hours across restarts. */
  async tick(universe: string[]) {
    const last = await this.status.findOne({ _id: 'sentiment' }).lean<any>();
    if (last && Date.now() - +new Date(last.at) < MIN_GAP_MS) return null;
    return this.capture(universe);
  }

  async capture(universe: string[]) {
    if (this.running) return { busy: true };
    this.running = true;
    try {
      const feeds = await this.captureMarket();
      const scored = await this.scoreCache(universe);
      const out = { at: new Date().toISOString(), feeds, ...scored };
      await this.status.updateOne({ _id: 'sentiment' }, { $set: { status: 'ok', at: new Date(), ok: scored.stored + feeds.stored, failed: feeds.failed, lastError: feeds.errors.join('; ') || null } }, { upsert: true });
      this.log.log(`sentiment capture: ${scored.stored} stock headlines, ${feeds.stored} market headlines${feeds.errors.length ? `; feed errors: ${feeds.errors.join('; ')}` : ''}`);
      return out;
    } finally {
      this.running = false;
    }
  }

  private async put(rows: any[]) {
    if (!rows.length) return 0;
    let n = 0;
    for (let i = 0; i < rows.length; i += 1000) {
      const r = await this.sent.bulkWrite(rows.slice(i, i + 1000).map((d) => ({ updateOne: { filter: { symbol: d.symbol, key: d.key }, update: { $setOnInsert: d }, upsert: true } })) as any, { ordered: false });
      n += r.upsertedCount ?? 0;
    }
    return n;
  }

  private row(symbol: string, source: string, publisher: string, headline: string, url: string | undefined, publishedAt: Date, firstSeenAt: Date, broad: boolean) {
    const sc = scoreHeadline(headline, symbol === MARKET);
    return { symbol, key: keyOf(source, url || headline), headline, source, publisher, url, publishedAt, firstSeenAt, score: sc.score, label: sc.label, method: SENTIMENT_METHOD, hits: sc.hits, broad, phase: +firstSeenAt >= Date.parse(SENTIMENT_START) ? 'forward' : 'backfill' };
  }

  /** Market-wide feeds: one GET each, ≥3 h apart, a 429/403 backs the feed off for 12 h (doubling), nothing else is tried. */
  async captureMarket() {
    const out = { stored: 0, failed: 0, errors: [] as string[], perFeed: {} as Record<string, string> };
    for (const f of MARKET_FEEDS) {
      if ((this.backoff.get(f.id) ?? 0) > Date.now()) { out.perFeed[f.id] = 'backed off'; continue; }
      try {
        const r = await axios.get(f.url, { timeout: 20000, headers: { 'User-Agent': UA }, responseType: 'text' });
        const now = new Date();
        const rows = (String(r.data).match(/<item>[\s\S]*?<\/item>/g) || []).map((x) => {
          const t = tag(x, 'title'), at = new Date(tag(x, 'pubDate'));
          return t && isFinite(+at) && +now - +at < MAX_AGE_MS && +at <= +now + 36e5 ? this.row(MARKET, f.id, f.id, t, tag(x, 'link') || undefined, at, now, false) : null;
        }).filter(Boolean) as any[];
        const n = await this.put(rows);
        out.stored += n; out.perFeed[f.id] = `${rows.length} items, ${n} new`;
      } catch (e: any) {
        const code = e?.response?.status;
        out.failed++; out.errors.push(`${f.id}: ${code ? `HTTP ${code}` : e.message}`); out.perFeed[f.id] = code ? `HTTP ${code}` : e.message;
        if (code === 429 || code === 403 || code === 401) this.backoff.set(f.id, Date.now() + 12 * 3600e3);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return out;
  }

  /** Score headlines that the news job stored since the last pass (idempotent: unique per symbol+source+url). */
  async scoreCache(universe: string[]) {
    const wm = await this.sent.findOne({ symbol: { $ne: MARKET } }).sort({ firstSeenAt: -1 }).select('firstSeenAt').lean<any>();
    const since = wm ? new Date(+new Date(wm.firstSeenAt) - 60e3) : new Date(0);
    const names = new Map((await this.company.find({ symbol: { $in: universe } }).select('symbol name').lean<any[]>()).map((c) => [c.symbol, c.name ?? null]));
    const set = new Set(universe);
    let stored = 0, seen = 0, skipped = 0;
    const cur = this.news.find({ source: { $in: ['nasdaq', 'google'] }, fetchedAt: { $gte: since } }).select('symbol source publisher title url publishedAt fetchedAt broad').lean().cursor();
    let batch: any[] = [];
    for await (const x of cur as any) {
      seen++;
      if (!set.has(x.symbol) || !x.title) { skipped++; continue; }
      if (x.source === 'google' && !relevant(x.title, x.symbol, names.get(x.symbol) ?? null)) { skipped++; continue; }
      batch.push(this.row(x.symbol, x.source, x.publisher || x.source, x.title, x.url, new Date(x.publishedAt), new Date(x.fetchedAt), !!x.broad));
      if (batch.length >= 2000) { stored += await this.put(batch); batch = []; }
    }
    stored += await this.put(batch);
    return { seen, skipped, stored };
  }

  /** Coverage + roll-ups + streaks for the board / daily log. `asOf` also limits to headlines first seen by then. */
  /** Recent scored headlines for the Live view: stocks asked for (all labels) and the market feed (newest 20). */
  async recent(symbols: string[], hours: number) {
    const from = new Date(Date.now() - hours * 3600e3);
    const pick = 'symbol publishedAt score label broad headline source publisher';
    // newest 12 per stock (scored ones first so a busy neutral stream cannot hide them), plus the market feed
    const [groups, market, companies] = await Promise.all([
      symbols.length
        ? this.sent.aggregate([
            { $match: { symbol: { $in: symbols }, publishedAt: { $gte: from } } },
            { $addFields: { scored: { $cond: [{ $eq: ['$label', 'neutral'] }, 0, 1] } } },
            { $sort: { scored: -1, publishedAt: -1 } },
            { $group: { _id: '$symbol', rows: { $push: { symbol: '$symbol', headline: '$headline', source: '$source', publisher: '$publisher', publishedAt: '$publishedAt', score: '$score', label: '$label', broad: '$broad' } } } },
            { $project: { rows: { $slice: ['$rows', 12] } } },
          ])
        : Promise.resolve([]),
      this.sent.find({ symbol: MARKET, publishedAt: { $gte: from } }).select(pick).sort({ publishedAt: -1 }).limit(20).lean<any[]>(),
      symbols.length ? this.company.find({ symbol: { $in: symbols } }, { symbol: 1, name: 1, sector: 1 }).lean<any[]>() : Promise.resolve([]),
    ]);
    const row = (r: any) => ({ symbol: r.symbol, headline: r.headline, source: r.source, publisher: r.publisher || undefined, publishedAt: r.publishedAt, score: r.score, label: r.label, broad: !!r.broad });
    const stocks = (groups as any[]).flatMap((g) => g.rows).sort((x: any, y: any) => +new Date(y.publishedAt) - +new Date(x.publishedAt));
    const names: Record<string, string> = {};
    const sectors: Record<string, string> = {};
    for (const c of companies as any[]) { if (c?.symbol && c?.name) names[c.symbol] = c.name; if (c?.symbol && c?.sector) sectors[c.symbol] = c.sector; }
    return { at: new Date().toISOString(), hours, method: SENTIMENT_METHOD, recordOnly: true, stocks: stocks.map(row), market: market.map(row), names, sectors };
  }

  async board(universe: string[], asOf = utcDay(new Date())) {
    const endMs = Date.parse(asOf + 'T00:00:00Z') + 864e5;
    const from = new Date(endMs - 29 * 864e5);
    const q: any = { publishedAt: { $gte: from, $lt: new Date(endMs) }, firstSeenAt: { $lt: new Date(endMs) }, symbol: { $in: [MARKET, ...universe] } };
    const rows = await this.sent.find(q).select('symbol publishedAt score label broad headline source phase').lean<any[]>();
    const bySym = new Map<string, any[]>();
    for (const r of rows) (bySym.get(r.symbol) ?? bySym.set(r.symbol, []).get(r.symbol)!).push(r);
    const stocks = universe.map((s) => rollupOf(s, bySym.get(s) ?? [], asOf));
    const dayRows = rows.filter((r) => utcDay(r.publishedAt) === asOf && r.symbol !== MARKET);
    const withDay = new Set(dayRows.map((r) => r.symbol));
    const total = await this.sent.estimatedDocumentCount();
    const forward = await this.sent.countDocuments({ phase: 'forward' });
    const lab = (xs: any[]) => ({ bullish: xs.filter((x) => x.label === 'bullish').length, bearish: xs.filter((x) => x.label === 'bearish').length, neutral: xs.filter((x) => x.label === 'neutral').length });
    return {
      method: SENTIMENT_METHOD, rollup: `${ROLLUP.id}@${ROLLUP.version}`, start: SENTIMENT_START, asOf, recordOnly: true,
      rows: { total, forward },
      coverage: { universe: universe.length, withHeadlineOnDay: withDay.size, withHeadline28d: stocks.filter((x) => x.windows['28d'].headlines > 0).length, headlinesOnDay: dayRows.length, labelsOnDay: lab(dayRows), bySourceOnDay: dayRows.reduce((a: any, r) => ((a[r.source] = (a[r.source] ?? 0) + 1), a), {}) },
      market: { ...rollupOf(MARKET, bySym.get(MARKET) ?? [], asOf), headlines: (bySym.get(MARKET) ?? []).length },
      longestStreaks: stocks.filter((x) => x.windows['28d'].streak > 0).sort((a, b) => b.windows['28d'].streak - a.windows['28d'].streak || b.windows['28d'].headlines - a.windows['28d'].headlines || (a.symbol < b.symbol ? -1 : 1)).slice(0, 15).map((x) => ({ symbol: x.symbol, streak: x.windows['28d'].streak, bullishShare: x.windows['28d'].bullishShare, headlines: x.windows['28d'].headlines })),
      stocks: stocks.map((x) => ({ symbol: x.symbol, ...x.windows })),
    };
  }
}
