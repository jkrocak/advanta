import { Controller, Get, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { healthExpectedSession, sessionOf } from './market-time';
import { MARKET_SYMBOL, TRADING_MODE } from './lquid.config';
import { transactionsSupported } from './jobs/atomic';
import { SkepticService } from './skeptic.service';
import { SKEPTIC_RULES } from './core/skeptic';
import { ctParts, isWeekdayCt } from './core/session';

/** A job still marked running counts as ok until it has run this long (health/display only). */
export const INTRADAY_RUNNING_LIMIT_MS = 20 * 60e3;
export const DAILY_RUNNING_LIMIT_MS = 60 * 60e3;

/** ok, or still running inside its time limit. */
export function jobOk(run: any, limitMs: number, now = Date.now()): boolean {
  if (!run) return false;
  if (run.status === 'ok') return true;
  return run.status === 'running' && !!run.startedAt && now - new Date(run.startedAt).getTime() <= limitMs;
}

/** Cache for the info block (one unindexed news lookup); health is polled by lq and monitors. */
export const INFO_TTL_MS = 60e3;

/**
 * News feed heartbeat as the skeptic sees it (docs/SKEPTIC.md "No news evidence"): the newest stored story anywhere.
 * stale = older than SKEPTIC_RULES.staleFeedHours, which would trim every buy at the open to x0.75. Info only, never part of `ok`.
 */
export function feedInfo(newest: Date | string | null | undefined, now = Date.now(), staleHours: number = SKEPTIC_RULES.staleFeedHours) {
  const t = newest ? new Date(newest).getTime() : NaN;
  if (!isFinite(t)) return { newestFetchedAt: null, ageHours: null, staleHours, stale: true };
  const ageHours = Math.round((Math.max(0, now - t) / 3600e3) * 10) / 10;
  return { newestFetchedAt: new Date(t).toISOString(), ageHours, staleHours, stale: ageHours > staleHours };
}

/** A session_model read older than this inside its weekday window (after a 20-minute grace from 08:30 CT) is stale. */
export const SESSION_STALE_MIN = 20;

/**
 * session_model@1.0.0 heartbeat (docs/SESSION-MODEL.md): the service reads ES=F / NQ=F every 5 minutes on weekdays from
 * 08:30 to 15:10 CT and stamps `readAt` on today's lq_session_days rows. stale = inside the window (from 08:50 CT) with no
 * read today or the newest read older than SESSION_STALE_MIN. `off` mirrors the LQUID_SESSION / LQUID_SCHEDULER switches.
 * Info only, never part of `ok`.
 */
export function sessionInfo(rows: { symbol?: string; date?: string; status?: string; readAt?: Date | string | null }[] | null | undefined, now = Date.now(), off = false) {
  const P = ctParts(now);
  const mins = P.hour * 60 + P.minute;
  const weekday = isWeekdayCt(P.date);
  const inWindow = weekday && mins >= 8 * 60 + 30 && mins <= 15 * 60 + 10;
  const today = (rows || []).filter((r) => r && r.date === P.date);
  const times = today.map((r) => (r.readAt ? new Date(r.readAt).getTime() : NaN)).filter((t) => isFinite(t));
  const last = times.length ? Math.max(...times) : null;
  const ageMin = last == null ? null : Math.round(Math.max(0, now - last) / 60e3);
  const graceOver = weekday && mins >= 8 * 60 + 50 && mins <= 15 * 60 + 10;
  const stale = !off && graceOver && (ageMin == null || ageMin > SESSION_STALE_MIN);
  const reads = Object.fromEntries(today.filter((r) => r.symbol).map((r) => [r.symbol as string, r.status ?? 'unknown']));
  return { off, inWindow, date: P.date, lastReadAt: last == null ? null : new Date(last).toISOString(), ageMin, staleMin: SESSION_STALE_MIN, stale, reads };
}

/**
 * The API process itself (info only, never part of `ok`): pid, when it started and minutes up. Lets `lq check` and the
 * 4-hour reviews see a restart that did not come from an `lq` deploy (for example a pm2 daemon restart), which the job
 * queue would recover silently (docs/JOBS.md).
 */
export function processInfo(uptimeSec: number = process.uptime(), now = Date.now(), pid = process.pid) {
  const up = Math.max(0, Number.isFinite(uptimeSec) ? uptimeSec : 0);
  return { pid, startedAt: new Date(Math.round(now - up * 1000)).toISOString(), uptimeMin: Math.floor(up / 60) };
}

/**
 * Minimal health check for monitoring (no auth; the site gate still applies from outside).
 * Exposes no account values, only freshness and job status. `info` (skeptic mode, news feed age, session_model heartbeat, API process start) is context for checks, not part of `ok`.
 */
@Controller('lquid/health')
export class HealthController {
  constructor(
    private readonly data: LquidDataService,
    @InjectModel('JobRun') private readonly runs: Model<any>,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('Job') private readonly jobs: Model<any>,
    @InjectModel('News') private readonly news: Model<any>,
    @Inject(SkepticService) private readonly skeptic: Pick<SkepticService, 'mode'>,
    @InjectModel('SessionDay') private readonly sessionDays: Model<any>,
  ) {}

  private infoCache: { at: number; value: any } | null = null;

  /** Read-only context for checks (skeptic mode, news feed age). Not part of `ok`; errors are reported, never thrown. */
  private async info() {
    if (this.infoCache && Date.now() - this.infoCache.at < INFO_TTL_MS) return this.infoCache.value;
    const value: any = {};
    try { value.skeptic = await this.skeptic.mode(); } catch (e) { value.skeptic = { error: (e as Error).message }; }
    try {
      const row: any = await this.news.findOne({}, { fetchedAt: 1 }).sort({ fetchedAt: -1 }).lean();
      value.newsFeed = feedInfo(row?.fetchedAt);
    } catch (e) { value.newsFeed = { error: (e as Error).message }; }
    try {
      const date = ctParts(Date.now()).date;
      const rows = await this.sessionDays.find({ date }, { symbol: 1, date: 1, status: 1, readAt: 1 }).lean<any[]>();
      value.sessionModel = sessionInfo(rows, Date.now(), process.env.LQUID_SESSION === 'off' || process.env.LQUID_SCHEDULER === 'off');
    } catch (e) { value.sessionModel = { error: (e as Error).message }; }
    this.infoCache = { at: Date.now(), value };
    return value;
  }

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
    return { ok: Object.values(checks).every((c) => c.ok), mode: TRADING_MODE, session: sessionOf(), jobs, info: { ...(await this.info()), process: processInfo() }, at: new Date().toISOString(), expectedSession: expected, checks, ms: Date.now() - started };
  }
}
