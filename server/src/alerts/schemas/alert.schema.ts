import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type AlertDocument = Alert & Document;

@Schema({ timestamps: true })
export class Alert {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Thesis' }) thesisId: Types.ObjectId;
  @Prop({ required: true }) symbol: string;
  @Prop({ required: true, enum: ['PRICE_ABOVE', 'PRICE_BELOW', 'RSI_ABOVE', 'RSI_BELOW', 'WT_CROSS_UP', 'WT_CROSS_DOWN'] }) condition: string;
  @Prop({ required: true }) value: number;
  @Prop({ default: false }) triggered: boolean;
  @Prop() triggeredAt: Date;
  @Prop() message: string;
}

export const AlertSchema = SchemaFactory.createForClass(Alert);
