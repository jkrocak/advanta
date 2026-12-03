import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DailyBarsSchema, EquitySnapshotSchema, JobRunSchema, LedgerSchema, PaperAccountSchema, PaperOrderSchema, PaperPositionSchema, ScanSchema } from './lquid.schemas';
import { LquidDataService } from './lquid-data.service';
import { AnalysisService } from './analysis.service';
import { PaperService } from './paper.service';
import { SchedulerService } from './scheduler.service';
import { LquidController } from './lquid.controller';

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
    ]),
  ],
  providers: [LquidDataService, AnalysisService, PaperService, SchedulerService],
  controllers: [LquidController],
})
export class LquidModule {}
