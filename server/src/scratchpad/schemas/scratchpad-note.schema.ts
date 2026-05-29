import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type ScratchpadNoteDocument = ScratchpadNote & Document;

@Schema({ timestamps: true })
export class ScratchpadNote {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Thesis' }) thesisId: Types.ObjectId;
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ required: true, enum: ['OBSERVATION', 'WARNING', 'PLAN_ADJUSTMENT', 'CONFIRMATION'] }) type: string;
  @Prop({ required: true }) summary: string;
  @Prop() detail: string;
  @Prop({ enum: ['AI', 'USER'], default: 'AI' }) source: string;
}

export const ScratchpadNoteSchema = SchemaFactory.createForClass(ScratchpadNote);
