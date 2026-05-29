import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScratchpadNote, ScratchpadNoteSchema } from './schemas/scratchpad-note.schema';
import { ScratchpadService } from './scratchpad.service';
import { ScratchpadController } from './scratchpad.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: ScratchpadNote.name, schema: ScratchpadNoteSchema }])],
  providers: [ScratchpadService],
  controllers: [ScratchpadController],
  exports: [ScratchpadService],
})
export class ScratchpadModule {}
