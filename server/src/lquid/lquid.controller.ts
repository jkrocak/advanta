import { Controller, Get, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AnalysisService, SCAN_VERSION } from './analysis.service';
import { byClosest } from './core/closeness';
import { ProvisionalService } from './provisional.service';
import { SentimentService } from './sentiment.service';
import { MarketNewsService } from './market-news.service';
import { NewsBreakdownService } from './news-breakdown.service';
import { DAILY_SLEEVE_FROM } from './core/strategies';
import { PaperService } from './paper.service';
import { SchedulerService } from './scheduler.service';
import { LquidDataService } from './lquid-data.service';
import { EarningsService } from './earnings.service';
import { NewsService } from './news.service';
import { PhaseService } from './phase.service';
import { IntradayService } from './intraday.service';
import { OpenFillService } from './openfill.service';
import { JobQueueService } from './jobs/job-queue.service';
import { etDate } from './core/open-fill';
import { LADDER, ladderKey } from './core/ladder-config';
import { allocKey, PORTFOLIO_ALLOC_V1 } from './core/portfolio';
import { lastCompletedSessionDate, sessionOf } from './market-time';
import { fetchExtendedQuotes } from './extended-quotes';
import { NEWS_RULES } from './core/news';
import { SESSION_V1 } from './core/session-config';
import { ALAB_CHANNEL_V2, alabV2Key } from './core/alab-channel-v2';
import { CONTEXT_SYMBOLS, FOCUS_SYMBOL, HEADLINE, STRATEGIES, TRADING_MODE, UNIVERSE } from './lquid.config';
import { strategyKey } from './core/strategies';
import { UNIVERSE_ADDED, UNIVERSE_ADDED_EFFECTIVE_FROM, UNIVERSE_BASE, UNIVERSE_SCREEN, UNIVERSE_VERSION } from './universe';

@Controller('lquid')
@UseGuards(JwtAuthGuard)
export class LquidController {
  constructor(
    private readonly analysis: AnalysisService,
    private readonly paper: PaperService,
    private readonly scheduler: SchedulerService,
    private readonly data: LquidDataService,
    private readonly earnings: EarningsService,
    private readonly news: NewsService,
    private readonly phase: PhaseService,
    private readonly intraday: IntradayService,
    private readonly provisional: ProvisionalService,
    private readonly sentiment: SentimentService,
    private readonly openfill: OpenFillService,
    private readonly queue: JobQueueService,
    private readonly marketNews: MarketNewsService,
    private readonly breakdown: NewsBreakdownService,
  ) {}

  /** Persisted job queue (docs/JOBS.md): counts, queued/running jobs, recent ones, what boot recovered. Read only. */
  @Get('jobs/queue')
  jobQueue() {
    return this.queue.snapshot();
  }

  /** Record-only headline direction capture: coverage, market roll-up, longest bullish streaks. Nothing trades on it. */
  /** Live view: recent scored headlines (record-only sentiment_dir rows) for the given stocks plus the market feed. Read only. */
  /** Live view: sector of each universe stock plus today's / one-week average move per sector (display only). */
  @Get('sectors/live')
  async sectorsLive() {
    return this.sentiment.sectorsLive();
  }

  @Get('news/live')
  async newsLive(@Query('symbols') symbols?: string, @Query('hours') hours?: string) {
    const syms = String(symbols ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z.\-]{1,10}$/.test(s)).slice(0, 120);
    const h = Math.min(168, Math.max(1, Number(hours) || 72));
    return this.sentiment.recent(syms, h);
  }

  /** LQ-15: market-wide news for the floor's ribbon (government, economy, company moves; price-move stories left out; the same story once) and each feed's state. Display only. */
  @Get('news/market')
  async newsMarket(@Query('symbols') symbols?: string, @Query('hours') hours?: string) {
    const syms = String(symbols ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z.\-]{1,10}$/.test(s)).slice(0, 120);
    return this.marketNews.recent(syms, Math.min(72, Math.max(1, Number(hours) || 36)));
  }

  /** LQ-16 AI news breakdown (docs/NEWS-BREAKDOWN.md, display only): the newest read (or ?id=), themes matched to our stocks, recent runs */
  @Get('news/breakdown')
  async newsBreakdown(@Query('held') held?: string, @Query('watched') watched?: string, @Query('id') id?: string) {
    const list = (v?: string) => String(v ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z.\-]{1,10}$/.test(s)).slice(0, 120);
    return this.breakdown.view(list(held), list(watched), id);
  }

  /** LQ-16: write a breakdown now (at most one every 10 minutes; display only) */
  @Post('news/breakdown/run')
  newsBreakdownRun() {
    return this.breakdown.runNow('floor');
  }

  @Get('sentiment')
  async sentimentBoard(@Query('asof') asof?: string, @Query('full') full?: string) {
    const b = await this.sentiment.board(UNIVERSE, /^\d{4}-\d\d-\d\d$/.test(asof ?? '') ? asof : undefined);
    return full === '1' ? b : { ...b, stocks: undefined };
  }

  /** Provisional watch: the waiting list's Likely / Confirmed / Didn't confirm rows and the review sections. Read only. */
  @Get('provisional')
  provisionalBoard() {
    return this.provisional.board();
  }

  @Get('status')
  async status() {
    const mkt = await this.analysis.market();
    const scan: any = await this.analysis.latestScan();
    const vetoes = scan ? { date: scan.date, stocksFlagged: (scan.rows || []).filter((r: any) => r.news?.veto).length, buysBlocked: await this.paper.vetoedOn(scan.date) } : null;
    const ext = await fetchExtendedQuotes().catch(() => null);
    return {
      mode: TRADING_MODE,
      vetoes,
      session: ext?.session ?? sessionOf(),
      extendedQuotes: ext?.quotes ?? null, // 23/5 last prints, information only — never a fill or mark
      marketContext: await this.analysis.marketContext().catch(() => null),
      liveTradingEnabled: false,
      dataSource: this.data.sourceName,
      earningsSource: 'nasdaq-earnings-calendar',
      earningsReports: await this.earnings.count(),
      newsSources: await this.news.sourceStatus(),
      newsRules: NEWS_RULES,
      alpacaConfigured: this.data.alpacaConfigured,
      market: mkt.summary,
      headline: HEADLINE.id,
      strategies: [...STRATEGIES.map((s) => ({ ...s, key: strategyKey(s), startsOn: DAILY_SLEEVE_FROM[s.id] ?? null })), { ...SESSION_V1, key: `${SESSION_V1.id}@${SESSION_V1.version}`, startsOn: DAILY_SLEEVE_FROM[SESSION_V1.id] ?? null }, { ...ALAB_CHANNEL_V2, key: alabV2Key(), startsOn: ALAB_CHANNEL_V2.forwardFrom, tier: await this.paper.alabTier() }],
      alloc: { key: allocKey(), ...PORTFOLIO_ALLOC_V1 },
      ladder: LADDER.map((c) => ({ id: c.id, key: ladderKey(c), name: c.name, short: c.short, rung: c.rung, kind: c.kind, rulesText: c.rulesText, source: c.source, rules: c.rules, leader: c.leader ?? null })),
      universeSize: UNIVERSE.length,
      universe: { version: UNIVERSE_VERSION, date: UNIVERSE_SCREEN.date, effectiveFrom: UNIVERSE_ADDED_EFFECTIVE_FROM, original: UNIVERSE_BASE.length, added: UNIVERSE_ADDED.length, sources: UNIVERSE_SCREEN.sources, rules: UNIVERSE_SCREEN.rules },
      focus: FOCUS_SYMBOL,
      jobs: await this.scheduler.recent(),
    };
  }

  @Get('stocks')
  async stocks() {
    const s: any = await this.analysis.latestScan();
    const scan: any = await this.analysis.withCompanyFacts(s && s.v === SCAN_VERSION ? s : await this.analysis.scan());
    // open portfolio positions right now (the scan is nightly; positions can open intraday)
    const held = await this.paper.openBySymbol();
    const rows = (scan.rows ?? []).map((r: any) => (held.has(r.symbol) ? { ...r, inTrade: held.get(r.symbol) } : r));
    rows.sort(byClosest(PORTFOLIO_ALLOC_V1.sleeveOrder));
    return { ...scan, rows, closestRule: 'in a trade first, then the highest fraction of entry conditions met, then strategy order (oldest sleeve first), then symbol A–Z' };
  }

  /**
   * Small price lines for many stocks in one call (display only, Dec 14): the last `n` completed daily closes of each
   * symbol from the stored bars (no outside fetch). ?symbols=AAPL,NVDA (at most 300) &n=30 (5..120). Unknown symbols are left out.
   */
  @Get('sparks')
  async sparks(@Query('symbols') symbols?: string, @Query('n') n?: string) {
    const k = Math.min(120, Math.max(5, Math.round(Number(n)) || 30));
    const list = [...new Set(String(symbols ?? '').split(',').map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z0-9.^=-]{1,12}$/.test(x)))].slice(0, 300);
    const out: Record<string, number[]> = {};
    for (const s of list) {
      const bars = await this.data.getBars(s).catch(() => []);
      if (bars.length) out[s] = bars.slice(-k).map((b) => b.c);
    }
    return out;
  }

  @Get('stocks/:symbol')
  async stock(@Param('symbol') symbol: string, @Query('days') days?: string) {
    // days (display only): how many daily bars the chart carries, 60..800 (default 260); the market wall's weekly index chart asks for ~700
    const n = Number(days);
    const r = await this.analysis.analyze(symbol.toUpperCase(), Number.isFinite(n) && n > 0 ? Math.min(800, Math.max(60, Math.round(n))) : 260);
    if (!r) throw new NotFoundException('no data for symbol (not in universe yet)');
    return { ...r, phaseHistory: await this.phase.history(symbol.toUpperCase()).catch(() => null) };
  }

  /** The shared portfolio, high level first (Overview). */
  @Get('portfolio')
  async portfolio() {
    const pf: any = await this.paper.portfolio();
    // Live floor earnings flag (display only): upcoming universe reports from the stored Nasdaq calendar
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    const earningsAhead = await this.earnings.upcoming(today, 8).catch(() => []);
    return { ...pf, earningsAhead };
  }

  /** Clear the portfolio's drawdown pause. */
  @Post('portfolio/resume')
  portfolioResume() {
    return this.paper.resume('portfolio');
  }

  /** alab_channel@1.0.0 (docs/ALAB-CHANNEL.md): the ladder now, the open cycle, closed cycles and the fill / state log (read-only) */
  @Get('alab-channel')
  alabChannel(@Query('limit') limit?: string) {
    return this.paper.alabChannel(Number(limit) || 120);
  }

  @Get('compare')
  compare() {
    return this.paper.compare();
  }

  @Get('paper/:id')
  async paperSummary(@Param('id') id: string, @Query('archive') archive?: string) {
    const r = await this.paper.summary(id, false, archive === '1');
    if (!r) throw new NotFoundException('unknown strategy');
    return r;
  }

  @Post('paper/:id/resume')
  resume(@Param('id') id: string) {
    return this.paper.resume(id);
  }

  @Post('jobs/companies')
  async companies() {
    await this.news.ensureCompanies(UNIVERSE);
    return { ok: true };
  }

  /** Seed / refresh the context-only series (QQQ, ^VIX, ^DJI) without running the whole nightly job. */
  @Post('jobs/context-bars')
  contextBars() {
    return this.data.refresh(CONTEXT_SYMBOLS);
  }

  /** Seed / advance the phase state machine and block ledger for the whole universe (record only). */
  @Post('jobs/phases')
  phases() {
    return this.phase.updateAll(UNIVERSE);
  }

  @Get('phases/ledger')
  ledger() {
    return this.phase.ledgerStats();
  }

  /** Paper step only (idempotent): advances every account through completed sessions and opens new accounts. */
  @Post('jobs/paper')
  paperStep() {
    if (this.scheduler.busy) return { status: 'busy', note: 'the daily job is running; it includes the paper step' };
    return this.paper.processAll(lastCompletedSessionDate());
  }

  /** Timeframe ladder: one 1h refresh + ladder step now (normally run by the market-hours loop). */
  @Post('jobs/intraday')
  intradayPass() {
    if (this.scheduler.busy) return { status: 'busy', note: 'the daily job is running' };
    return this.queue.enqueueAndWait('intraday', { key: `manual ${new Date().toISOString()}` }, `intraday:manual:${Date.now()}`);
  }

  /**
   * Morning open-fill (paper only): preview what today's run would fill at the real 09:30 ET open. Read only: no
   * order, ledger, position, cash or job-run writes.
   */
  @Get('jobs/openfill/preview')
  openFillPreview() {
    return this.openfill.preview();
  }

  /**
   * Morning open-fill, one attempt now for today's ET session (normally the 09:32-10:29 ET job). Fills last night's
   * pending daily orders at the first 1-minute bar at/after 09:30 ET (never the current price); stocks without an open
   * stay pending for the nightly. A day that already has a successful run is a no-op.
   */
  @Post('jobs/openfill')
  openFillRun() {
    if (this.scheduler.busy) return { status: 'busy', note: 'the daily job is running' };
    const key = etDate(Date.now());
    return this.queue.enqueueAndWait('openfill', { key, final: true }, `openfill:${key}:manual:${Date.now()}`);
  }

  @Get('jobs/openfill')
  openFillRecent() {
    return this.openfill.recent();
  }

  @Get('intraday/status')
  intradayStatus() {
    return this.intraday.status();
  }

  /** Shared-portfolio exposure against its caps (enforced on every entry). */
  @Get('exposure')
  exposure() {
    return this.paper.exposure();
  }

  @Post('jobs/daily')
  runDaily() {
    const key = lastCompletedSessionDate();
    return this.queue.enqueueAndWait('nightly', { key }, `nightly:${key}:manual:${Date.now()}`);
  }
}
