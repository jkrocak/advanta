import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';
import axios from 'axios';
import { OHLCV, TickerData } from './market-data.types';

// TTLs in seconds
const TTL_KLINES = 300;    // 5 min for completed candles
const TTL_TICKER = 30;     // 30 sec for ticker
const TTL_SYMBOLS = 86400; // 24 hours for exchange info

@Injectable()
export class BinanceService {
  private readonly logger = new Logger(BinanceService.name);
  private readonly baseUrl: string;

  constructor(
    private configService: ConfigService,
    @InjectRedis() private readonly redis: Redis,
  ) {
    this.baseUrl = this.configService.get('BINANCE_BASE_URL') || 'https://api.binance.us';
    // Suppress unhandled connection errors — graceful fallback handled per-command
    this.redis.on('error', () => {});
  }

  private async cacheGet(key: string): Promise<string | null> {
    try {
      return await this.redis.get(key);
    } catch {
      return null;
    }
  }

  private async cacheSet(key: string, ttl: number, value: string): Promise<void> {
    try {
      await this.redis.setex(key, ttl, value);
    } catch {
      // Redis unavailable — continue without caching
    }
  }

  async getKlines(
    symbol: string,
    interval: string,
    limit = 500,
    startTime?: number,
    endTime?: number,
  ): Promise<OHLCV[]> {
    const cacheKey = `klines:${symbol.toUpperCase()}:${interval}:${limit}:${startTime ?? ''}:${endTime ?? ''}`;

    const cached = await this.cacheGet(cacheKey);
    if (cached) return JSON.parse(cached);

    const params: any = { symbol: symbol.toUpperCase(), interval, limit };
    if (startTime) params.startTime = startTime;
    if (endTime) params.endTime = endTime;

    try {
      const response = await axios.get(`${this.baseUrl}/api/v3/klines`, { params });
      const candles: OHLCV[] = response.data.map((k: any[]) => ({
        time: Math.floor(k[0] / 1000),
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      }));
      await this.cacheSet(cacheKey, TTL_KLINES, JSON.stringify(candles));
      return candles;
    } catch (error) {
      this.logger.error(`Failed to fetch klines for ${symbol}/${interval}`, error.message);
      throw error;
    }
  }

  async getTicker(symbol: string): Promise<TickerData> {
    const cacheKey = `ticker:${symbol.toUpperCase()}`;

    const cached = await this.cacheGet(cacheKey);
    if (cached) return JSON.parse(cached);

    const response = await axios.get(`${this.baseUrl}/api/v3/ticker/24hr`, {
      params: { symbol: symbol.toUpperCase() },
    });
    const d = response.data;
    const ticker: TickerData = {
      symbol: d.symbol,
      price: parseFloat(d.lastPrice),
      change24h: parseFloat(d.priceChange),
      changePercent24h: parseFloat(d.priceChangePercent),
      volume24h: parseFloat(d.volume),
      high24h: parseFloat(d.highPrice),
      low24h: parseFloat(d.lowPrice),
    };
    await this.cacheSet(cacheKey, TTL_TICKER, JSON.stringify(ticker));
    return ticker;
  }

  async getUsdtSymbols(): Promise<string[]> {
    const cacheKey = 'symbols:usdt';

    const cached = await this.cacheGet(cacheKey);
    if (cached) return JSON.parse(cached);

    const response = await axios.get(`${this.baseUrl}/api/v3/exchangeInfo`);
    const symbols: string[] = response.data.symbols
      .filter((s: any) => s.quoteAsset === 'USDT' && s.status === 'TRADING')
      .map((s: any) => s.symbol);

    await this.cacheSet(cacheKey, TTL_SYMBOLS, JSON.stringify(symbols));
    return symbols;
  }

  async invalidateKlineCache(symbol: string, interval: string): Promise<void> {
    try {
      const pattern = `klines:${symbol.toUpperCase()}:${interval}:*`;
      const keys = await this.redis.keys(pattern);
      if (keys.length) await this.redis.del(...keys);
    } catch {
      // Redis unavailable — nothing to invalidate
    }
  }
}
