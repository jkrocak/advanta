import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { createHash } from 'crypto';
import { Bar } from './core/types';
import { categorize, classify, relevant, otherCompany, closeUtc, NewsItem, newsRead, NewsRead, sentiment, googleName } from './core/news';
import {
  withBackoff,
  formatSourceStatus,
  isRateLimited,
  httpStatusOf,
  GOOGLE_GAP_MS,
  GOOGLE_BATCH_SIZE,
  GOOGLE_BATCH_PAUSE_MS,
  GOOGLE_BUDGET_MS,
  CONSECUTIVE_EXHAUST_COOLDOWN_AFTER,
  CONSECUTIVE_EXHAUST_COOLDOWN_MS,
  GOOGLE_NIGHTLY_FRESH_MS,
  pickStaleForTopup,
  SourcePause,
  OTHER_MAX_RETRIES,
  YAHOO_TOPUP_MIN_AGE_MS,
  YAHOO_NIGHTLY_FRESH_MS,
  YAHOO_TOPUP_COOLDOWN_MS,
} from './news-backoff';

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
/**
 * Yahoo's search endpoint answers HTTP 429 to a Chrome-style User-Agent without browser cookies (every call, any rate;
 * tested Dec 8, 2026: 12/12 429 vs 12/12 200), which is why Yahoo news had stored 0 headlines ever. Use the same plain
 * UA as the Yahoo chart provider (data.providers.ts).
 */
export const YAHOO_UA = 'Mozilla/5.0 (lquid research)';
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const unxml = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();
const tag = (x: string, t: string) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? unxml(m[1]) : ''; };

/** SEC 8-K item codes → category + label. */
const SEC_ITEMS: Record<string, [string, string]> = {
  '1.01': ['other', 'material agreement'], '1.02': ['other', 'agreement terminated'], '1.03': ['legal', 'bankruptcy / receivership'], '1.05': ['legal', 'cybersecurity incident'],
  '2.01': ['mna', 'acquisition / disposition completed'], '2.02': ['earnings', 'results of operations'], '2.03': ['other', 'new debt obligation'], '2.05': ['other', 'exit / restructuring costs'], '2.06': ['other', 'impairment'],
  '3.01': ['legal', 'delisting / listing-rule notice'], '3.02': ['offering', 'unregistered sale of equity'], '3.03': ['other', 'change to holders\' rights'],
  '4.01': ['other', 'auditor change'], '4.02': ['legal', 'prior financials no longer reliable'], '5.01': ['mna', 'change in control'], '5.02': ['other', 'officer / director change'],
  '5.03': ['other', 'bylaws amended'], '5.07': ['other', 'shareholder vote'], '7.01': ['other', 'Reg FD disclosure'], '8.01': ['other', 'other events'], '9.01': ['other', 'exhibits'],
};

type SrcStat = { ok: number; failed: number; retried429: number; fallbackUsed: number; lastError?: string; skipped?: boolean; notAttempted?: number };

/**
 * News from free, real sources. Every fetch is cached in Mongo; per-source status is recorded and
 * shown (a failing source is reported, never filled in). Polite: sequential (concurrency 1),
 * ≥350 ms between non-Google calls. Google News: 4 s gap, pause every 10 symbols, retry 429 with
 * exponential backoff + jitter (honors Retry-After). Other sources retry a 429 twice, then pause for
 * 25 stocks and probe again (stop after 3 pauses); 403/401 stops them for the run. Vetoes and scoring are unchanged.
 */
@Injectable()
export class NewsService {
  private readonly log = new Logger('News');
  private status: Record<string, string> = {};
  constructor(
    @InjectModel('News') private readonly news: Model<any>,
    @InjectModel('Company') private readonly company: Model<any>,
    @InjectModel('NewsStatus') private readonly statusModel: Model<any>,
  ) {}

  get alpacaConfigured() {
    return !!(process.env.ALPACA_PAPER_KEY && process.env.ALPACA_PAPER_SECRET);
  }
  private get secUa() {
    return process.env.SEC_USER_AGENT || 'LQUID research admin@lquid.ai';
  }

  /** name / sector / industry / market cap per symbol, for the screener. */
  async companies(): Promise<Map<string, any>> {
    const rows = await this.company.find({}).lean<any[]>();
    return new Map(rows.map((c) => [c.symbol, c]));
  }

  async sourceStatus(): Promise<Record<string, string>> {
    const rows = await this.statusModel.find().lean<any[]>();
    const out: Record<string, string> = {};
    for (const r of rows) out[r._id] = formatSourceStatus(r);
    if (!this.alpacaConfigured) out.alpaca = 'not configured (add ALPACA_PAPER_KEY/SECRET to use)';
    return out;
  }

  private key(source: string, s: string) {
    return createHash('sha1').update(source + '|' + s).digest('hex').slice(0, 20);
  }

  private async store(symbol: string, items: NewsItem[]) {
    const ops = items
      .filter((it) => it.title && isFinite(Date.parse(it.publishedAt)))
      .map((it) => {
        const doc = { symbol, ...it, publishedAt: new Date(it.publishedAt), category: it.category ?? categorize(it.title), sentiment: it.sentiment ?? sentiment(it.title), fetchedAt: new Date() };
        return { updateOne: { filter: { symbol, key: this.key(it.source, it.url || it.title) }, update: { $setOnInsert: doc }, upsert: true } };
      });
    if (!ops.length) return 0;
    const r = await this.news.bulkWrite(ops as any, { ordered: false }); // one round trip per source instead of one per headline
    return r.upsertedCount ?? 0;
  }

  // ---------------- sources ----------------
  private async nasdaq(symbol: string): Promise<NewsItem[]> {
    const r = await axios.get(`https://www.nasdaq.com/feed/rssoutbound`, { params: { symbol }, timeout: 20000, headers: { 'User-Agent': BROWSER_UA }, responseType: 'text' });
    const items = String(r.data).match(/<item>[\s\S]*?<\/item>/g) || [];
    return items.map((x) => {
      const tickers = tag(x, 'nasdaq:tickers').split(',').map((t) => t.trim()).filter(Boolean);
      return { source: 'nasdaq', publisher: tag(x, 'dc:creator') || 'Nasdaq', title: tag(x, 'title'), url: tag(x, 'link'), publishedAt: new Date(tag(x, 'pubDate')).toISOString(), broad: tickers.length > 5 };
    });
  }

  private cleanName(name: string) {
    return googleName(name);
  }

  private backfilling = false;
  private tried = new Map<string, number>();
  /**
   * Google News history for stocks that have none yet, a few per call (scheduler: 3 per 10 minutes).
   * One 45-day query; only if it hits Google's 100-item cap, six 7-day windows. Retries 429 with backoff;
   * if retries are exhausted, this tick stops (the next 10-minute tick continues).
   */
  async backfillSome(universe: string[], n: number) {
    if (this.backfilling) return { done: 0 };
    this.backfilling = true;
    let done = 0;
    // a stock with no results is retried at most every 6 hours
    const tried = { has: (s: string) => Date.now() - (this.tried.get(s) ?? 0) < 6 * 3600e3, add: (s: string) => this.tried.set(s, Date.now()) };
    try {
      for (const s of universe) {
        if (done >= n) break;
        if (await this.news.exists({ symbol: s, source: 'google' })) continue;
        if (tried.has(s)) continue;
        tried.add(s);
        const c = await this.company.findOne({ symbol: s }).lean<any>();
        if (!c) continue;
        let items = await this.googlePolite(s, c.name ?? null, 50);
        await sleep(GOOGLE_GAP_MS);
        if (items.length >= 95) items = items.concat(await this.googleBackfill(s, c.name ?? null));
        if (!items.length) this.log.warn(`google backfill ${s}: no results (will retry on a later tick)`);
        await this.store(s, items);
        done++;
      }
    } catch (e: any) {
      this.log.warn(`google backfill stopped: ${e?.response?.status ? `HTTP ${e.response.status}` : e.message}`);
    } finally {
      this.backfilling = false;
    }
    return { done };
  }

  /** Last Google fetch per stock (ms). Seeded once from stored news, then kept in memory. */
  private googleAt: Map<string, number> | null = null;
  private toppingUp = false;
  private async googleLastAt(): Promise<Map<string, number>> {
    if (this.googleAt) return this.googleAt;
    const rows = await this.news.aggregate([{ $match: { source: 'google' } }, { $group: { _id: '$symbol', at: { $max: '$fetchedAt' } } }]);
    this.googleAt = new Map(rows.map((r: any) => [String(r._id), r.at ? +new Date(r.at) : 0] as [string, number]));
    return this.googleAt;
  }

  /**
   * Rolling Google News top-up (scheduler: GOOGLE_TOPUP_PER_TICK per 10-minute tick): the 3-day query for the
   * stalest stocks that already have Google history. Spreads the nightly 250-call burst (which mostly hits
   * HTTP 429) across the day. Fetching only: same query and store as the nightly pass; vetoes and scoring unchanged.
   */
  async topUpGoogle(universe: string[], n: number) {
    if (this.toppingUp || this.backfilling) return { done: 0 };
    this.toppingUp = true;
    let done = 0;
    try {
      const lastAt = await this.googleLastAt();
      const has = new Set<string>((await this.news.distinct('symbol', { source: 'google', symbol: { $in: universe } })).map(String));
      for (const s of pickStaleForTopup(universe, lastAt, has, Date.now(), n)) {
        const c = await this.company.findOne({ symbol: s }).lean<any>();
        const items = await this.googlePolite(s, c?.name ?? null, 3);
        await this.store(s, items);
        lastAt.set(s, Date.now());
        done++;
        await sleep(GOOGLE_GAP_MS);
      }
    } catch (e: any) {
      this.log.warn(`google top-up stopped after ${done}: ${e?.response?.status ? `HTTP ${e.response.status}` : e.message}`);
    } finally {
      this.toppingUp = false;
    }
    return { done };
  }

  /** Last Yahoo news fetch per stock (ms). Seeded once from stored Yahoo headlines, then kept in memory. */
  private yahooAt: Map<string, number> | null = null;
  private yahooToppingUp = false;
  private yahooCooldownUntil = 0;
  private async yahooLastAt(): Promise<Map<string, number>> {
    if (this.yahooAt) return this.yahooAt;
    const rows = await this.news.aggregate([{ $match: { source: 'yahoo' } }, { $group: { _id: '$symbol', at: { $max: '$fetchedAt' } } }]);
    this.yahooAt = new Map(rows.map((r: any) => [String(r._id), r.at ? +new Date(r.at) : 0] as [string, number]));
    return this.yahooAt;
  }

  /**
   * Rolling Yahoo news top-up (scheduler: YAHOO_TOPUP_PER_TICK per 10-minute tick), stalest stocks first.
   * The nightly Yahoo burst has hit HTTP 429 from the first stock (Dec 7 and Dec 8), so this spreads it
   * across the day. On a 429 the tick stops and top-ups wait YAHOO_TOPUP_COOLDOWN_MS. Fetching only.
   */
  async topUpYahoo(universe: string[], n: number) {
    if (this.yahooToppingUp || Date.now() < this.yahooCooldownUntil) return { done: 0 };
    this.yahooToppingUp = true;
    let done = 0;
    try {
      const lastAt = await this.yahooLastAt();
      for (const s of pickStaleForTopup(universe, lastAt, new Set(universe), Date.now(), n, YAHOO_TOPUP_MIN_AGE_MS)) {
        const items = await this.yahoo(s);
        await this.store(s, items);
        lastAt.set(s, Date.now());
        done++;
        await sleep(1500);
      }
    } catch (e: any) {
      const code = httpStatusOf(e);
      if (isRateLimited(code)) this.yahooCooldownUntil = Date.now() + YAHOO_TOPUP_COOLDOWN_MS;
      this.log.warn(`yahoo top-up stopped after ${done}: ${code ? `HTTP ${code}` : e.message}${isRateLimited(code) ? `; next try in ${YAHOO_TOPUP_COOLDOWN_MS / 60000} min` : ''}`);
    } finally {
      this.yahooToppingUp = false;
    }
    return { done };
  }

  private async googleBackfill(symbol: string, name: string | null): Promise<NewsItem[]> {
    const out: NewsItem[] = [];
    for (let k = 0; k < 7; k++) {
      const before = new Date(Date.now() - k * 7 * 864e5 + 864e5).toISOString().slice(0, 10);
      const after = new Date(Date.now() - (k + 1) * 7 * 864e5).toISOString().slice(0, 10);
      out.push(...(await this.googlePolite(symbol, name, 0, `after:${after} before:${before}`)));
      await sleep(GOOGLE_GAP_MS);
    }
    return out;
  }

  private async googlePolite(symbol: string, name: string | null, days: number, range?: string, counters?: { retried429: number }): Promise<NewsItem[]> {
    const r = await withBackoff(() => this.google(symbol, name, days, range), {
      sleep,
      onRetry: ({ attempt, waitMs }) => this.log.warn(`google ${symbol}: HTTP 429, retry ${attempt + 1} in ${Math.round(waitMs)}ms`),
    });
    if (r.retries > 0 && counters) counters.retried429++;
    return r.value;
  }

  private async google(symbol: string, name: string | null, days: number, range?: string): Promise<NewsItem[]> {
    const who = name ? `"${this.cleanName(name)}"` : `"${symbol}"`;
    const q = `${who} (${symbol} OR stock OR shares) ${range ?? `when:${days}d`}`;
    const r = await axios.get('https://news.google.com/rss/search', { params: { q, hl: 'en-US', gl: 'US', ceid: 'US:en' }, timeout: 20000, headers: { 'User-Agent': BROWSER_UA }, responseType: 'text' });
    const items = String(r.data).match(/<item>[\s\S]*?<\/item>/g) || [];
    return items.map((x) => {
      const publisher = tag(x, 'source') || 'Google News';
      const title = tag(x, 'title').replace(new RegExp(` - ${publisher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '');
      return { source: 'google', publisher, title, url: tag(x, 'link'), publishedAt: new Date(tag(x, 'pubDate')).toISOString() };
    });
  }

  private async sec(cik: string, sinceMs: number): Promise<NewsItem[]> {
    const r = await axios.get(`https://data.sec.gov/submissions/CIK${cik.padStart(10, '0')}.json`, { timeout: 20000, headers: { 'User-Agent': this.secUa, 'Accept-Encoding': 'gzip, deflate' } });
    const f = r.data?.filings?.recent;
    if (!f) return [];
    const out: NewsItem[] = [];
    for (let k = 0; k < f.form.length; k++) {
      const at = Date.parse(f.acceptanceDateTime[k]);
      if (!(at >= sinceMs)) break; // newest first
      const form: string = f.form[k];
      const url = `https://www.sec.gov/Archives/edgar/data/${parseInt(cik, 10)}/${f.accessionNumber[k].replace(/-/g, '')}/${f.primaryDocument[k]}`;
      if (form === '8-K' || form === '8-K/A') {
        const items = String(f.items[k] || '').split(',').map((x) => x.trim()).filter(Boolean);
        const labels = items.filter((x) => x !== '9.01').map((x) => SEC_ITEMS[x]?.[1] || `item ${x}`);
        const cats = items.map((x) => SEC_ITEMS[x]?.[0]).filter((x) => x && x !== 'other');
        const bad = cats.find((x) => ['offering', 'legal'].includes(x!));
        out.push({ source: 'sec', publisher: 'SEC EDGAR', title: `${form} filed: ${labels.join('; ') || 'exhibits'}`, url, publishedAt: new Date(at).toISOString(), category: (bad ?? cats[0] ?? 'other') as any, sentiment: 0 });
      } else if (form === '144') {
        out.push({ source: 'sec', publisher: 'SEC EDGAR', title: 'Form 144 filed: insider notice of proposed sale', url, publishedAt: new Date(at).toISOString(), category: 'insider', sentiment: 0 });
      } else if (/^(S-1|S-3|424B[1-5])/.test(form)) {
        out.push({ source: 'sec', publisher: 'SEC EDGAR', title: `${form} filed: registration / prospectus (debt or equity — not classified)`, url, publishedAt: new Date(at).toISOString(), category: 'other', sentiment: 0 });
      }
    }
    return out;
  }

  private async yahoo(symbol: string): Promise<NewsItem[]> {
    const r = await axios.get('https://query2.finance.yahoo.com/v1/finance/search', { params: { q: symbol, newsCount: 20, quotesCount: 0 }, timeout: 20000, headers: { 'User-Agent': YAHOO_UA } });
    return (r.data?.news || []).filter((n: any) => !n.relatedTickers || n.relatedTickers.includes(symbol)).map((n: any) => ({ source: 'yahoo', publisher: n.publisher || 'Yahoo Finance', title: n.title, url: n.link, publishedAt: new Date(n.providerPublishTime * 1000).toISOString() }));
  }

  private async alpaca(symbol: string, sinceMs: number): Promise<NewsItem[]> {
    const r = await axios.get('https://data.alpaca.markets/v1beta1/news', {
      params: { symbols: symbol, limit: 50, start: new Date(sinceMs).toISOString() },
      timeout: 20000,
      headers: { 'APCA-API-KEY-ID': process.env.ALPACA_PAPER_KEY!, 'APCA-API-SECRET-KEY': process.env.ALPACA_PAPER_SECRET! },
    });
    return (r.data?.news || []).map((n: any) => ({ source: 'alpaca', publisher: n.source || n.author || 'Alpaca/Benzinga', title: n.headline, url: n.url, publishedAt: n.created_at, broad: (n.symbols || []).length > 5 }));
  }

  // ---------------- company meta (CIK, name, market cap) ----------------
  async ensureCompanies(universe: string[]) {
    const have = await this.company.find({ symbol: { $in: universe } }).lean<any[]>();
    const by = new Map(have.map((c) => [c.symbol, c]));
    const week = 7 * 864e5;
    if (universe.some((s) => !by.get(s)?.cikAt || Date.now() - +new Date(by.get(s).cikAt) > week)) {
      try {
        const r = await axios.get('https://www.sec.gov/files/company_tickers.json', { timeout: 30000, headers: { 'User-Agent': this.secUa, 'Accept-Encoding': 'gzip, deflate' } });
        const map = new Map<string, any>(Object.values(r.data).map((x: any) => [String(x.ticker).toUpperCase(), x]));
        for (const s of universe) {
          const x = map.get(s);
          await this.company.updateOne({ symbol: s }, { $set: { symbol: s, cik: x ? String(x.cik_str) : null, name: x?.title ?? null, cikAt: new Date() } }, { upsert: true });
        }
      } catch (e) {
        this.log.warn(`SEC ticker map failed: ${(e as Error).message}`);
      }
    }
    for (const s of universe) {
      const c = await this.company.findOne({ symbol: s }).lean<any>();
      if (c?.marketCapAt && c.metaV === 2 && Date.now() - +new Date(c.marketCapAt) < week) continue;
      try {
        const r = await axios.get(`https://api.nasdaq.com/api/quote/${s}/summary`, { params: { assetclass: 'stocks' }, timeout: 20000, headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' } });
        const v = r.data?.data?.summaryData?.MarketCap?.value;
        const mc = v ? parseFloat(String(v).replace(/[^0-9.]/g, '')) : NaN;
        const sd = r.data?.data?.summaryData || {};
        const sector = String(sd.Sector?.value || '').trim() || null;
        const industry = String(sd.Industry?.value || '').trim() || null;
        await this.company.updateOne({ symbol: s }, { $set: { marketCap: isFinite(mc) && mc > 0 ? mc : null, sector, industry, metaV: 2, marketCapSource: 'nasdaq-quote-summary', marketCapAt: new Date() } }, { upsert: true });
      } catch (e) {
        this.log.warn(`market cap ${s}: ${(e as Error).message}`);
      }
      await sleep(300);
    }
  }

  /** Daily refresh for the universe. Fetching / rate handling / status only; vetoes and scoring unchanged. */
  async refresh(universe: string[]) {
    await this.ensureCompanies(universe);
    const sources = ['nasdaq', 'google', 'sec', 'yahoo', ...(this.alpacaConfigured ? ['alpaca'] : [])];
    const stat: Record<string, SrcStat> = Object.fromEntries(sources.map((s) => [s, { ok: 0, failed: 0, retried429: 0, fallbackUsed: 0 }]));
    let stored = 0;
    const googleStarted = Date.now();
    let googleAttempts = 0;
    let consecutiveExhausted = 0;
    let freshFromTopup = 0;
    let yahooFromTopup = 0;
    const pause: Record<string, SourcePause> = Object.fromEntries(sources.filter((x) => x !== 'google').map((x) => [x, new SourcePause()]));
    const other = <T>(src: string, fn: () => Promise<T>) =>
      withBackoff(fn, { maxRetries: OTHER_MAX_RETRIES, onRetry: () => { stat[src].retried429++; } }).then((r) => r.value);
    for (const [i, s] of universe.entries()) {
      const c = await this.company.findOne({ symbol: s }).lean<any>();
      const hasGoogle = await this.news.exists({ symbol: s, source: 'google' });
      const googleFresh = Date.now() - ((await this.googleLastAt()).get(s) ?? 0) < GOOGLE_NIGHTLY_FRESH_MS;
      if (hasGoogle && googleFresh) freshFromTopup++;
      const yahooFresh = Date.now() - ((await this.yahooLastAt()).get(s) ?? 0) < YAHOO_NIGHTLY_FRESH_MS;
      if (yahooFresh) yahooFromTopup++;
      const since = Date.now() - 45 * 864e5;
      const jobs: [string, () => Promise<NewsItem[] | null>][] = [
        ['nasdaq', () => other('nasdaq', () => this.nasdaq(s))],
        ['google', () => (hasGoogle && !googleFresh ? this.googlePolite(s, c?.name ?? null, 3, undefined, stat.google) : Promise.resolve(null))],
        ['sec', () => (c?.cik ? other('sec', () => this.sec(c.cik, since)) : Promise.resolve(null))],
        ['yahoo', () => (yahooFresh ? Promise.resolve(null) : other('yahoo', () => this.yahoo(s)))],
        ...(this.alpacaConfigured ? ([['alpaca', () => other('alpaca', () => this.alpaca(s, since))]] as [string, () => Promise<NewsItem[] | null>][]) : []),
      ];
      const succeeded = new Set<string>();
      let googleAttempted = false;
      let googleFailed = false;
      for (const [src, fn] of jobs) {
        const st = stat[src];
        if (st.skipped) continue;
        if (src !== 'google' && pause[src].skip(i)) { st.notAttempted = (st.notAttempted ?? 0) + 1; continue; }
        if (src === 'google' && hasGoogle && Date.now() - googleStarted >= GOOGLE_BUDGET_MS) {
          st.skipped = true;
          st.lastError = st.lastError ? `${st.lastError}; time budget reached` : 'time budget reached';
          this.log.warn(`google: ${GOOGLE_BUDGET_MS / 60000} min budget reached after ${st.ok} ok / ${st.failed} failed; skipping remaining Google calls`);
          continue;
        }
        let attempted = false;
        try {
          const got = await fn();
          if (got == null) continue; // not applicable for this stock (not counted, no wait)
          attempted = true;
          if (src === 'google') googleAttempted = true;
          stored += await this.store(s, got);
          if (src === 'google') (await this.googleLastAt()).set(s, Date.now());
          if (src === 'yahoo') (await this.yahooLastAt()).set(s, Date.now());
          st.ok++;
          succeeded.add(src);
          if (src === 'google') consecutiveExhausted = 0;
        } catch (e: any) {
          attempted = true;
          st.failed++;
          const code = httpStatusOf(e);
          st.lastError = code ? `HTTP ${code}` : e.message;
          if (src === 'google') {
            googleAttempted = true;
            googleFailed = true;
            if (isRateLimited(code)) {
              consecutiveExhausted++;
              if (consecutiveExhausted >= CONSECUTIVE_EXHAUST_COOLDOWN_AFTER) {
                this.log.warn(`google: ${consecutiveExhausted} consecutive exhausted 429s, cooling down ${CONSECUTIVE_EXHAUST_COOLDOWN_MS}ms`);
                await sleep(CONSECUTIVE_EXHAUST_COOLDOWN_MS);
                consecutiveExhausted = 0;
              }
            } else if (code === 403 || code === 401) {
              st.skipped = true;
            }
          } else if (code === 429) {
            if (pause[src].exhausted(i)) st.skipped = true; // be polite: pause it, stop after repeated pauses
            this.log.warn(`${src}: HTTP 429 after ${OTHER_MAX_RETRIES} retries at ${s}; ${st.skipped ? 'stopping for this run' : 'pausing for the next 25 stocks'}`);
          } else if (code === 403 || code === 401) {
            st.skipped = true; // stop calling it this run
          }
        }
        if (!attempted) continue;
        if (src === 'google') {
          googleAttempts++;
          await sleep(GOOGLE_GAP_MS);
          if (googleAttempts % GOOGLE_BATCH_SIZE === 0) await sleep(GOOGLE_BATCH_PAUSE_MS);
        } else {
          await sleep(350);
        }
      }
      if (googleAttempted && googleFailed && [...succeeded].some((x) => x !== 'google')) stat.google.fallbackUsed++;
    }
    for (const [src, st] of Object.entries(stat)) {
      const na = st.notAttempted ?? 0;
      const leftover = st.skipped ? Math.max(0, universe.length - st.ok - st.failed - na) : 0;
      const failed = src === 'google' ? st.failed : st.failed + leftover + na;
      let lastError = st.lastError ?? null;
      if (src === 'google' && leftover) lastError = `${lastError ? lastError + '; ' : ''}${leftover} not attempted`;
      if (src !== 'google' && na) lastError = `${lastError ? lastError + '; ' : ''}${na} paused after 429`;
      const status = st.ok && !failed ? 'ok' : st.ok ? 'partial' : 'failed';
      await this.statusModel.updateOne(
        { _id: src },
        { $set: { status, at: new Date(), ok: st.ok, failed, retried429: st.retried429, fallbackUsed: st.fallbackUsed, lastError } },
        { upsert: true },
      );
    }
    const g = stat.google;
    const otherLine = sources
      .filter((s) => s !== 'google')
      .map((s) => {
        const v = stat[s];
        return `${s} ${v.ok} ok / ${v.failed} failed${v.retried429 ? `, ${v.retried429} retried after 429` : ''}${v.notAttempted ? `, ${v.notAttempted} paused` : ''}${v.skipped ? ` (stopped after ${v.lastError})` : ''}`;
      })
      .join('; ');
    this.log.log(`news refresh: stored=${stored}; yahoo ${yahooFromTopup} fresh from top-up; google ${freshFromTopup} fresh from top-up, ${g.ok} ok, ${g.retried429} retried after 429, ${g.failed} failed, ${g.fallbackUsed} fallback used; ${otherLine}`);
    const sourcesOut = Object.fromEntries(
      Object.entries(stat).map(([k, v]) => {
        const na = v.notAttempted ?? 0;
        const leftover = v.skipped ? Math.max(0, universe.length - v.ok - v.failed - na) : 0;
        const failed = k === 'google' ? v.failed : v.failed + leftover + na;
        let lastError = v.lastError ?? null;
        if (k === 'google' && leftover) lastError = `${lastError ? lastError + '; ' : ''}${leftover} not attempted`;
        if (k !== 'google' && na) lastError = `${lastError ? lastError + '; ' : ''}${na} paused after 429`;
        return [
          k,
          formatSourceStatus({
            status: v.ok && !failed ? 'ok' : v.ok ? 'partial' : 'failed',
            at: new Date(),
            ok: v.ok,
            failed,
            retried429: v.retried429,
            fallbackUsed: v.fallbackUsed,
            lastError,
          }),
        ];
      }),
    );
    return { stored, sources: sourcesOut, google: { ok: g.ok, retried429: g.retried429, failed: g.failed, fallbackUsed: g.fallbackUsed } };
  }

  /** News read for session i of a symbol, as of endMs (live: now). */
  async read(symbol: string, bars: Bar[], atr14: number[], i: number, endMs = Date.now()): Promise<NewsRead> {
    const from = closeUtc(bars[Math.max(0, i - 40)].d);
    const items = await this.news.find({ symbol, publishedAt: { $gt: new Date(from), $lte: new Date(endMs) } }).sort({ publishedAt: 1 }).lean<any[]>();
    const c = await this.company.findOne({ symbol }).lean<any>();
    const name = c?.name ?? null;
    // relevance + category are applied at read time (SEC filings keep their item-code category);
    // ticker-tagged feeds (Nasdaq, Alpaca) skip the name check but still drop plain other-company headlines (1.2, LQ-9)
    const mapped: NewsItem[] = items
      .filter((x) => x.source === 'sec' || ((x.source === 'nasdaq' || x.source === 'alpaca') ? !otherCompany(x.title, symbol, name) : relevant(x.title, symbol, name)))
      .map((x) => ({ source: x.source, publisher: x.publisher, title: x.title, url: x.url, publishedAt: new Date(x.publishedAt).toISOString(), broad: x.broad, category: x.source === 'sec' ? x.category : classify(x.title, symbol, name), sentiment: x.sentiment }));
    return newsRead(mapped, bars, atr14, i, endMs, await this.sourceStatus(), c?.marketCap ?? null);
  }

  /** Compact copy stored on orders/positions. */
  static snapshot(r: NewsRead) {
    return { ...r, stories: r.stories.slice(0, 8) };
  }
}
