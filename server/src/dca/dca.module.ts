import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DcaPlan, DcaPlanSchema } from './schemas/dca-plan.schema';
import { DcaService } from './dca.service';
import { DcaController } from './dca.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: DcaPlan.name, schema: DcaPlanSchema }])],
  providers: [DcaService],
  controllers: [DcaController],
  exports: [DcaService],
})
export class DcaModule {}
