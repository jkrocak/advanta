import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type DcaPlanDocument = DcaPlan & Document;

@Schema()
class DcaScheduleEntry {
  @Prop({ required: true }) date: string;
  @Prop({ required: true }) plannedAmountUsd: number;
  @Prop() actualAmountUsd: number;
  @Prop({ default: false }) executed: boolean;
}

@Schema({ timestamps: true })
export class DcaPlan {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Thesis' }) thesisId: Types.ObjectId;
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ required: true }) totalBudget: number;
  @Prop({ required: true }) targetZoneLow: number;
  @Prop({ required: true }) targetZoneHigh: number;
  @Prop({ required: true }) startDate: string;
  @Prop({ required: true }) endDate: string;
  @Prop({ default: true }) adaptive: boolean;
  @Prop({ type: [DcaScheduleEntry], default: [] }) schedule: DcaScheduleEntry[];
  @Prop({ enum: ['ACTIVE', 'PAUSED', 'COMPLETED'], default: 'ACTIVE' }) status: string;
}

export const DcaPlanSchema = SchemaFactory.createForClass(DcaPlan);
