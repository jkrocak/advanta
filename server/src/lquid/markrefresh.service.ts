import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { isLastTick, isTickTime, MARK_REFRESH, markDecision, markRefreshEnabled, nextTickAt, refreshSymbols } from './core/mark-refresh';
import { parseSpark, Quote } from './core/provisional';
import { PORTFOLIO_ACCOUNT } from './core/portfolio';
import { CONTROL_IDS } from './paper.service';
import { IntradayService } from './intraday.service';
import { SchedulerService } from './scheduler.service';
import { OpenFillService } from './openfill.service';
import { TRADING_MODE } from './lquid.config';

class RateLimited extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One batched Yahoo v7 spark call (the provisional watcher's quote path); a 429 is retried at most once. */
export async function sparkOnce(symbols: string[], retryGapMs: number = MARK_REFRESH.retryGapMs): Promise<Quote[]> {
  const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=1d&interval=1d`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await axios.get(url, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
      return parseSpark(res.data);
    } catch (e: any) {
      if (e?.response?.status !== 429) throw e;
      if (attempt >= 1) throw new RateLimited('HTTP 429');
      await sleep(retryGapMs);
    }
  }
}

export type TickResult = { status: 'ok'; symbols: number; written: number; skipped: Record<string, number> } | { status: 'skipped'; reason: string };

/**
 * Mark-only refresh of open positions, every 5 minutes on the ET wall-clock grid, 09:30..16:00 ET inclusive, weekdays.
 * Covers the portfolio account and the random-control shadow accounts. One batched quote call per tick; writes only
 * mark / markAt / markAtTs with updateOne. No stops, entries, fills, ladder, cash, ledger, drawdown or job-run records.
 * Skips a tick while the nightly job, the hourly pass or the morning open-fill runs, or while its own previous run is
 * still going. Paper only.
 */
@Injectable()
export class MarkRefreshService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('MarkRefresh');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;
  /** overridable in tests */
  fetchQuotes: (symbols: string[]) => Promise<Quote[]> = (s) => sparkOnce(s);
  clock: () => number = () => Date.now();
  setTimer: (fn: () => void, ms: number) => any = (fn, ms) => setTimeout(fn, ms);
  /** the slot the pending timer is armed for (tests / debugging) */
  nextAt: number | null = null;

  constructor(
    private readonly intraday: IntradayService,
    private readonly scheduler: SchedulerService,
    private readonly openfill: OpenFillService,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
  ) {}

  static shouldSchedule(env: Record<string, string | undefined> = process.env, mode: string = TRADING_MODE): boolean {
    return mode === 'paper' && markRefreshEnabled(env);
  }

  onModuleInit() {
    if (!MarkRefreshService.shouldSchedule()) return;
    this.arm(this.clock());
  }
  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  get busy() {
    return this.running;
  }

  /** Arm one timer for the next grid slot after `from` (always computed from the clock, never from a run's end). */
  arm(from: number) {
    if (this.stopped) return;
    const at = nextTickAt(from);
    this.nextAt = at;
    this.timer = this.setTimer(() => void this.fire(at), Math.max(0, at - this.clock()));
  }

  /**
   * A timer fired for slot `at`: re-arm first (from the clock, so a slow run never shifts later slots), then run the
   * tick. A timer that fires early waits for its slot; one that fires very late (sleep / suspend) is skipped.
   */
  async fire(at: number): Promise<TickResult> {
    const now = this.clock();
    if (now < at - 1000) { this.arm(at - 1); return { status: 'skipped', reason: 'early' }; }
    this.arm(Math.max(now, at));
    if (now - at > MARK_REFRESH.lateMs) return { status: 'skipped', reason: 'late' };
    try {
      return await this.tick(at);
    } catch (e: any) {
      this.log.error(`tick ${new Date(at).toISOString()}: ${e.message}`);
      return { status: 'skipped', reason: 'error' };
    }
  }

  /** Open positions shown on In Trades: the portfolio's and the random controls'. */
  openPositions() {
    return this.positions.find({ account: { $in: [PORTFOLIO_ACCOUNT, ...CONTROL_IDS] }, status: 'open' }).lean<any[]>();
  }

  private otherJob(): string | null {
    if (this.scheduler?.busy) return 'nightly running';
    if (this.intraday?.busy) return 'hourly pass running';
    if (this.openfill?.busy) return 'open-fill running';
    return null;
  }

  /** One refresh for slot `at` (a 5-minute grid instant). */
  async tick(at: number): Promise<TickResult> {
    const done = (r: TickResult) => {
      const msg = `tick ${new Date(at).toISOString()}: ${JSON.stringify(r)}`;
      if (isLastTick(at) && r.status === 'ok') this.log.log(`last tick of the day ${msg}`);
      else this.log.debug(msg);
      return r;
    };
    if (TRADING_MODE !== 'paper') return { status: 'skipped', reason: 'not paper' };
    if (!isTickTime(at)) return done({ status: 'skipped', reason: 'outside hours' });
    if (this.running) return done({ status: 'skipped', reason: 'overlap' });
    const other = this.otherJob();
    if (other) return done({ status: 'skipped', reason: other });
    this.running = true;
    try {
      const open = await this.openPositions();
      if (!open.length) return done({ status: 'skipped', reason: 'no open positions' });
      const symbols = refreshSymbols(open);
      let quotes: Quote[];
      try {
        quotes = await this.fetchQuotes(symbols);
      } catch (e: any) {
        return done({ status: 'skipped', reason: e instanceof RateLimited || e?.response?.status === 429 ? 'rate-limited' : `quote error: ${e.message}` });
      }
      // the hourly pass / nightly may have started while the quotes were in flight
      const late = this.otherJob();
      if (late) return done({ status: 'skipped', reason: late });
      const bySym = new Map(quotes.map((x) => [x.symbol.toUpperCase(), x]));
      const now = this.clock();
      let written = 0;
      const skipped: Record<string, number> = {};
      for (const p of open) {
        const d = markDecision(p, bySym.get(String(p.symbol).toUpperCase()), now);
        if ('reason' in d) { skipped[d.reason] = (skipped[d.reason] ?? 0) + 1; continue; }
        await this.positions.updateOne({ _id: p._id, status: 'open' }, { $set: { mark: d.set.mark, markAt: d.set.markAt, markAtTs: d.set.markAtTs } });
        written++;
      }
      return done({ status: 'ok', symbols: symbols.length, written, skipped });
    } finally {
      this.running = false;
    }
  }
}

export { RateLimited as MarkRefreshRateLimited };
