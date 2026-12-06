import { Controller, Get } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { healthExpectedSession } from './market-time';
import { MARKET_SYMBOL, TRADING_MODE } from './lquid.config';
import { transactionsSupported } from './jobs/atomic';

/** A job still marked running counts as ok until it has run this long (health/display only). */
export const INTRADAY_RUNNING_LIMIT_MS = 20 * 60e3;
export const DAILY_RUNNING_LIMIT_MS = 60 * 60e3;

/** ok, or still running inside its time limit. */
export function jobOk(run: any, limitMs: number, now = Date.now()): boolean {
  if (!run) return false;
  if (run.status === 'ok') return true;
  return run.status === 'running' && !!run.startedAt && now - new Date(run.startedAt).getTime() <= limitMs;
}

/**
 * Minimal health check for monitoring (no auth; the site gate still applies from outside).
 * Exposes no account values, only freshness and job status.
 */
@Controller('lquid/health')
export class HealthController {
  constructor(
    private readonly data: LquidDataService,
    @InjectModel('JobRun') private readonly runs: Model<any>,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('Job') private readonly jobs: Model<any>,
  ) {}

  @Get()
  async health() {
    const started = Date.now();
    const expected = healthExpectedSession();
    const checks: Record<string, { ok: boolean; detail: string }> = {};
    try {
      const spy = await this.data.meta(MARKET_SYMBOL);
      checks.marketData = { ok: !!spy?.lastDate && spy.lastDate >= expected, detail: `SPY last bar ${spy?.lastDate ?? 'none'}, expected ${expected}` };
    } catch (e) {
      checks.marketData = { ok: false, detail: `error: ${(e as Error).message}` };
    }
    try {
      const last: any = await this.runs.findOne({ name: 'daily' }).sort({ startedAt: -1 }).lean();
      const okRun: any = await this.runs.findOne({ name: 'daily', status: 'ok', key: { $gte: expected } }).lean();
      checks.dailyJob = { ok: !!okRun || (last?.status === 'running' && jobOk(last, DAILY_RUNNING_LIMIT_MS)), detail: last ? `${last.key} ${last.status}${last.error ? `: ${last.error}` : ''} (finished ${last.finishedAt ? new Date(last.finishedAt).toISOString() : 'not yet'})` : 'never ran' };
      const intraday: any = await this.runs.findOne({ name: 'intraday' }).sort({ startedAt: -1 }).lean();
      if (intraday) checks.intradayJob = { ok: jobOk(intraday, INTRADAY_RUNNING_LIMIT_MS), detail: `${intraday.key} ${intraday.status}${intraday.error ? `: ${intraday.error}` : ''}` };
      const accts = await this.accounts.find({ archived: { $ne: true } }, { name: 1, paused: 1, lastProcessedDate: 1 }).lean<any[]>();
      const behind = accts.filter((a) => a.lastProcessedDate && a.lastProcessedDate < expected);
      checks.paperAccounts = { ok: behind.length === 0, detail: `${accts.length} accounts; ${accts.filter((a) => a.paused).length} paused; ${behind.length} behind ${expected}${behind.length ? ` (${behind.map((a) => a.name).join(', ')})` : ''}` };
    } catch (e) {
      checks.database = { ok: false, detail: `error: ${(e as Error).message}` };
    }
    let jobs: any = null;
    try {
      // job queue (docs/JOBS.md): counts only; `transactions` says whether job writes are all-or-nothing (lq's restart guard reads it)
      const c = await this.jobs.aggregate([{ $match: { status: { $in: ['queued', 'running'] }, type: { $ne: 'boot_check' } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]); // boot_check = the queue's own self-test, not trading work
      const n = Object.fromEntries(c.map((x: any) => [x._id, x.n]));
      jobs = { transactions: await transactionsSupported(this.jobs.db as any), queued: n.queued ?? 0, running: n.running ?? 0, pid: process.pid };
    } catch (e) {
      jobs = { error: (e as Error).message };
    }
    return { ok: Object.values(checks).every((c) => c.ok), mode: TRADING_MODE, jobs, at: new Date().toISOString(), expectedSession: expected, checks, ms: Date.now() - started };
  }
}
