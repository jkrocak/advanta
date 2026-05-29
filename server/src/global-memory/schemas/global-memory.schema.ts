import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type GlobalMemoryDocument = GlobalMemory & Document;

@Schema({ timestamps: true })
export class GlobalMemory {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ required: true, enum: ['MARKET_OBSERVATION', 'BTC_CYCLE', 'MACRO_LESSON', 'VOLATILITY_LESSON'] }) type: string;
  @Prop({ required: true }) content: string;
  @Prop({ default: true }) isPinned: boolean;
}

export const GlobalMemorySchema = SchemaFactory.createForClass(GlobalMemory);
