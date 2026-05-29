import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GlobalMemory, GlobalMemorySchema } from './schemas/global-memory.schema';
import { GlobalMemoryService } from './global-memory.service';
import { GlobalMemoryController } from './global-memory.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: GlobalMemory.name, schema: GlobalMemorySchema }])],
  providers: [GlobalMemoryService],
  controllers: [GlobalMemoryController],
  exports: [GlobalMemoryService],
})
export class GlobalMemoryModule {}
