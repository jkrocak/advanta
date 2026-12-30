import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LabCandidateSchema, LabRunSchema, LabTradeSchema } from './lab/lab.schemas';
import { LabService } from './lab/lab.service';
import { LabController } from './lab/lab.controller';
import { DailyBarsSchema, EquitySnapshotSchema, JobRunSchema, LedgerSchema, PaperAccountSchema, PaperOrderSchema, PaperPositionSchema, ScanSchema, EarningsSchema, NewsSchema, CompanySchema, NewsStatusSchema, PhaseStateSchema, PhaseBlockSchema, IntradayBarsSchema, ProvisionalSignalSchema, NewsSentimentSchema, SkepticVerdictSchema, SettingSchema, SessionDaySchema, StrategyWeightsSchema, IntradayShadowSchema, AlabChannelLogSchema, MarketNewsSchema, MarketNewsFeedSchema, NewsBreakdownSchema } from './lquid.schemas';
import { LquidDataService } from './lquid-data.service';
import { AnalysisService } from './analysis.service';
import { PaperService } from './paper.service';
import { SchedulerService } from './scheduler.service';
import { LquidController } from './lquid.controller';
import { HealthController } from './health.controller';
import { EarningsService } from './earnings.service';
import { NewsService } from './news.service';
import { SentimentService } from './sentiment.service';
import { MarketNewsService } from './market-news.service';
import { NewsBreakdownService } from './news-breakdown.service';
import { PhaseService } from './phase.service';
import { IntradayService } from './intraday.service';
import { ProvisionalService } from './provisional.service';
import { OpenFillService } from './openfill.service';
import { MarkRefreshService } from './markrefresh.service';
import { JobSchema } from './jobs/job.schema';
import { MarketJournalSchema } from './journal/journal.schema';
import { JournalService } from './journal/journal.service';
import { JournalController } from './journal/journal.controller';
import { HalvingSchema } from './journal/halving.schema';
import { HalvingService } from './journal/halving.service';
import { HalvingController } from './journal/halving.controller';
import { CryptoHoldingSchema, CryptoMetaSchema } from './crypto/crypto.schema';
import { CryptoService } from './crypto/crypto.service';
import { CryptoController } from './crypto/crypto.controller';
import { CryptoSeed } from './crypto/crypto.seed';
import { JobQueueService } from './jobs/job-queue.service';
import { SkepticService } from './skeptic.service';
import { SkepticController } from './skeptic.controller';
import { VariantsService } from './variants.service';
import { VariantsController } from './variants.controller';
import { SkippedBuysService } from './skipped-buys.service';
import { SkippedBuysController } from './skipped-buys.controller';
import { PatternsController } from './patterns.controller';
import { IntradayTriggerService } from './intraday-trigger.service';
import { Hi52IntradayService } from './hi52-intraday.service';
import { Hi52IntradayController } from './hi52-intraday.controller';
import { SessionService } from './session.service';
import { SessionController } from './session.controller';
import { WeightingService } from './weighting.service';
import { WeightingController } from './weighting.controller';
import { StrategyTierSchema, TierLogSchema, BenchTradeSchema, BenchStateSchema, LifecycleReportSchema } from './lquid.schemas';
import { TierService } from './tiers.service';
import { BenchService } from './bench.service';
import { LifecycleService } from './lifecycle.service';
import { LifecycleController } from './lifecycle.controller';
import { LiquidityReadSchema } from './lquid.schemas';
import { LiquidityService } from './liquidity.service';
import { LiquidityController } from './liquidity.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'DailyBars', schema: DailyBarsSchema },
      { name: 'LabCandidate', schema: LabCandidateSchema },
      { name: 'LabTrade', schema: LabTradeSchema },
      { name: 'LabRun', schema: LabRunSchema },
      { name: 'JobRun', schema: JobRunSchema },
      { name: 'Job', schema: JobSchema },
      { name: 'MarketJournal', schema: MarketJournalSchema },
      { name: 'Halving', schema: HalvingSchema },
      { name: 'CryptoHolding', schema: CryptoHoldingSchema },
      { name: 'CryptoMeta', schema: CryptoMetaSchema },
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
      { name: 'NewsSentiment', schema: NewsSentimentSchema },
      { name: 'MarketNews', schema: MarketNewsSchema },
      { name: 'MarketNewsFeed', schema: MarketNewsFeedSchema },
      { name: 'NewsBreakdown', schema: NewsBreakdownSchema },
      { name: 'PhaseState', schema: PhaseStateSchema },
      { name: 'PhaseBlock', schema: PhaseBlockSchema },
      { name: 'IntradayBars', schema: IntradayBarsSchema },
      { name: 'ProvisionalSignal', schema: ProvisionalSignalSchema },
      { name: 'SkepticVerdict', schema: SkepticVerdictSchema },
      { name: 'Setting', schema: SettingSchema },
      { name: 'LiquidityRead', schema: LiquidityReadSchema },
      { name: 'IntradayShadow', schema: IntradayShadowSchema },
      { name: 'SessionDay', schema: SessionDaySchema },
      { name: 'AlabChannelLog', schema: AlabChannelLogSchema },
      { name: 'StrategyWeights', schema: StrategyWeightsSchema },
      { name: 'StrategyTier', schema: StrategyTierSchema },
      { name: 'TierLog', schema: TierLogSchema },
      { name: 'BenchTrade', schema: BenchTradeSchema },
      { name: 'BenchState', schema: BenchStateSchema },
      { name: 'LifecycleReport', schema: LifecycleReportSchema },
    ]),
  ],
  providers: [JobQueueService, TierService, WeightingService, SkepticService, LiquidityService, VariantsService, SkippedBuysService, SessionService, LquidDataService, EarningsService, NewsService, AnalysisService, PhaseService, PaperService, SchedulerService, BenchService, LifecycleService, IntradayService, IntradayTriggerService, Hi52IntradayService, ProvisionalService, SentimentService, MarketNewsService, NewsBreakdownService, OpenFillService, MarkRefreshService, LabService, JournalService, HalvingService, CryptoService, CryptoSeed],
  controllers: [LquidController, HealthController, LabController, JournalController, HalvingController, CryptoController, SkepticController, LiquidityController, VariantsController, SkippedBuysController, PatternsController, Hi52IntradayController, SessionController, WeightingController, LifecycleController],
})
export class LquidModule {}
