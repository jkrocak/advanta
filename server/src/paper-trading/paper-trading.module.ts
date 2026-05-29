import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaperTrade, PaperTradeSchema } from './schemas/paper-trade.schema';
import { PaperTradingService } from './paper-trading.service';
import { PaperTradingController } from './paper-trading.controller';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: PaperTrade.name, schema: PaperTradeSchema }]),
    UsersModule,
  ],
  providers: [PaperTradingService],
  controllers: [PaperTradingController],
  exports: [PaperTradingService],
})
export class PaperTradingModule {}
