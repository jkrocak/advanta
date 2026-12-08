import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { promises as fs } from 'fs';
import { join } from 'path';
import { YahooDailyProvider } from '../data.providers';
import { JobQueueService } from '../jobs/job-queue.service';
import { etParts } from '../market-time';
import { PaperService } from '../paper.service';
import { PORTFOLIO_ACCOUNT, PORTFOLIO_START } from '../core/portfolio';
import { MARKET } from '../sentiment.service';
import { journalHalving, tagsFor } from './halving.core';
import { addDays, BACKFILL_FROM, buildMarket, DATE_RE, dayFromHourly, extremes, fngFor, JOURNAL_SYMBOLS, JOURNAL_VERSION, parseFng, renderMarkdown, Series } from './journal.core';

const TICK_MS = 10 * 60e3;
const YAHOO_GAP_MS = 2500; // one Yahoo call at a time, 2.5 s apart (the 1h job uses 0.4 s; this stays well under it)
const AI_NEWS = ['NVDA', 'MSFT', 'GOOGL', 'META', 'AMZN', 'AVGO', 'AMD', 'TSM'];
export const BACKFILL_KEY = `journal_backfill:${JOURNAL_VERSION}:${BACKFILL_FROM}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const utcToday = () => new Date().toISOString().slice(0, 10);

/**
 * Market journal (docs/market-journal/README.md). RECORD ONLY: a long-term barometer of the market around LQUID.
 * Nothing here reads into or writes to a strategy, signal, order, sizing or account. Two queue job types:
 * - journal_snapshot (dedupe journal:<ET date>): daily after the close (weekdays once the nightly is done, weekends
 *   for crypto with equities carried as market-closed). Also refreshes the previous day (crypto day now final).
 * - journal_backfill (one key): rebuild history from free sources, marked backfilled, never overwrites a snapshot.
 */
@Injectable()
export class JournalService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Journal');
  private timer: NodeJS.Timeout | null = null;
  private yahoo = new YahooDailyProvider();
  private cache: { t: number; v: any; limit: number } | null = null;
  /** overridable in tests */
  fetchYahoo = (symbol: string, range: string, utc: boolean) => this.yahoo.fetchRange(symbol, range, { utcDates: utc });
  fetchFng = async (limit: number) => (await axios.get(`https://api.alternative.me/fng/?limit=${limit}&format=json`, { timeout: 20000, headers: { 'User-Agent': 'LQUID research (admin@lquid.ai)' } })).data;
  gapMs = YAHOO_GAP_MS;
  /** overridable in tests: Yahoo hourly rows for one UTC day (only used when the daily crypto bar is empty) */
  fetchHourly = async (symbol: string, day: string) => {
    const p1 = Date.parse(day + 'T00:00:00Z') / 1000;
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p1 + 86400}&interval=1h`;
    return (await axios.get(url, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } })).data?.chart?.result?.[0];
  };

  constructor(
    @InjectModel('MarketJournal') private readonly journal: Model<any>,
    @InjectModel('DailyBars') private readonly daily: Model<any>,
    @InjectModel('JobRun') private readonly runs: Model<any>,
    @InjectModel('NewsSentiment') private readonly sent: Model<any>,
    @InjectModel('EquitySnapshot') private readonly equity: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @Optional() private readonly paper?: PaperService,
    @Optional() private readonly queue?: JobQueueService,
    @Optional() @InjectModel('Halving') private readonly halvingM?: Model<any>,
  ) {}

  onModuleInit() {
    this.queue?.register<{ date: string }, any>('journal_snapshot', { lane: 'journal', maxFailures: 3, handler: (p) => this.snapshot(p.date), summarize: (r) => r?.summary });
    this.queue?.register<{ from: string }, any>('journal_backfill', { lane: 'journal', maxFailures: 3, handler: (p) => this.backfill(p.from), summarize: (r) => r?.summary });
    if (process.env.NODE_ENV === 'test' || process.env.LQUID_JOURNAL === 'off' || process.env.LQUID_SCHEDULER === 'off') return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), TICK_MS);
    setTimeout(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), 45_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Due: 17:30 ET or later; on weekdays only once that session's nightly run is ok (or from 19:00 ET), so Yahoo is never hit twice at once. */
  async tick(now = new Date()) {
    if (!this.queue) return;
    const p = etParts(now);
    const weekend = p.weekday === 'Sat' || p.weekday === 'Sun';
    const min = p.hour * 60 + p.minute;
    if (!(await this.journal.exists({ backfilled: true }))) await this.queue.enqueue('journal_backfill', { from: BACKFILL_FROM }, BACKFILL_KEY);
    await this.finalizeCrypto(p.date, now);
    if (min < 17 * 60 + 30) return;
    if (!weekend && min < 19 * 60 && !(await this.runs.exists({ name: 'daily', key: p.date, status: 'ok' }))) return;
    await this.queue.enqueue('journal_snapshot', { date: p.date }, `journal:${p.date}`);
  }

  /** After a day's UTC close, re-take a snapshot once if its crypto numbers were partial or missing (BTC/ETH day is final at 00:00 UTC). */
  private async finalizeCrypto(etDate: string, now: Date) {
    const today = now.toISOString().slice(0, 10);
    for (const d of [addDays(etDate, -1), etDate]) {
      if (d >= today) continue;
      const doc: any = await this.journal.findOne({ date: d, kind: 'snapshot' }, { 'm.BTC': 1, 'm.ETH': 1 }).lean();
      if (!doc) continue;
      const crypto = JOURNAL_SYMBOLS.filter((x) => x.crypto).map((x) => doc.m?.[x.id]);
      if (crypto.some((f) => !f || f.v == null || f.partial)) await this.queue!.enqueue('journal_snapshot', { date: d }, `journal:${d}:final`);
    }
  }

  /* ---------------- sources ---------------- */

  /** Market series: stored daily bars where LQUID already has them (no call), Yahoo for the rest, politely. */
  private async loadSeries(range: string, minDate: string) {
    const series = new Map<string, Series>();
    const status: Record<string, string> = {};
    const stored = JOURNAL_SYMBOLS.filter((s) => s.stored);
    const docs = await this.daily.find({ symbol: { $in: stored.map((s) => s.yahoo) } }, { symbol: 1, bars: 1, source: 1, fetchedAt: 1 }).lean<any[]>();
    const byYahoo = new Map(docs.map((d) => [d.symbol, d]));
    for (const s of stored) {
      const d = byYahoo.get(s.yahoo);
      if (d?.bars?.length) series.set(s.id, { bars: d.bars.filter((b: any) => b.d >= minDate), src: `lq_daily_bars (${d.source ?? 'yahoo-chart'})`, at: d.fetchedAt ? new Date(d.fetchedAt).toISOString() : null });
      else series.set(s.id, { bars: [], src: 'lq_daily_bars', at: null, err: 'not in LQUID daily bars yet' });
      status[s.id] = d?.bars?.length ? 'stored' : 'missing';
    }
    let streak = 0;
    for (const s of JOURNAL_SYMBOLS.filter((x) => !x.stored)) {
      if (streak >= 3) { series.set(s.id, { bars: [], src: 'yahoo-chart', at: null, err: 'not fetched: Yahoo failing 3 times in a row (rate limit?)' }); status[s.id] = 'skipped'; continue; }
      try {
        const bars = await this.fetchYahoo(s.yahoo, range, !!s.crypto);
        series.set(s.id, { bars: bars.filter((b) => b.d >= minDate), src: 'yahoo-chart', at: new Date().toISOString() });
        status[s.id] = `ok ${bars.length} bars`;
        streak = 0;
      } catch (e: any) {
        const code = e?.response?.status;
        series.set(s.id, { bars: [], src: 'yahoo-chart', at: new Date().toISOString(), err: `Yahoo ${code ? `HTTP ${code}` : e.message}` });
        status[s.id] = `failed: ${code ? `HTTP ${code}` : e.message}`;
        streak++;
      }
      await sleep(this.gapMs);
    }
    return { series, status };
  }

  private async loadFng(limit: number) {
    const at = new Date().toISOString();
    try {
      const m = parseFng(await this.fetchFng(limit));
      return { m: m.size ? m : null, at, status: m.size ? `ok ${m.size} days` : 'empty', err: m.size ? undefined : 'empty response' };
    } catch (e: any) {
      const code = e?.response?.status;
      return { m: null, at, status: `failed: ${code ? `HTTP ${code}` : e.message}`, err: `alternative.me ${code ? `HTTP ${code}` : e.message}` };
    }
  }

  /** Headlines from LQUID's own news pipeline (already fetched under its backoff and budget): no new request. */
  private async headlines(d: string) {
    const from = new Date(`${d}T05:00:00Z`), to = new Date(+from + 864e5); // the ET day, approximately (UTC-5)
    const [market, ai] = await Promise.all([
      this.sent.find({ symbol: MARKET, publishedAt: { $gte: from, $lt: to } }).sort({ publishedAt: -1 }).limit(10).lean<any[]>(),
      this.sent.find({ symbol: { $in: AI_NEWS }, publishedAt: { $gte: from, $lt: to }, broad: { $ne: true } }).sort({ publishedAt: -1 }).limit(40).lean<any[]>(),
    ]);
    const seen = new Set<string>();
    const pickAi = ai.filter((x) => x.label !== 'neutral').concat(ai.filter((x) => x.label === 'neutral')).filter((x) => (seen.has(x.headline) ? false : (seen.add(x.headline), true))).slice(0, 8);
    const items = [...market, ...pickAi].map((x) => ({ title: x.headline, source: x.source, publisher: x.publisher ?? x.source, url: x.url ?? null, publishedAt: x.publishedAt, symbol: x.symbol, label: x.label }));
    return items.length
      ? { items, src: 'lq_news_sentiment (MarketWatch feeds, Nasdaq and Google News via the news job)', at: new Date().toISOString() }
      : { items: [], why: d < '2026-12-03' ? 'before lquid captured market headlines (Dec 3, 2026)' : 'no stored headlines for this date' };
  }

  /** LQUID's own state on date d: portfolio equity, signals, fills, exits (and sleeves when taken that day). */
  private async lquidState(d: string, live: boolean) {
    if (d < PORTFOLIO_START) return { why: `before the shared lquid portfolio started (${PORTFOLIO_START})` };
    const P = PORTFOLIO_ACCOUNT;
    const re = new RegExp(`^${d}`);
    const [eq, sig, fills, exits] = await Promise.all([
      this.equity.findOne({ account: P, date: { $lte: d } }).sort({ date: -1 }).lean<any>(),
      this.orders.find({ account: P, signalDate: re }, { symbol: 1, strategyId: 1, status: 1, statusReason: 1, signalDate: 1 }).lean<any[]>(),
      this.orders.find({ account: P, status: 'filled', fillDate: re }, { symbol: 1, strategyId: 1, fillPrice: 1, shares: 1, fillDate: 1 }).lean<any[]>(),
      this.positions.find({ account: P, status: 'closed', exitDate: re }, { symbol: 1, strategyId: 1, pnl: 1, r: 1, exitReason: 1 }).lean<any[]>(),
    ]);
    const out: any = {
      equity: eq ? { v: eq.equity, cash: eq.cash, asOf: eq.date, src: 'lq_equity (nightly snapshot)' } : null,
      signals: sig.map((o) => ({ symbol: o.symbol, strategy: o.strategyId, status: o.status, at: o.signalDate })),
      fills: fills.map((o) => ({ symbol: o.symbol, strategy: o.strategyId, price: o.fillPrice, shares: o.shares, at: o.fillDate })),
      exits: exits.map((p) => ({ symbol: p.symbol, strategy: p.strategyId, pnl: p.pnl, r: p.r, reason: p.exitReason })),
    };
    if (live && this.paper) {
      try {
        out.equityNow = { v: await this.paper.portfolioEquity(), at: new Date().toISOString(), src: 'portfolio at the latest marks' };
        out.sleeves = (await this.paper.compare()).filter((r: any) => r.sleeve).map((r: any) => ({ id: r.id, short: r.short, value: r.value, inUse: r.inUse, pnl: r.pnl, realized: r.realized, unrealized: r.unrealized, open: r.open, pending: r.pending }));
      } catch (e) {
        out.sleevesWhy = (e as Error).message;
      }
    } else out.sleevesWhy = 'per-strategy values are recorded only on the day itself (snapshot)';
    return out;
  }

  /** Bitcoin halving countdown and tags for a journal day, from the latest watch-only estimate (halving.service); {} if none yet. */
  private async halvingFor(d: string) {
    const e: any = await this.halvingM?.findOne({ kind: 'estimate' }).sort({ date: -1 }).lean().catch(() => null);
    if (!e?.est) return {};
    return { halving: journalHalving(d, e.est, e.date), tags: tagsFor(d, e.est.date) };
  }

  /* ---------------- jobs ---------------- */

  /** journal_snapshot: date d (and d-1 refreshed: crypto's UTC day is final by then). Idempotent upsert per date. */
  async snapshot(d: string) {
    if (!DATE_RE.test(d)) throw new Error(`bad date ${d}`);
    const { series, status } = await this.loadSeries('1mo', addDays(d, -40));
    const f = await this.loadFng(10);
    const today = utcToday();
    // Yahoo sometimes leaves a finished crypto day's daily bar empty: rebuild just that day from its hourly bars (labelled)
    for (const sym of JOURNAL_SYMBOLS.filter((x) => x.crypto)) {
      const ser = series.get(sym.id);
      if (!ser || ser.err) continue;
      for (const day of [addDays(d, -1), d]) {
        if (day >= today || ser.bars.some((b) => b.d === day)) continue;
        await sleep(this.gapMs);
        try {
          const b = dayFromHourly(day, await this.fetchHourly(sym.yahoo, day));
          status[sym.id] += b ? `; ${day} from 1h bars` : `; ${day} empty (1h too thin)`;
          if (b) { ser.bars.push(b); ser.bars.sort((x, y) => (x.d < y.d ? -1 : 1)); }
        } catch (e: any) { status[sym.id] += `; ${day} 1h failed: ${e?.response?.status ?? e.message}`; }
      }
    }
    const written: string[] = [];
    for (const day of [addDays(d, -1), d]) {
      const { m, equityOpen } = buildMarket(day, series, today);
      const fng = fngFor(f.m, day, f.at, f.err);
      const existing: any = await this.journal.findOne({ date: day }, { kind: 1 }).lean();
      if (day !== d) {
        // previous day: only refresh the market numbers (never touch its own headlines / LQUID state)
        if (!existing) continue;
        await this.journal.updateOne({ date: day }, { $set: { m, fng, equityOpen, updatedBy: `snapshot ${d}` } });
      } else {
        const [headlines, lquid] = await Promise.all([this.headlines(day), this.lquidState(day, true)]);
        const hv = await this.halvingFor(day);
        await this.journal.updateOne(
          { date: day },
          { $set: { date: day, version: JOURNAL_VERSION, kind: 'snapshot', backfilled: false, equityOpen, m, fng, headlines, lquid, ...hv, sources: { yahoo: status, fng: f.status }, takenAt: new Date(), updatedBy: `snapshot ${d}` } },
          { upsert: true },
        );
      }
      written.push(day);
    }
    this.cache = null;
    const doc: any = await this.journal.findOne({ date: d }).lean();
    const line = this.line(doc);
    this.log.log(`journal ${d}: ${line}`);
    await this.writePreview().catch(() => null);
    return { status: 'ok', summary: { date: d, written, line, sources: { fng: f.status, yahooFailed: Object.entries(status).filter(([, v]) => !v.startsWith('ok') && v !== 'stored').map(([k, v]) => `${k} ${v}`) } } };
  }

  /** journal_backfill: every date from `from` to yesterday from free history. Never overwrites an existing doc. */
  async backfill(from: string) {
    const { series, status } = await this.loadSeries('10y', addDays(from, -10)); // a few days before, for the first day's move
    const f = await this.loadFng(0);
    const today = utcToday();
    const end = addDays(etParts().date, -1);
    let created = 0, kept = 0, days = 0;
    let ops: any[] = [];
    const flush = async () => { if (ops.length) { const r = await this.journal.bulkWrite(ops, { ordered: false }); created += r.upsertedCount; kept += r.matchedCount; ops = []; } };
    for (let d = from; d <= end; d = addDays(d, 1)) {
      days++;
      const { m, equityOpen } = buildMarket(d, series, today);
      const fng = fngFor(f.m, d, f.at, f.err);
      const [headlines, lquid] = d >= PORTFOLIO_START ? await Promise.all([this.headlines(d), this.lquidState(d, false)]) : [{ items: [], why: 'before lquid existed' }, { why: 'before lquid existed' }];
      ops.push({ updateOne: { filter: { date: d }, update: { $setOnInsert: { date: d, version: JOURNAL_VERSION, kind: 'backfill', backfilled: true, equityOpen, m, fng, headlines, lquid, sources: { yahoo: status, fng: f.status }, takenAt: new Date(), updatedBy: 'backfill' } }, upsert: true } });
      if (ops.length >= 200) await flush();
    }
    await flush();
    this.cache = null;
    const ex = (await this.read(1)).extremes;
    this.log.log(`journal backfill ${from}..${end}: ${days} days, ${created} created, ${kept} already there; fng ${f.status}; extremes ${ex.filter((x: any) => x.v != null).map((x: any) => `${x.id}=${+x.v.toFixed(4)}@${x.d}`).join(' ')}`);
    await this.writePreview().catch(() => null);
    return { status: 'ok', summary: { from, to: end, days, created, kept, fng: f.status, yahoo: status } };
  }

  private line(doc: any) {
    if (!doc) return 'no doc';
    const f = (id: string, pct = true) => { const x = doc.m?.[id]; if (!x || x.v == null) return `${id} n/a`; return `${id} ${+x.v.toFixed(2)}${pct && x.chg != null ? ` (${(x.chg * 100).toFixed(2)}%)` : ''}${x.closed ? ' [closed, ' + x.asOf + ']' : ''}${x.partial ? ' [partial]' : ''}`; };
    return [f('SPX'), f('NDX'), f('VIX', false), f('TNX', false), f('DXY', false), f('NVDA'), f('BTC'), f('ETH'), `F&G ${doc.fng?.v ?? 'n/a'} ${doc.fng?.label ?? doc.fng?.why ?? ''}`, `headlines ${doc.headlines?.items?.length ?? 0}`, `LQUID equity ${doc.lquid?.equityNow?.v?.toFixed?.(2) ?? doc.lquid?.equity?.v ?? 'n/a'}`].join(' | ');
  }

  /* ---------------- read side ---------------- */

  private narrativeDir() {
    // the live checkout (pm2 cwd is <checkout>/server via ~/lquid-active)
    return join(process.cwd(), '..', 'docs', 'market-journal');
  }

  async narrativeDates(): Promise<Set<string>> {
    try { return new Set((await fs.readdir(this.narrativeDir())).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).map((f) => f.slice(0, 10))); } catch { return new Set(); }
  }

  async narrative(d: string) {
    if (!DATE_RE.test(d)) return { date: d, html: null, why: 'bad date' };
    try {
      const md = await fs.readFile(join(this.narrativeDir(), `${d}.md`), 'utf8');
      return { date: d, html: renderMarkdown(md.slice(0, 200_000)), src: `docs/market-journal/${d}.md` };
    } catch {
      return { date: d, html: null, why: 'no narrative written for this date yet' };
    }
  }

  /** Timeline (newest first, `limit` days, optionally before a date), extremes and a trend series. Cached 5 minutes. */
  async read(limit = 60, before?: string) {
    if (!before && this.cache && Date.now() - this.cache.t < 5 * 60e3 && this.cache.limit >= limit) return { ...this.cache.v, days: this.cache.v.days.slice(0, limit) };
    const keep = ['SPX', 'NDX', 'VIX', 'TNX', 'DXY', 'NVDA', 'BTC', 'ETH'];
    const proj: any = { date: 1, 'fng.v': 1, 'fng.label': 1 };
    for (const k of keep) proj[`m.${k}`] = 1;
    const all = await this.journal.find({}, proj).sort({ date: 1 }).lean<any[]>();
    const narr = await this.narrativeDates();
    const q: any = before && DATE_RE.test(before) ? { date: { $lt: before } } : {};
    const days = await this.journal.find(q).sort({ date: -1 }).limit(Math.min(400, Math.max(1, limit))).lean<any[]>();
    const trend = all.slice(-730).map((x) => ({ d: x.date, spx: x.m?.SPX?.v ?? null, ndx: x.m?.NDX?.v ?? null, vix: x.m?.VIX?.v ?? null, btc: x.m?.BTC?.v ?? null, fng: x.fng?.v ?? null }));
    const v = {
      version: JOURNAL_VERSION, recordOnly: true, count: all.length, first: all[0]?.date ?? null, last: all.at(-1)?.date ?? null,
      symbols: JOURNAL_SYMBOLS.map((s) => ({ id: s.id, label: s.label, group: s.group, yahoo: s.yahoo })),
      extremes: extremes(all), trend,
      days: days.map((x) => ({ ...x, _id: undefined, hasNarrative: narr.has(x.date) })),
    };
    if (!before) this.cache = { t: Date.now(), v, limit };
    return v;
  }

  async day(d: string) {
    if (!DATE_RE.test(d)) return null;
    const doc = await this.journal.findOne({ date: d }).lean<any>();
    return doc ? { ...doc, _id: undefined, narrative: await this.narrative(d) } : null;
  }

  /** Server-side copy of what GET /journal returns, for the headless check (no login on the box). Owner-only file. */
  private async writePreview() {
    const v = await this.read(40);
    const today = v.days[0]?.date ? await this.day(v.days[0].date) : null;
    await fs.writeFile('/tmp/lquid-journal-preview.json', JSON.stringify({ list: v, day: today }), { mode: 0o600 });
  }
}
