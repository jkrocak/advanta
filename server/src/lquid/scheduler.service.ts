import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { AnalysisService } from './analysis.service';
import { PaperService } from './paper.service';
import { BenchService } from './bench.service';
import { EarningsService } from './earnings.service';
import { NewsService } from './news.service';
import { GOOGLE_TOPUP_PER_TICK, YAHOO_TOPUP_PER_TICK } from './news-backoff';
import { SentimentService } from './sentiment.service';
import { PhaseService } from './phase.service';
import { isAfterCloseWindow, lastCompletedSessionDate } from './market-time';
import { CONTEXT_SYMBOLS, MARKET_SYMBOL, UNIVERSE } from './lquid.config';
import { JobQueueService } from './jobs/job-queue.service';

const TICK_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 6;

/**
 * Persistent daily job: after 17:00 ET on weekdays, refresh bars, check
 * freshness, advance the paper account, re-run the screener.
 * Runs are recorded in Mongo (lq_job_runs) so restarts don't double-run.
 */
@Injectable()
export class SchedulerService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Scheduler');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly data: LquidDataService,
    private readonly analysis: AnalysisService,
    private readonly paper: PaperService,
    private readonly earnings: EarningsService,
    private readonly news: NewsService,
    private readonly sentiment: SentimentService,
    private readonly phase: PhaseService,
    @InjectModel('JobRun') private readonly runs: Model<any>,
    @Optional() private readonly queue?: JobQueueService,
    @Optional() private readonly bench?: BenchService,
  ) {}

  /** Job type 'nightly' (docs/JOBS.md): one per session key and attempt; the run itself is recorded in lq_job_runs as before. */
  onModuleInit() {
    this.queue?.register<{ key: string }, any>('nightly', {
      handler: (p) => this.runDaily(p.key),
      failedIf: (r) => (r?.status === 'error' ? r.error ?? 'error' : r?.status === 'busy' ? 'busy' : null),
      summarize: (r) => ({ status: r?.status, key: r?.key, runId: r?._id ? String(r._id) : undefined, fresh: r?.summary?.fresh, processed: r?.summary?.paper?.portfolio?.processed }),
    });
  }

  onApplicationBootstrap() {
    if (process.env.LQUID_SCHEDULER === 'off') return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.error(e.message)), TICK_MS);
    setTimeout(() => this.tick(true).catch((e) => this.log.error(e.message)), 5000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(boot = false) {
    // News history backfill: a few stocks per 10-minute tick (Google News is rate-limited)
    if (!this.running) await this.news.backfillSome(UNIVERSE, 3).catch(() => null);
    // Rolling Google News top-up for stocks with history (spreads the nightly burst; fetching only)
    if (!this.running) await this.news.topUpGoogle(UNIVERSE, GOOGLE_TOPUP_PER_TICK).catch(() => null);
    // Rolling Yahoo news top-up (the nightly Yahoo burst gets HTTP 429; fetching only)
    if (!this.running) await this.news.topUpYahoo(UNIVERSE, YAHOO_TOPUP_PER_TICK).catch(() => null);
    // record-only headline direction capture (own 3-hour gate; never touches trading)
    await this.sentiment.tick(UNIVERSE).catch((e) => this.log.warn(`sentiment: ${e.message}`));
    const stored = await this.data.storedSymbols();
    const needsSeed = !stored.includes(MARKET_SYMBOL);
    if (!needsSeed && !isAfterCloseWindow()) return;
    const key = lastCompletedSessionDate();
    const done = await this.runs.findOne({ name: 'daily', key, status: 'ok' }).lean();
    if (done && !needsSeed) return;
    const attempts = await this.runs.countDocuments({ name: 'daily', key, status: { $in: ['error', 'stale'] } });
    if (attempts >= MAX_ATTEMPTS && !needsSeed) return;
    if (!(boot || needsSeed || isAfterCloseWindow())) return;
    // through the persisted queue: a restart mid-run re-runs this same job on boot (dedupe: one job per key and attempt)
    if (this.queue) await this.queue.enqueue('nightly', { key }, `nightly:${key}:${attempts}${needsSeed ? ':seed' : ''}`);
    else await this.runDaily(key);
  }

  get busy() {
    return this.running;
  }

  /** Full pipeline. Also callable from the API. */
  async runDaily(key = lastCompletedSessionDate()) {
    if (this.running) return { status: 'busy' };
    this.running = true;
    const run = await this.runs.create({ name: 'daily', key, status: 'running', startedAt: new Date() });
    try {
      const refresh = await this.data.refresh([MARKET_SYMBOL, ...CONTEXT_SYMBOLS, ...UNIVERSE]);
      const spy = await this.data.meta(MARKET_SYMBOL);
      const summary: any = { source: refresh.source, refreshed: refresh.ok.length, failed: refresh.failed, marketLastDate: spy?.lastDate, expected: key };
      // earnings reports for the last ~3 weeks (re-fetched so late actuals are captured)
      const from = new Date(new Date(key + 'T12:00:00Z').getTime() - 21 * 864e5).toISOString().slice(0, 10);
      // plus the next ~2 weeks of the calendar (scheduled reports; range_reversion's earnings blackout reads them)
      const to = new Date(new Date(key + 'T12:00:00Z').getTime() + 14 * 864e5).toISOString().slice(0, 10);
      summary.earnings = await this.earnings.refresh(from, to, UNIVERSE);
      summary.news = await this.news.refresh(UNIVERSE).catch((e) => ({ error: (e as Error).message }));
      this.log.log(`daily ${key} news: ${JSON.stringify(summary.news?.google ?? summary.news)}`);
      summary.sentiment = await this.sentiment.capture(UNIVERSE).then(async (c: any) => ({ ...c, coverage: (await this.sentiment.board(UNIVERSE)).coverage })).catch((e) => ({ error: (e as Error).message }));
      const mkt = await this.analysis.market();
      const fresh = mkt.summary?.date === key;
      summary.fresh = fresh;
      if (!fresh) summary.note = `latest completed market bar is ${mkt.summary?.date}; expected ${key} (holiday or data delay). Paper engine processes completed bars only.`;
      // phase state machine + block ledger first, so ctx_v1 snapshots carry today's phase history (record only)
      summary.phases = await this.phase.updateAll(UNIVERSE).catch((e) => ({ error: (e as Error).message }));
      summary.paper = await this.paper.processAll(key);
      // bench ledger (docs/strategy-lifecycle.md): background paper trades of bench strategies; its own ledger, never the portfolio. A failure here never fails the nightly job.
      if (this.bench) summary.bench = await this.bench.processAll(key).then((r: any) => ({ processed: r.processed, log: r.log })).catch((e) => { this.log.warn(`bench: ${(e as Error).message}`); return { error: (e as Error).message }; });
      const scan = await this.analysis.scan();
      summary.scan = { date: scan.date, signals: scan.rows.filter((r: any) => r.signals.length).map((r: any) => `${r.symbol}:${r.signals.join('+')}`) };
      run.status = fresh ? 'ok' : 'stale'; // stale = retried on later ticks (max attempts)
      run.summary = summary;
      this.log.log(`daily ${key}: ${run.status}; signals ${summary.scan.signals.join(',') || 'none'}`);
    } catch (e) {
      run.status = 'error';
      run.error = (e as Error).message;
      this.log.error(`daily ${key} failed: ${run.error}`);
    } finally {
      run.finishedAt = new Date();
      await run.save();
      this.running = false;
    }
    return run.toObject();
  }

  /** Recent nightly runs (the intraday loop's runs are in intraday/status). */
  async recent() {
    return this.runs.find({ name: 'daily' }).sort({ startedAt: -1 }).limit(10).lean();
  }
}
