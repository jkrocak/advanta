import { Controller, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AnalysisService } from './analysis.service';
import { PaperService } from './paper.service';
import { SchedulerService } from './scheduler.service';
import { LquidDataService } from './lquid-data.service';
import { ACTIVE_STRATEGY, FOCUS_SYMBOL, TRADING_MODE, UNIVERSE } from './lquid.config';

@Controller('lquid')
@UseGuards(JwtAuthGuard)
export class LquidController {
  constructor(
    private readonly analysis: AnalysisService,
    private readonly paper: PaperService,
    private readonly scheduler: SchedulerService,
    private readonly data: LquidDataService,
  ) {}

  @Get('status')
  async status() {
    const mkt = await this.analysis.market();
    return {
      mode: TRADING_MODE,
      liveTradingEnabled: false,
      dataSource: this.data.sourceName,
      alpacaConfigured: this.data.alpacaConfigured,
      market: mkt.summary,
      strategy: ACTIVE_STRATEGY,
      universeSize: UNIVERSE.length,
      focus: FOCUS_SYMBOL,
      jobs: await this.scheduler.recent(),
    };
  }

  @Get('stocks')
  async stocks() {
    return (await this.analysis.latestScan()) || this.analysis.scan();
  }

  @Get('stocks/:symbol')
  async stock(@Param('symbol') symbol: string) {
    const r = await this.analysis.analyze(symbol.toUpperCase());
    if (!r) throw new NotFoundException('no data for symbol (not in universe yet)');
    return r;
  }

  @Get('paper')
  paperSummary() {
    return this.paper.summary();
  }

  @Post('paper/resume')
  resume() {
    return this.paper.resume();
  }

  @Post('jobs/daily')
  runDaily() {
    return this.scheduler.runDaily();
  }
}
