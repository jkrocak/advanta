import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ThesisDocument = Thesis & Document;

export type ThesisState =
  | 'FORMING' | 'ACTIVE' | 'WATCHING_ENTRY' | 'IN_POSITION'
  | 'WATCHING_EXIT' | 'INVALIDATED' | 'COMPLETED';

export type MarketBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

@Schema()
class StateHistoryEntry {
  @Prop({ required: true }) state: string;
  @Prop({ required: true }) timestamp: Date;
  @Prop() trigger: string;
}

@Schema({ timestamps: true })
export class Thesis {
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) originalPrompt: string;
  @Prop({ default: 'BTCUSDT' }) symbol: string;
  @Prop({ default: '1h' }) timeframe: string;
  @Prop({ enum: ['BULLISH', 'BEARISH', 'NEUTRAL'], default: 'NEUTRAL' }) marketBias: MarketBias;
  @Prop({ default: '' }) entryTheory: string;
  @Prop({ default: '' }) continuationTheory: string;
  @Prop({ default: '' }) exitTheory: string;
  @Prop({ default: '' }) invalidationTheory: string;
  @Prop({ default: '' }) targetTheory: string;
  @Prop({
    enum: ['FORMING', 'ACTIVE', 'WATCHING_ENTRY', 'IN_POSITION', 'WATCHING_EXIT', 'INVALIDATED', 'COMPLETED'],
    default: 'FORMING',
  }) currentState: ThesisState;
  @Prop({ type: [StateHistoryEntry], default: [] }) stateHistory: StateHistoryEntry[];
  @Prop({ type: [String], default: [] }) overlayIds: string[];
  @Prop({ type: [String], default: [] }) watchConditions: string[];
  @Prop({ type: [String], default: [] }) assumptions: string[];
  @Prop({ type: [String], default: [] }) risks: string[];
  @Prop({ type: Object }) indicatorSnapshotAtCreation: any;
}

export const ThesisSchema = SchemaFactory.createForClass(Thesis);
