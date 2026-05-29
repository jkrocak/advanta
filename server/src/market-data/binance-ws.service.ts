import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as WebSocket from 'ws';
import { OHLCV } from './market-data.types';

export interface KlineUpdate {
  symbol: string;
  interval: string;
  candle: OHLCV;
  isClosed: boolean;
}

type KlineHandler = (update: KlineUpdate) => void;

@Injectable()
export class BinanceWsService implements OnModuleDestroy {
  private readonly logger = new Logger(BinanceWsService.name);
  private readonly wsBaseUrl: string;
  private streams = new Map<string, WebSocket>();
  private handlers = new Map<string, Set<KlineHandler>>();
  private reconnectTimers = new Map<string, NodeJS.Timeout>();

  constructor(private configService: ConfigService) {
    this.wsBaseUrl = this.configService.get('BINANCE_WS_URL') || 'wss://stream.binance.com:9443';
  }

  subscribe(symbol: string, interval: string, handler: KlineHandler): void {
    const key = `${symbol.toLowerCase()}@kline_${interval}`;
    if (!this.handlers.has(key)) this.handlers.set(key, new Set());
    this.handlers.get(key).add(handler);
    if (!this.streams.has(key)) this.openStream(key, symbol, interval);
  }

  unsubscribe(symbol: string, interval: string, handler: KlineHandler): void {
    const key = `${symbol.toLowerCase()}@kline_${interval}`;
    const set = this.handlers.get(key);
    if (set) {
      set.delete(handler);
      if (set.size === 0) {
        this.closeStream(key);
        this.handlers.delete(key);
      }
    }
  }

  private openStream(key: string, symbol: string, interval: string): void {
    const url = `${this.wsBaseUrl}/ws/${key}`;
    const ws = new WebSocket(url);

    ws.on('open', () => this.logger.log(`Binance WS connected: ${key}`));

    ws.on('message', (data: WebSocket.RawData) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.e === 'kline') {
          const k = msg.k;
          const update: KlineUpdate = {
            symbol: symbol.toUpperCase(),
            interval,
            candle: {
              time: Math.floor(k.t / 1000),
              open: parseFloat(k.o),
              high: parseFloat(k.h),
              low: parseFloat(k.l),
              close: parseFloat(k.c),
              volume: parseFloat(k.v),
            },
            isClosed: k.x,
          };
          this.handlers.get(key)?.forEach(h => h(update));
        }
      } catch (e) {
        this.logger.error(`WS parse error for ${key}`, e.message);
      }
    });

    ws.on('close', () => {
      this.logger.warn(`Binance WS closed: ${key}. Reconnecting in 5s...`);
      this.streams.delete(key);
      const timer = setTimeout(() => {
        if (this.handlers.has(key) && this.handlers.get(key).size > 0) {
          this.openStream(key, symbol, interval);
        }
      }, 5000);
      this.reconnectTimers.set(key, timer);
    });

    ws.on('error', (err) => this.logger.error(`Binance WS error: ${key}`, err.message));

    this.streams.set(key, ws);
  }

  private closeStream(key: string): void {
    const timer = this.reconnectTimers.get(key);
    if (timer) { clearTimeout(timer); this.reconnectTimers.delete(key); }
    const ws = this.streams.get(key);
    if (ws) { ws.close(); this.streams.delete(key); }
  }

  onModuleDestroy() {
    this.streams.forEach((_ws, key) => this.closeStream(key));
  }
}
