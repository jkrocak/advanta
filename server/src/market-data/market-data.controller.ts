import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { MarketDataService } from './market-data.service';

@Controller('market')
@UseGuards(JwtAuthGuard)
export class MarketDataController {
  constructor(private readonly marketDataService: MarketDataService) {}

  @Get('candles')
  getCandles(
    @Query('symbol') symbol: string,
    @Query('interval') interval: string,
    @Query('limit') limit?: string,
    @Query('startTime') startTime?: string,
    @Query('endTime') endTime?: string,
  ) {
    return this.marketDataService.getCandles(
      symbol || 'BTCUSDT',
      interval || '1h',
      limit ? parseInt(limit) : 500,
      startTime ? parseInt(startTime) : undefined,
      endTime ? parseInt(endTime) : undefined,
    );
  }

  @Get('ticker')
  getTicker(@Query('symbol') symbol: string) {
    return this.marketDataService.getTicker(symbol || 'BTCUSDT');
  }

  @Get('symbols')
  getSymbols(@Query('search') search?: string) {
    return this.marketDataService.searchSymbols(search);
  }
}
