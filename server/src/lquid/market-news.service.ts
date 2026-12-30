import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { createHash } from 'crypto';
import { relevant } from './core/news';
import {
  ALPACA_FEED, MARKET_NEWS_FEEDS, MARKET_NEWS_MAX_AGE_MS, MarketFeed, Story, cleanTitle, groupStories, isAdvice, isBroadMove, isPriceMove, parseRss, RawStory,
} from './core/market-news';

const UA = 'LQUID research (admin@lquid.ai)';
const TICK_MS = 10 * 60e3;
const keyOf = (feed: string, headline: string) => createHash('sha1').update(feed + '|' + headline.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()).digest('hex').slice(0, 24);

/**
 * LQ-15: market-wide news for the floor's news ribbon. DISPLAY ONLY: it has its own collection (lq_market_news), it
 * injects no paper / strategy / news-veto model, and nothing reads its output to trade. Polite: one feed at a time,
 * each on its own gap (30 to 60 minutes), a refusal (401 / 403 / 429) pauses that feed (Google 6 h, others 12 h).
 * Each feed's last answer is recorded (lq_market_news_feeds) so the ribbon can say which sources are down; a down feed
 * is reported, never filled in. Switch: LQUID_MARKET_NEWS=off stops the fetching (the stored stories still show).
 */
@Injectable()
export class MarketNewsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('MarketNews');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(
    @InjectModel('MarketNews') private readonly stories: Model<any>,
    @InjectModel('MarketNewsFeed') private readonly feeds: Model<any>,
    @InjectModel('Company') private readonly company: Model<any>,
  ) {}

  get enabled() {
    return String(process.env.LQUID_MARKET_NEWS ?? '').toLowerCase() !== 'off' && !process.env.VITEST;
  }
  get alpacaConfigured() {
    return !!(process.env.ALPACA_PAPER_KEY && process.env.ALPACA_PAPER_SECRET);
  }
  private get secUa() {
    return process.env.SEC_USER_AGENT || 'LQUID research admin@lquid.ai';
  }
  /** the feeds in use: the public ones, plus Alpaca's general news when its keys are set */
  list(): MarketFeed[] {
    return this.alpacaConfigured ? [...MARKET_NEWS_FEEDS, ALPACA_FEED] : MARKET_NEWS_FEEDS;
  }

  onModuleInit() {
    if (!this.enabled) return;
    setTimeout(() => this.tick().catch(() => null), 45e3); // after boot settles
    this.timer = setInterval(() => this.tick().catch(() => null), TICK_MS);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Every feed whose gap has passed (and is not paused) is read once, one at a time. */
  async tick(force = false) {
    if (this.running) return { busy: true };
    this.running = true;
    const out: Record<string, string> = {};
    try {
      const state = new Map((await this.feeds.find({}).lean<any[]>()).map((f) => [f._id, f]));
      for (const f of this.list()) {
        const s = state.get(f.id);
        const now = Date.now();
        if (!force && s?.pausedUntil && +new Date(s.pausedUntil) > now) { out[f.id] = 'paused'; continue; }
        if (!force && s?.lastTryAt && now - +new Date(s.lastTryAt) < f.gapMs) continue;
        out[f.id] = await this.read(f);
        await new Promise((r) => setTimeout(r, f.google ? 4000 : 1500));
      }
      return out;
    } finally {
      this.running = false;
    }
  }

  private async fetch(f: MarketFeed): Promise<RawStory[]> {
    if (f.id === 'alpaca') {
      const r = await axios.get(f.url, { timeout: 20000, headers: { 'APCA-API-KEY-ID': process.env.ALPACA_PAPER_KEY!, 'APCA-API-SECRET-KEY': process.env.ALPACA_PAPER_SECRET! } });
      return (r.data?.news || []).map((n: any) => ({ title: String(n.headline || ''), url: n.url, publisher: n.source ? String(n.source).replace(/^\w/, (c: string) => c.toUpperCase()) : 'Benzinga', publishedAt: new Date(n.created_at) }));
    }
    const r = await axios.get(f.url, { timeout: 20000, responseType: 'text', headers: { 'User-Agent': f.sec ? this.secUa : UA, 'Accept-Encoding': 'gzip, deflate' } });
    return parseRss(String(r.data));
  }

  private async read(f: MarketFeed): Promise<string> {
    const now = new Date();
    try {
      const raw = await this.fetch(f);
      const rows = raw
        .filter((x) => x.title && +now - +x.publishedAt < MARKET_NEWS_MAX_AGE_MS && +x.publishedAt <= +now + 36e5)
        .map((x) => {
          const headline = cleanTitle(x.title, x.publisher);
          return { key: keyOf(f.id, headline), feed: f.id, kind: f.kind, headline, publisher: f.google || f.id === 'alpaca' ? x.publisher || f.label : f.label, url: x.url, publishedAt: x.publishedAt, firstSeenAt: now };
        })
        .filter((x) => x.headline.length >= 12);
      let added = 0;
      if (rows.length) {
        const r = await this.stories.bulkWrite(rows.map((d) => ({ updateOne: { filter: { key: d.key }, update: { $setOnInsert: d }, upsert: true } })) as any, { ordered: false });
        added = r.upsertedCount ?? 0;
      }
      await this.feeds.updateOne({ _id: f.id }, { $set: { label: f.label, kind: f.kind, lastTryAt: now, lastOkAt: now, lastError: null, items: rows.length, pausedUntil: null } }, { upsert: true });
      return `${rows.length} recent, ${added} new`;
    } catch (e: any) {
      const code = e?.response?.status;
      const msg = code ? `HTTP ${code}` : String(e?.code || e?.message || 'failed').slice(0, 80);
      const pause = code === 429 || code === 403 || code === 401 ? new Date(+now + (f.google ? 6 : 12) * 3600e3) : null;
      await this.feeds.updateOne({ _id: f.id }, { $set: { label: f.label, kind: f.kind, lastTryAt: now, lastError: msg, pausedUntil: pause } }, { upsert: true });
      this.log.warn(`${f.id}: ${msg}`);
      return msg;
    }
  }

  /**
   * The ribbon's market news: stories from the last `hours`, price-move stories left out, the same story from several
   * outlets once (newest telling first, the others in `also`), each tagged with the asked-for symbols it names
   * (stocks we are in or about to buy). Plus every feed's state, so a down source is reported.
   */
  async recent(symbols: string[], hours = 36, opts: { broadMoves?: boolean } = {}) {
    const from = new Date(Date.now() - hours * 3600e3);
    const [rows, state, companies] = await Promise.all([
      this.stories.find({ publishedAt: { $gte: from } }).sort({ publishedAt: -1 }).limit(600).lean<any[]>(),
      this.feeds.find({}).lean<any[]>(),
      symbols.length ? this.company.find({ symbol: { $in: symbols } }, { symbol: 1, name: 1 }).lean<any[]>() : Promise.resolve([]),
    ]);
    const kept: Story[] = rows
      // LQ-16: the AI read also gets the big crypto, commodity, currency and rate moves (opts.broadMoves); the ribbon does not
      .filter((r) => r.headline && (!isPriceMove(r.headline) || (opts.broadMoves && isBroadMove(r.headline))) && !isAdvice(r.headline))
      .map((r) => ({ id: r.key, headline: r.headline, url: r.url, source: r.publisher || r.feed, publishedAt: new Date(r.publishedAt).toISOString(), kind: r.kind, feed: r.feed, also: [] }));
    const names = new Map((companies as any[]).map((c) => [c.symbol, c.name ?? null]));
    const items = groupStories(kept).slice(0, 120).map((s) => ({ ...s, symbols: symbols.filter((sym) => relevant(s.headline, sym, names.get(sym) ?? null)) }));
    const byId = new Map(state.map((s) => [s._id, s]));
    const now = Date.now();
    const sources = this.list().map((f) => {
      const s = byId.get(f.id);
      // down: its last try failed, or it has not answered for 3 of its gaps (a stuck feed is a gap too)
      const ok = !!s && !s.lastError && !!s.lastOkAt && now - +new Date(s.lastOkAt) < Math.max(3 * f.gapMs, 3 * 3600e3);
      return { id: f.id, label: f.label, kind: f.kind, ok: s ? ok : null, lastOkAt: s?.lastOkAt ?? null, error: s?.lastError ?? null };
    });
    return { at: new Date().toISOString(), hours, displayOnly: true, fetching: this.enabled, items, sources };
  }
}
