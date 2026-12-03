import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DailyBarsSchema, EquitySnapshotSchema, JobRunSchema, LedgerSchema, PaperAccountSchema, PaperOrderSchema, PaperPositionSchema, ScanSchema, EarningsSchema, NewsSchema, CompanySchema, NewsStatusSchema, PhaseStateSchema, PhaseBlockSchema, IntradayBarsSchema } from './lquid.schemas';
import { LquidDataService } from './lquid-data.service';
import { AnalysisService } from './analysis.service';
import { PaperService } from './paper.service';
import { SchedulerService } from './scheduler.service';
import { LquidController } from './lquid.controller';
import { HealthController } from './health.controller';
import { EarningsService } from './earnings.service';
import { NewsService } from './news.service';
import { PhaseService } from './phase.service';
import { IntradayService } from './intraday.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'DailyBars', schema: DailyBarsSchema },
      { name: 'JobRun', schema: JobRunSchema },
      { name: 'PaperAccount', schema: PaperAccountSchema },
      { name: 'PaperPosition', schema: PaperPositionSchema },
      { name: 'PaperOrder', schema: PaperOrderSchema },
      { name: 'Ledger', schema: LedgerSchema },
      { name: 'EquitySnapshot', schema: EquitySnapshotSchema },
      { name: 'Scan', schema: ScanSchema },
      { name: 'Earnings', schema: EarningsSchema },
      { name: 'News', schema: NewsSchema },
      { name: 'Company', schema: CompanySchema },
      { name: 'NewsStatus', schema: NewsStatusSchema },
      { name: 'PhaseState', schema: PhaseStateSchema },
      { name: 'PhaseBlock', schema: PhaseBlockSchema },
      { name: 'IntradayBars', schema: IntradayBarsSchema },
    ]),
  ],
  providers: [LquidDataService, EarningsService, NewsService, AnalysisService, PhaseService, PaperService, SchedulerService, IntradayService],
  controllers: [LquidController, HealthController],
})
export class LquidModule {}
