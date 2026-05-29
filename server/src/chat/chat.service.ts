import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Message, MessageDocument } from './schemas/message.schema';

@Injectable()
export class ChatService {
  constructor(@InjectModel(Message.name) private messageModel: Model<MessageDocument>) {}

  async getHistory(thesisId: string): Promise<MessageDocument[]> {
    return this.messageModel.find({ thesisId: new Types.ObjectId(thesisId) }).sort({ createdAt: 1 }).exec();
  }

  async saveMessage(data: {
    thesisId: string;
    userId: string;
    role: 'user' | 'assistant';
    content: string;
    metadata?: any;
  }): Promise<MessageDocument> {
    return this.messageModel.create({
      thesisId: new Types.ObjectId(data.thesisId),
      userId: new Types.ObjectId(data.userId),
      role: data.role,
      content: data.content,
      metadata: data.metadata || {},
    });
  }
}
