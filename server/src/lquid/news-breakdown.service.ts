import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import Anthropic from '@anthropic-ai/sdk';
import { MarketNewsService } from './market-news.service';
import { SentimentService } from './sentiment.service';
import { isPriceMove, isAdvice } from './core/market-news';
import { PORTFOLIO_ACCOUNT } from './core/portfolio';
import { etParts } from './market-time';
import {
  BREAKDOWN_SLOTS, BREAKDOWN_TOOL, BREAKDOWN_VERSION, InStory, MAX_TRIES, OurStock, RETRY_GAP_MS, SYSTEM_PROMPT, Theme,
  checkBreakdown, dueSlot, oursIn, orderThemes, pickStories, topConfidence, userPrompt,
} from './core/news-breakdown';

const TICK_MS = 5 * 60e3;
const MANUAL_GAP_MS = 10 * 60e3;
const DEFAULT_MODEL = 'claude-sonnet-5-5';

/**
 * LQ-16: the AI news breakdown (docs/NEWS-BREAKDOWN.md). DISPLAY ONLY: it reads the stored news and our open positions,
 * pending buys and Potential Buys, asks the AI for its read, checks the answer against the stories (core/news-breakdown.ts)
 * and stores it in lq_news_breakdowns (append-only). It injects no strategy, sizing, veto or order code, and nothing in
 * the trading path reads its output. Runs once before the open and three times in the session (ET, session days).
 * Switch: LQUID_NEWS_AI=off stops the runs (stored breakdowns still show). Needs ANTHROPIC_API_KEY in server/.env;
 * without it the panel says the AI read is not set up. Model: LQUID_NEWS_AI_MODEL, default claude-sonnet-5-5.
 */
@Injectable()
export class NewsBreakdownService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('NewsBreakdown');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(
    @InjectModel('NewsBreakdown') private readonly rows: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('ProvisionalSignal') private readonly prov: Model<any>,
    @InjectModel('Company') private readonly company: Model<any>,
    private readonly marketNews: MarketNewsService,
    private readonly sentiment: SentimentService,
  ) {}

  get enabled() {
    return String(process.env.LQUID_NEWS_AI ?? '').toLowerCase() !== 'off' && !process.env.VITEST;
  }
  get configured() {
    return !!process.env.ANTHROPIC_API_KEY;
  }
  get model() {
    return process.env.LQUID_NEWS_AI_MODEL || DEFAULT_MODEL;
  }

  onModuleInit() {
    if (!this.enabled) return;
    setTimeout(() => this.tick().catch(() => null), 90e3); // after boot and the first news pass settle
    this.timer = setInterval(() => this.tick().catch(() => null), TICK_MS);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Runs the slot that is due, if any (a failed slot is tried again 15 minutes later, twice in all). */
  async tick(now = new Date()) {
    if (!this.enabled || !this.configured || this.running) return null;
    const today = etParts(now).date;
    const rows = await this.rows.find({ date: today }, { slot: 1, status: 1, at: 1 }).lean<any[]>();
    const done = (key: string) => {
      const mine = rows.filter((r) => r.slot === key);
      if (mine.some((r) => r.status === 'ok') || mine.length >= MAX_TRIES) return true;
      return mine.some((r) => +now - +new Date(r.at) < RETRY_GAP_MS);
    };
    const key = dueSlot(now, done);
    return key ? this.run(key, 'schedule', now) : null;
  }

  /** A read on request (Strategies or the panel's button), at most one every 10 minutes. */
  async runNow(by: string) {
    if (!this.configured) throw new BadRequestException('The AI read is not set up on this server (ANTHROPIC_API_KEY is missing).');
    if (this.running) throw new BadRequestException('A breakdown is being written right now.');
    const last = await this.rows.findOne({ slotId: 'manual' }, { at: 1 }).sort({ at: -1 }).lean<any>();
    if (last && Date.now() - +new Date(last.at) < MANUAL_GAP_MS) throw new BadRequestException('A breakdown was asked for less than 10 minutes ago.');
    const now = new Date();
    return this.run(`${etParts(now).date}|manual`, by || 'someone', now);
  }

  /** our stocks right now: open positions (in a trade), pending buy orders and live Potential Buys (about to buy) */
  private async ours(): Promise<OurStock[]> {
    const [pos, ord, prov] = await Promise.all([
      this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }, { symbol: 1 }).lean<any[]>(),
      this.orders.find({ account: PORTFOLIO_ACCOUNT, side: 'buy', status: 'pending' }, { symbol: 1 }).lean<any[]>(),
      this.prov.find({ status: { $in: ['likely', 'confirmed'] }, clearedAt: null, lastSeen: { $gte: new Date(Date.now() - 3 * 864e5) } }, { symbol: 1 }).lean<any[]>(),
    ]);
    const held = new Set(pos.map((p) => p.symbol).filter(Boolean));
    const watch = new Set([...ord, ...prov].map((p) => p.symbol).filter((s) => s && !held.has(s)));
    const syms = [...held, ...watch];
    const meta = new Map((await this.company.find({ symbol: { $in: syms } }, { symbol: 1, name: 1, sector: 1 }).lean<any[]>()).map((c) => [c.symbol, c]));
    return syms.slice(0, 60).map((s) => ({ symbol: s, name: meta.get(s)?.name ?? null, sector: meta.get(s)?.sector ?? null, flag: held.has(s) ? 'held' : 'watch' }));
  }

  /** the stories for a run: market-wide news of the last 24 hours plus our stocks' own headlines of the last 48 */
  private async stories(ours: OurStock[]): Promise<InStory[]> {
    const syms = ours.map((o) => o.symbol);
    const [wide, per] = await Promise.all([this.marketNews.recent(syms, 24, { broadMoves: true }), syms.length ? this.sentiment.recent(syms, 48) : Promise.resolve({ stocks: [] } as any)]);
    const wideRows = (wide.items || []).map((s: any) => ({ key: `m:${s.id}`, headline: s.headline, source: s.source, url: s.url, publishedAt: s.publishedAt, kind: s.kind, also: s.also, symbols: s.symbols }));
    const perRows = ((per as any).stocks || [])
      .filter((h: any) => h.headline && !h.broad && !isPriceMove(h.headline) && !isAdvice(h.headline))
      .map((h: any) => ({ key: `s:${h.symbol}:${String(h.headline).toLowerCase().slice(0, 80)}`, headline: String(h.headline), source: h.publisher || h.source || 'News', publishedAt: new Date(h.publishedAt).toISOString(), kind: 'stock', symbols: [h.symbol] }));
    return pickStories(wideRows, perRows);
  }

  private async run(slot: string, by: string, now: Date) {
    this.running = true;
    const [date, slotId] = slot.split('|');
    const base = { slot, date, slotId, version: BREAKDOWN_VERSION, model: this.model, by };
    let stories: InStory[] = [], ours: OurStock[] = [];
    try {
      ours = await this.ours();
      stories = await this.stories(ours);
      if (stories.length < 3) throw new Error(`only ${stories.length} stories collected`);
      const client = new Anthropic();
      const r: any = await client.messages.create({
        model: this.model,
        max_tokens: 6000,
        system: SYSTEM_PROMPT,
        tools: [BREAKDOWN_TOOL as any],
        tool_choice: { type: 'tool', name: BREAKDOWN_TOOL.name },
        messages: [{ role: 'user', content: userPrompt(stories, ours, now) }],
      });
      const call = (r.content || []).find((b: any) => b.type === 'tool_use');
      if (!call) throw new Error('the AI gave no breakdown');
      const checked = checkBreakdown(call.input, stories);
      const doc = { ...base, at: new Date(), status: 'ok', stories, ours, summary: checked.summary, themes: checked.themes, notes: checked.notes, usage: r.usage ? { input: r.usage.input_tokens, output: r.usage.output_tokens } : null };
      await this.rows.create(doc);
      this.log.log(`${slot}: ${checked.themes.length} themes from ${stories.length} stories`);
      return { slot, status: 'ok', themes: checked.themes.length };
    } catch (e: any) {
      const msg = String(e?.status ? `HTTP ${e.status}: ${e?.error?.error?.message ?? e.message}` : e?.message || e).slice(0, 200);
      await this.rows.create({ ...base, at: new Date(), status: 'error', error: msg, stories, ours }).catch(() => null);
      this.log.warn(`${slot}: ${msg}`);
      return { slot, status: 'error', error: msg };
    } finally {
      this.running = false;
    }
  }

  /**
   * The floor's breakdown: the newest good one (or the one asked for by id), each theme with its stories resolved
   * (headline, source, link, age) and matched to the stocks the floor has now (In trade / Watching), those first. Plus
   * the recent runs, so earlier breakdowns can be opened, and whether the AI read is set up.
   */
  async view(held: string[], watched: string[], id?: string) {
    const pick = id && /^[a-f0-9]{24}$/.test(id) ? await this.rows.findById(id).lean<any>() : await this.rows.findOne({ status: 'ok' }).sort({ at: -1 }).lean<any>();
    const history = await this.rows.find({}, { slot: 1, slotId: 1, date: 1, at: 1, status: 1, error: 1, 'themes.id': 1 }).sort({ at: -1 }).limit(30).lean<any[]>();
    const state = { enabled: this.enabled, configured: this.configured, running: this.running, version: BREAKDOWN_VERSION, slots: BREAKDOWN_SLOTS.map((s) => ({ id: s.id, label: s.label, et: `${Math.floor(s.hm / 100)}:${String(s.hm % 100).padStart(2, '0')}` })) };
    const runs = history.map((h) => ({ id: String(h._id), slot: h.slotId, date: h.date, at: h.at, status: h.status, error: h.error ?? null, themes: Array.isArray(h.themes) ? h.themes.length : 0 }));
    if (!pick || pick.status !== 'ok') return { ...state, displayOnly: true, breakdown: null, runs };
    const H = new Set(held), W = new Set(watched);
    const storyById = new Map<string, InStory>((pick.stories || []).map((s: InStory) => [s.id, s]));
    const themes = orderThemes((pick.themes || []).map((t: Theme) => ({
      ...t,
      top: topConfidence(t),
      ours: oursIn(t, storyById, H, W),
      sources: t.stories.map((s) => storyById.get(s)).filter(Boolean).map((s) => ({ id: s!.id, headline: s!.headline, source: s!.source, url: s!.url ?? null, publishedAt: s!.publishedAt, also: s!.also ?? [] })),
    })));
    return {
      ...state, displayOnly: true, runs,
      breakdown: { id: String(pick._id), slot: pick.slotId, date: pick.date, at: pick.at, model: pick.model, version: pick.version, summary: pick.summary, stories: (pick.stories || []).length, notes: pick.notes, themes },
    };
  }
}
