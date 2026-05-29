import { Injectable } from '@nestjs/common';
import { BinanceService } from './binance.service';
import { OHLCV, TickerData } from './market-data.types';

@Injectable()
export class MarketDataService {
  constructor(private binanceService: BinanceService) {}

  async getCandles(symbol: string, interval: string, limit = 500, startTime?: number, endTime?: number): Promise<OHLCV[]> {
    return this.binanceService.getKlines(symbol, interval, limit, startTime, endTime);
  }

  async getTicker(symbol: string): Promise<TickerData> {
    return this.binanceService.getTicker(symbol);
  }

  async searchSymbols(search?: string): Promise<string[]> {
    const symbols = await this.binanceService.getUsdtSymbols();
    if (!search) return symbols.slice(0, 100);
    return symbols.filter(s => s.toLowerCase().includes(search.toLowerCase())).slice(0, 50);
  }
}
