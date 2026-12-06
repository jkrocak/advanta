import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { LiveOpen, OPEN_FILL, openFillDue, openFillEnabled, parseFirstMinuteOpen, etDate } from './core/open-fill';
import { PaperService } from './paper.service';
import { TRADING_MODE } from './lquid.config';
import { JobQueueService } from './jobs/job-queue.service';

class RateLimited extends Error {}
const TICK_MS = 60e3;
const SPACING_MS = 400; // polite: one Yahoo call at a time, 0.4 s apart (as the 1h refresh)

/** Real (or test) source of Yahoo chart JSON for one symbol, range=1d interval=1m. Throws RateLimited after retries. */
export type ChartFetch = (symbol: string) => Promise<any>;

async function yahooChart1m(symbol: string): Promise<any> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1m`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await axios.get(url, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
      return res.data;
    } catch (e: any) {
      if (e?.response?.status !== 429) throw e;
      if (attempt >= 2) throw new RateLimited('HTTP 429');
      await new Promise((r) => setTimeout(r, attempt === 0 ? 15000 : 45000));
    }
  }
}

export interface OpenFillRunOpts {
  now?: Date;
  /** preview only: no order, ledger, position, cash or lq_job_runs writes */
  dryRun?: boolean;
  /** last attempt of the day: fill the stocks that have an open, leave the rest pending for the nightly */
  final?: boolean;
}

/**
 * Morning open-fill job (paper only; docs/openfill/open-fill-spec.md). Weekdays 09:32–10:29 ET it fetches the real
 * session open (first 1-minute bar at/after 09:30 ET) for last night's pending daily orders only, and fills them
 * through PaperService.fillOpenOrders (the nightly's own fill rules, under the portfolio lock).
 *
 * - Runs are recorded in lq_job_runs as { name: 'openfill', key: <ET date> }. A day with an 'ok' / 'partial' /
 *   'skipped' / 'running' run is never filled again; filled orders also leave status 'pending', so neither a second
 *   call nor the nightly can fill them twice.
 * - Stale quotes, a holiday, missing opens or HTTP 429 after retries: the run is recorded as 'stale' / 'error', no order
 *   is touched, and it is retried (max 3 attempts, 5 minutes apart). If no attempt succeeds the nightly fills the
 *   orders from the daily bar exactly as before.
 * - LQUID_OPENFILL=off disables it (default on). Never sends an order anywhere: TRADING_MODE is paper.
 */
@Injectable()
export class OpenFillService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('OpenFill');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  /** overridable in tests */
  fetchChart: ChartFetch = yahooChart1m;
  spacingMs = SPACING_MS;

  constructor(
    private readonly paper: PaperService,
    @InjectModel('JobRun') private readonly runs: Model<any>,
    @Optional() private readonly queue?: JobQueueService,
  ) {
    if (TRADING_MODE !== 'paper') throw new Error('only paper trading is supported');
  }

  /** The timer is registered only when the job is enabled, outside tests, and in paper mode. */
  static shouldSchedule(env: Record<string, string | undefined> = process.env, mode: string = TRADING_MODE): boolean {
    return mode === 'paper' && openFillEnabled(env) && env.NODE_ENV !== 'test' && env.LQUID_SCHEDULER !== 'off';
  }

  onModuleInit() {
    // job type 'openfill' (docs/JOBS.md). A re-run after a restart uses the current time (the open is still the 09:30 bar)
    this.queue?.register<{ key: string; final: boolean }, any>('openfill', {
      handler: (p) => (etDate(Date.now()) === p.key ? this.run({ final: p.final }) : Promise.resolve({ status: 'skipped', key: p.key, note: 'session over before the re-run; the nightly fills from the daily bar' })),
      failedIf: (r) => (r?.status === 'error' ? r.error ?? 'error' : r?.status === 'busy' ? 'busy' : null),
      summarize: (r) => ({ status: r?.status, key: r?.key, runId: r?._id ? String(r._id) : undefined, filled: r?.summary?.fills?.filter?.((f: any) => f.action === 'fill').length }),
    });
    if (!OpenFillService.shouldSchedule()) return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.error(e.message)), TICK_MS);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  get busy() {
    return this.running;
  }

  /** Scheduler step: inside the window, not done today, under 3 attempts, 5 minutes after the last try. */
  async tick(now = new Date()) {
    if (this.running || !openFillEnabled()) return null;
    const key = openFillDue(now);
    if (!key) return null;
    if (await this.runs.findOne({ name: 'openfill', key, status: { $in: ['ok', 'partial', 'skipped', 'running'] } }).lean()) return null;
    const tries: any[] = await this.runs.find({ name: 'openfill', key, status: { $ne: 'interrupted' } }).sort({ startedAt: -1 }).lean();
    if (tries.length >= OPEN_FILL.maxAttempts) return null;
    const last = tries[0]?.startedAt;
    if (last && now.getTime() - new Date(last).getTime() < OPEN_FILL.retryGapMs) return null;
    const final = tries.length + 1 >= OPEN_FILL.maxAttempts;
    if (this.queue) return this.queue.enqueue('openfill', { key, final }, `openfill:${key}:${tries.length}`);
    return this.run({ now, final });
  }

  /**
   * One attempt for today's ET session (also the API's manual run and preview). Fetches outside the lock, then fills
   * under it. Returns the run summary (fills with strategy, ticker, qty, price; skips with reasons).
   */
  async run(opt: OpenFillRunOpts = {}): Promise<any> {
    const now = opt.now ?? new Date();
    const key = etDate(now.getTime());
    const dryRun = !!opt.dryRun;
    if (TRADING_MODE !== 'paper') return { status: 'refused', reason: 'only paper trading is supported' };
    if (!dryRun && !openFillEnabled()) return { status: 'disabled', reason: 'LQUID_OPENFILL=off' };
    if (this.running) return { status: 'busy' };
    if (!dryRun) {
      const done: any = await this.runs.findOne({ name: 'openfill', key, status: { $in: ['ok', 'partial', 'skipped', 'running'] } }).lean();
      if (done) return { status: 'already-run', key, previous: { status: done.status, finishedAt: done.finishedAt } };
    }
    this.running = true;
    const run: any = dryRun ? { name: 'openfill', key, status: 'running', startedAt: now, save: async () => run, toObject: () => ({ ...run, save: undefined, toObject: undefined }) } : await this.runs.create({ name: 'openfill', key, status: 'running', startedAt: now });
    const summary: any = { dryRun, final: !!opt.final };
    const attempt = async () => {
      const plan = await this.paper.openFillPlan(key);
      if (!('orders' in plan)) {
        run.status = 'skipped';
        summary.note = (plan as { reason: string }).reason;
        return;
      }
      summary.signalDate = plan.signalDate;
      const symbols = [...new Set(plan.orders.map((o: any) => o.symbol as string))].sort();
      const { opens, missing, rateLimited } = await this.fetchOpens(symbols, key, now);
      summary.opens = Object.fromEntries(opens);
      summary.missing = missing;
      summary.rateLimited = rateLimited;
      if (!opens.size || (missing.length && !opt.final && !dryRun)) {
        // nothing touched: retried on a later tick; the nightly stays the fallback
        run.status = rateLimited ? 'error' : 'stale';
        summary.note = `${missing.length} of ${symbols.length} opens missing (${rateLimited ? 'HTTP 429 after retries' : 'stale / holiday / not yet printed'}); orders left pending`;
        if (rateLimited) run.error = 'HTTP 429';
        return;
      }
      const res = await this.paper.fillOpenOrders(key, opens, { dryRun });
      Object.assign(summary, { result: res.ok ? 'ok' : res.reason, cashBefore: res.cashBefore, cashAfter: res.cashAfter, fills: res.fills, log: res.log });
      run.status = !res.ok ? 'skipped' : res.fills.some((f) => f.action === 'wait') ? 'partial' : 'ok';
      if (!res.ok) summary.note = res.reason;
    };
    try {
      await attempt();
    } catch (e) {
      run.status = 'error';
      run.error = (e as Error).message;
      this.log.error(`openfill ${key} failed: ${run.error}`);
    } finally {
      run.summary = summary;
      run.finishedAt = new Date();
      await run.save();
      this.running = false;
      if (!dryRun) this.log.log(`openfill ${key}: ${run.status}${summary.fills ? `; ${summary.fills.filter((f: any) => f.action === 'fill').length} filled` : ''}${summary.note ? `; ${summary.note}` : ''}`);
    }
    return run.toObject();
  }

  /** Read-only preview of what a run would fill now (same fetch and decisions, nothing written). */
  preview(now = new Date()) {
    return this.run({ now, dryRun: true, final: true });
  }

  /** First 1-minute bar at/after 09:30 ET per symbol (only the given symbols). Stops the batch on repeated 429s. */
  async fetchOpens(symbols: string[], d: string, now: Date) {
    const opens = new Map<string, number>();
    const missing: { symbol: string; reason: string }[] = [];
    let rateLimited = false;
    for (const s of symbols) {
      if (rateLimited) { missing.push({ symbol: s, reason: 'not fetched (HTTP 429)' }); continue; }
      let r: LiveOpen;
      try {
        r = parseFirstMinuteOpen(await this.fetchChart(s), d, now);
      } catch (e) {
        if (e instanceof RateLimited || (e as any)?.response?.status === 429) rateLimited = true;
        r = { ok: false, reason: rateLimited ? 'HTTP 429 after retries' : `fetch failed: ${(e as Error).message}` };
      }
      if (r.ok === true) opens.set(s, r.open);
      else missing.push({ symbol: s, reason: (r as { reason: string }).reason });
      if (this.spacingMs) await new Promise((res) => setTimeout(res, this.spacingMs));
    }
    return { opens, missing, rateLimited };
  }

  async recent() {
    return this.runs.find({ name: 'openfill' }).sort({ startedAt: -1 }).limit(10).lean();
  }
}

export { RateLimited as OpenFillRateLimited };
