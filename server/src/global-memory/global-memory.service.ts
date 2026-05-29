import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { GlobalMemory, GlobalMemoryDocument } from './schemas/global-memory.schema';

@Injectable()
export class GlobalMemoryService {
  constructor(@InjectModel(GlobalMemory.name) private model: Model<GlobalMemoryDocument>) {}

  async create(userId: string, data: { type: string; content: string; isPinned?: boolean }): Promise<GlobalMemoryDocument> {
    return this.model.create({ ...data, userId: new Types.ObjectId(userId) });
  }

  async findByUser(userId: string): Promise<GlobalMemoryDocument[]> {
    return this.model.find({ userId: new Types.ObjectId(userId) }).sort({ isPinned: -1, createdAt: -1 }).exec();
  }

  async update(id: string, userId: string, data: Partial<GlobalMemory>): Promise<GlobalMemoryDocument> {
    return this.model.findOneAndUpdate({ _id: id, userId: new Types.ObjectId(userId) }, data, { new: true }).exec();
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.model.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
  }

  async getSummaryForPrompt(userId: string): Promise<string> {
    const entries = await this.findByUser(userId);
    if (!entries.length) return '';
    const grouped: Record<string, string[]> = {};
    for (const e of entries) {
      if (!grouped[e.type]) grouped[e.type] = [];
      grouped[e.type].push(e.content);
    }
    return Object.entries(grouped)
      .map(([type, items]) => `${type.replace('_', ' ')}:\n${items.map(i => `- ${i}`).join('\n')}`)
      .join('\n\n');
  }
}
