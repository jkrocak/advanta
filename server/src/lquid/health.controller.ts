import { Controller, Get } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { lastCompletedSessionDate } from './market-time';
import { MARKET_SYMBOL, TRADING_MODE } from './lquid.config';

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
  ) {}

  @Get()
  async health() {
    const started = Date.now();
    const expected = lastCompletedSessionDate();
    const checks: Record<string, { ok: boolean; detail: string }> = {};
    try {
      const spy = await this.data.meta(MARKET_SYMBOL);
      checks.marketData = { ok: spy?.lastDate === expected, detail: `SPY last bar ${spy?.lastDate ?? 'none'}, expected ${expected}` };
    } catch (e) {
      checks.marketData = { ok: false, detail: `error: ${(e as Error).message}` };
    }
    try {
      const last: any = await this.runs.findOne({ name: 'daily' }).sort({ startedAt: -1 }).lean();
      checks.dailyJob = { ok: !!last && last.status === 'ok' && last.key === expected, detail: last ? `${last.key} ${last.status}${last.error ? `: ${last.error}` : ''} (finished ${last.finishedAt ? new Date(last.finishedAt).toISOString() : 'not yet'})` : 'never ran' };
      const intraday: any = await this.runs.findOne({ name: 'intraday' }).sort({ startedAt: -1 }).lean();
      if (intraday) checks.intradayJob = { ok: intraday.status === 'ok', detail: `${intraday.key} ${intraday.status}${intraday.error ? `: ${intraday.error}` : ''}` };
      const accts = await this.accounts.find({ archived: { $ne: true } }, { name: 1, paused: 1, lastProcessedDate: 1 }).lean<any[]>();
      const behind = accts.filter((a) => a.lastProcessedDate && a.lastProcessedDate < expected);
      checks.paperAccounts = { ok: behind.length === 0, detail: `${accts.length} accounts; ${accts.filter((a) => a.paused).length} paused; ${behind.length} behind ${expected}${behind.length ? ` (${behind.map((a) => a.name).join(', ')})` : ''}` };
    } catch (e) {
      checks.database = { ok: false, detail: `error: ${(e as Error).message}` };
    }
    return { ok: Object.values(checks).every((c) => c.ok), mode: TRADING_MODE, at: new Date().toISOString(), expectedSession: expected, checks, ms: Date.now() - started };
  }
}
