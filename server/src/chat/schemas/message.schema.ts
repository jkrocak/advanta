import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
export type MessageDocument = Message & Document;

@Schema({ timestamps: true })
export class Message {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Thesis' }) thesisId: Types.ObjectId;
  @Prop({ required: true, type: Types.ObjectId, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ required: true, enum: ['user', 'assistant'] }) role: string;
  @Prop({ required: true }) content: string;
  @Prop({ type: Object, default: {} }) metadata: {
    overlaysGenerated?: boolean;
    scratchpadNoteId?: string;
  };
}

export const MessageSchema = SchemaFactory.createForClass(Message);
