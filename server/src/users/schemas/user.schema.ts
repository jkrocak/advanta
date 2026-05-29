import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true })
  email: string;

  @Prop({ required: true })
  username: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop()
  refreshTokenHash: string;

  @Prop({ default: 100000 })
  paperBalance: number;

  @Prop({ default: 0 })
  totalBudgetUsd: number;
}

export const UserSchema = SchemaFactory.createForClass(User);
