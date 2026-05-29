import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { ThesisModule } from '../thesis/thesis.module';
import { PaperTradingModule } from '../paper-trading/paper-trading.module';
import { RealTradesModule } from '../real-trades/real-trades.module';

@Module({
  imports: [ThesisModule, PaperTradingModule, RealTradesModule],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
