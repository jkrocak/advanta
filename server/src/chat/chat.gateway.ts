import {
  WebSocketGateway, WebSocketServer, SubscribeMessage,
  OnGatewayConnection, OnGatewayDisconnect, MessageBody, ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ChatService } from './chat.service';
import { ClaudeService } from '../claude/claude.service';
import { ThesisService } from '../thesis/thesis.service';
import { MarketDataService } from '../market-data/market-data.service';
import { IndicatorsService } from '../indicators/indicators.service';
import { OverlaysService } from '../overlays/overlays.service';
import { ScratchpadService } from '../scratchpad/scratchpad.service';
import { GlobalMemoryService } from '../global-memory/global-memory.service';

@WebSocketGateway({ namespace: '/chat', cors: { origin: '*' } })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private chatService: ChatService,
    private claudeService: ClaudeService,
    private thesisService: ThesisService,
    private marketDataService: MarketDataService,
    private indicatorsService: IndicatorsService,
    private overlaysService: OverlaysService,
    private scratchpadService: ScratchpadService,
    private globalMemoryService: GlobalMemoryService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token;
      if (token) {
        const payload = this.jwtService.verify(token, { secret: this.configService.get('JWT_SECRET') });
        client.data.userId = payload.sub;
      }
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Chat client disconnected: ${client.id}`);
  }

  @SubscribeMessage('chat:send')
  async handleMessage(
    @MessageBody() data: { thesisId: string; content: string; streamId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const userId = client.data.userId;
    if (!userId) { client.emit('chat:error', { streamId: data.streamId, error: 'Not authenticated' }); return; }

    const thesis = await this.thesisService.findOne(data.thesisId, userId);
    const history = await this.chatService.getHistory(data.thesisId);

    await this.chatService.saveMessage({ thesisId: data.thesisId, userId, role: 'user', content: data.content });

    const candles = await this.marketDataService.getCandles(thesis.symbol || 'BTCUSDT', thesis.timeframe || '1h', 100);
    const indicators = this.indicatorsService.computeSnapshot(candles);
    const ticker = await this.marketDataService.getTicker(thesis.symbol || 'BTCUSDT').catch(() => ({ price: 0 } as any));
    const globalMemory = await this.globalMemoryService.getSummaryForPrompt(userId);

    const ctx = {
      title: thesis.title,
      originalPrompt: thesis.originalPrompt,
      currentState: thesis.currentState,
      marketBias: thesis.marketBias,
      entryTheory: thesis.entryTheory,
      invalidationTheory: thesis.invalidationTheory,
      symbol: thesis.symbol || 'BTCUSDT',
      timeframe: thesis.timeframe || '1h',
      currentPrice: ticker.price,
      recentCandles: candles,
      indicators,
      globalMemory,
    };

    const conversationHistory = history.map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }));
    conversationHistory.push({ role: 'user', content: data.content });

    let fullResponse = '';
    try {
      for await (const token of this.claudeService.streamThesisAnalysis(ctx, conversationHistory)) {
        fullResponse += token;
        client.emit('chat:token', { streamId: data.streamId, token });
      }

      const parsed = this.claudeService.parseResponse(fullResponse);

      await this.chatService.saveMessage({
        thesisId: data.thesisId, userId, role: 'assistant', content: parsed.content,
        metadata: { overlaysGenerated: !!parsed.overlayData },
      });

      let scratchpadNoteId: string | undefined;
      if (parsed.scratchpadNote) {
        const note = await this.scratchpadService.create({
          thesisId: data.thesisId, userId, ...parsed.scratchpadNote, source: 'AI',
        });
        scratchpadNoteId = note._id.toString();
      }

      if (parsed.overlayData?.length) {
        for (const overlay of parsed.overlayData) {
          await this.overlaysService.create({ ...overlay, thesisId: data.thesisId });
        }
      }

      client.emit('chat:done', {
        streamId: data.streamId,
        fullContent: parsed.content,
        overlaysGenerated: !!parsed.overlayData?.length,
        scratchpadNoteId,
      });
    } catch (error) {
      this.logger.error('Chat streaming error', error);
      client.emit('chat:error', { streamId: data.streamId, error: error.message });
    }
  }
}
