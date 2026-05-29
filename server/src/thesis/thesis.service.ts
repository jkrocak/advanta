import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Thesis, ThesisDocument, ThesisState } from './schemas/thesis.schema';
import { CreateThesisDto } from './dto/create-thesis.dto';
import { UpdateThesisDto } from './dto/update-thesis.dto';
import { validateTransition } from './thesis-state.machine';

@Injectable()
export class ThesisService {
  constructor(@InjectModel(Thesis.name) private thesisModel: Model<ThesisDocument>) {}

  async create(userId: string, dto: CreateThesisDto): Promise<ThesisDocument> {
    return this.thesisModel.create({
      title: dto.title,
      originalPrompt: dto.originalPrompt,
      symbol: dto.symbol,
      timeframe: dto.timeframe,
      marketBias: dto.marketBias as any,
      userId: new Types.ObjectId(userId),
      stateHistory: [{ state: 'FORMING', timestamp: new Date(), trigger: 'created' }],
    });
  }

  async findByUser(userId: string, state?: string): Promise<ThesisDocument[]> {
    const query: any = { userId: new Types.ObjectId(userId) };
    if (state) query.currentState = state;
    return this.thesisModel.find(query).sort({ createdAt: -1 }).exec();
  }

  async findOne(id: string, userId: string): Promise<ThesisDocument> {
    const thesis = await this.thesisModel.findOne({ _id: id, userId: new Types.ObjectId(userId) }).exec();
    if (!thesis) throw new NotFoundException('Thesis not found');
    return thesis;
  }

  async update(id: string, userId: string, dto: UpdateThesisDto): Promise<ThesisDocument> {
    const thesis = await this.findOne(id, userId);
    Object.assign(thesis, dto);
    return thesis.save();
  }

  async transitionState(id: string, userId: string, newState: ThesisState, reason?: string): Promise<ThesisDocument> {
    const thesis = await this.findOne(id, userId);
    validateTransition(thesis.currentState, newState);
    thesis.currentState = newState;
    thesis.stateHistory.push({ state: newState, timestamp: new Date(), trigger: reason || 'manual' });
    return thesis.save();
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.thesisModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) }).exec();
  }
}
