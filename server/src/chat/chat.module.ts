import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { Message, MessageSchema } from './schemas/message.schema';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ClaudeModule } from '../claude/claude.module';
import { ThesisModule } from '../thesis/thesis.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { IndicatorsModule } from '../indicators/indicators.module';
import { OverlaysModule } from '../overlays/overlays.module';
import { ScratchpadModule } from '../scratchpad/scratchpad.module';
import { GlobalMemoryModule } from '../global-memory/global-memory.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Message.name, schema: MessageSchema }]),
    JwtModule.register({}),
    ClaudeModule,
    ThesisModule,
    MarketDataModule,
    IndicatorsModule,
    OverlaysModule,
    ScratchpadModule,
    GlobalMemoryModule,
  ],
  providers: [ChatService, ChatGateway],
  controllers: [ChatController],
  exports: [ChatService],
})
export class ChatModule {}
