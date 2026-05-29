import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { RedisModule } from '@nestjs-modules/ioredis';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ThesisModule } from './thesis/thesis.module';
import { ChatModule } from './chat/chat.module';
import { MarketDataModule } from './market-data/market-data.module';
import { IndicatorsModule } from './indicators/indicators.module';
import { ClaudeModule } from './claude/claude.module';
import { OverlaysModule } from './overlays/overlays.module';
import { PaperTradingModule } from './paper-trading/paper-trading.module';
import { RealTradesModule } from './real-trades/real-trades.module';
import { ScratchpadModule } from './scratchpad/scratchpad.module';
import { DcaModule } from './dca/dca.module';
import { AlertsModule } from './alerts/alerts.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { GlobalMemoryModule } from './global-memory/global-memory.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URI'),
      }),
      inject: [ConfigService],
    }),
    RedisModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'single',
        url: configService.get<string>('REDIS_URL'),
        options: {
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 0,
        },
      }),
      inject: [ConfigService],
    }),
    AuthModule,
    UsersModule,
    ThesisModule,
    ChatModule,
    MarketDataModule,
    IndicatorsModule,
    ClaudeModule,
    OverlaysModule,
    PaperTradingModule,
    RealTradesModule,
    ScratchpadModule,
    DcaModule,
    AlertsModule,
    DashboardModule,
    GlobalMemoryModule,
  ],
})
export class AppModule {}
