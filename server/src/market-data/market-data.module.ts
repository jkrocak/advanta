import { Module, forwardRef } from '@nestjs/common';
import { BinanceService } from './binance.service';
import { BinanceWsService } from './binance-ws.service';
import { MarketDataService } from './market-data.service';
import { MarketDataController } from './market-data.controller';
import { MarketDataGateway } from './market-data.gateway';
import { IndicatorsModule } from '../indicators/indicators.module';
import { AlertsModule } from '../alerts/alerts.module';

@Module({
  imports: [IndicatorsModule, forwardRef(() => AlertsModule)],
  providers: [BinanceService, BinanceWsService, MarketDataService, MarketDataGateway],
  controllers: [MarketDataController],
  exports: [MarketDataService, BinanceService, BinanceWsService],
})
export class MarketDataModule {}
