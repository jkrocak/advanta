import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type ActualBuyDocument = ActualBuy & Document;

@Schema({ timestamps: true })
export class ActualBuy {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Thesis' }) thesisId: Types.ObjectId;
  @Prop({ required: true }) symbol: string;
  @Prop({ required: true }) date: string;
  @Prop({ required: true }) price: number;
  @Prop({ required: true }) amountUsd: number;
  @Prop({ required: true }) quantity: number;
  @Prop() notes: string;
  @Prop({ type: Object }) indicatorSnapshot: any;
}

export const ActualBuySchema = SchemaFactory.createForClass(ActualBuy);
