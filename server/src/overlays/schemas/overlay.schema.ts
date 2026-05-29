import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type OverlayDocument = Overlay & Document;

@Schema({ timestamps: true })
export class Overlay {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Thesis' }) thesisId: Types.ObjectId;
  @Prop({ required: true, enum: ['TREND_LINE', 'CHANNEL', 'RECTANGLE', 'TARGET_ZONE', 'INVALIDATION_LINE', 'FIBONACCI', 'LABEL'] }) type: string;
  @Prop({ type: [Object], required: true }) points: { time: number; price: number }[];
  @Prop({ type: Object, required: true }) style: { color: string; lineWidth?: number; lineStyle?: string; fillColor?: string; opacity?: number };
  @Prop() label: string;
  @Prop({ default: '1h' }) timeframe: string;
  @Prop({ default: true }) isActive: boolean;
}

export const OverlaySchema = SchemaFactory.createForClass(Overlay);
