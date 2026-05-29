import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActualBuy, ActualBuySchema } from './schemas/actual-buy.schema';
import { RealTradesService } from './real-trades.service';
import { RealTradesController } from './real-trades.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: ActualBuy.name, schema: ActualBuySchema }])],
  providers: [RealTradesService],
  controllers: [RealTradesController],
  exports: [RealTradesService],
})
export class RealTradesModule {}
