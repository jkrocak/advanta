import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type PaperTradeDocument = PaperTrade & Document;

@Schema({ timestamps: true })
export class PaperTrade {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Thesis' }) thesisId: Types.ObjectId;
  @Prop({ required: true }) symbol: string;
  @Prop({ required: true, enum: ['BUY', 'SELL'] }) side: string;
  @Prop({ required: true }) quantity: number;
  @Prop({ required: true }) price: number;
  @Prop({ required: true }) amountUsd: number;
  @Prop({ default: 0 }) pnl: number;
  @Prop() notes: string;
  @Prop() reason: string;
  @Prop({ type: Object }) indicatorSnapshot: any;
  @Prop() marketContext: string;
}

export const PaperTradeSchema = SchemaFactory.createForClass(PaperTrade);
