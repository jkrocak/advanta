import {
  WebSocketGateway, WebSocketServer, SubscribeMessage,
  OnGatewayConnection, OnGatewayDisconnect, MessageBody, ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { BinanceWsService, KlineUpdate } from './binance-ws.service';
import { BinanceService } from './binance.service';
import { IndicatorsService } from '../indicators/indicators.service';
import { AlertsService } from '../alerts/alerts.service';

@WebSocketGateway({ namespace: '/market', cors: { origin: '*' } })
export class MarketDataGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(MarketDataGateway.name);
  private socketSubscriptions = new Map<string, Map<string, (u: KlineUpdate) => void>>();
  private recentCandlesCache = new Map<string, { candles: any[]; timestamp: number }>();

  constructor(
    private binanceWsService: BinanceWsService,
    private binanceService: BinanceService,
    private indicatorsService: IndicatorsService,
    private alertsService: AlertsService,
  ) {}

  handleConnection(client: Socket) {
    this.logger.log(`Market client connected: ${client.id}`);
    this.socketSubscriptions.set(client.id, new Map());
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Market client disconnected: ${client.id}`);
    const subs = this.socketSubscriptions.get(client.id);
    if (subs) {
      subs.forEach((handler, key) => {
        const [symbol, interval] = key.split(':');
        this.binanceWsService.unsubscribe(symbol, interval, handler);
      });
      this.socketSubscriptions.delete(client.id);
    }
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(
    @MessageBody() data: { symbol: string; interval: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { symbol, interval } = data;
    const key = `${symbol}:${interval}`;
    const subs = this.socketSubscriptions.get(client.id);
    if (subs?.has(key)) return;

    const handler = async (update: KlineUpdate) => {
      client.emit('candle:update', update);
      client.emit('price:update', {
        symbol: update.symbol,
        price: update.candle.close,
      });

      if (update.isClosed) {
        try {
          const candles = await this.getRecentCandles(symbol, interval);
          const indicators = this.indicatorsService.computeSnapshot(candles);
          client.emit('indicators:update', { symbol, interval, ...indicators });
          await this.alertsService.checkAlerts(symbol, update.candle.close, indicators, client);
        } catch (e) {
          this.logger.error('Error computing indicators', e.message);
        }
      }
    };

    this.binanceWsService.subscribe(symbol, interval, handler);
    subs?.set(key, handler);
    this.logger.log(`Client ${client.id} subscribed to ${key}`);
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(
    @MessageBody() data: { symbol: string; interval: string },
    @ConnectedSocket() client: Socket,
  ) {
    const key = `${data.symbol}:${data.interval}`;
    const subs = this.socketSubscriptions.get(client.id);
    const handler = subs?.get(key);
    if (handler) {
      this.binanceWsService.unsubscribe(data.symbol, data.interval, handler);
      subs.delete(key);
    }
  }

  private async getRecentCandles(symbol: string, interval: string): Promise<any[]> {
    const key = `${symbol}:${interval}`;
    const cached = this.recentCandlesCache.get(key);
    if (cached && Date.now() - cached.timestamp < 60000) return cached.candles;
    const candles = await this.binanceService.getKlines(symbol, interval, 200);
    this.recentCandlesCache.set(key, { candles, timestamp: Date.now() });
    return candles;
  }
}
