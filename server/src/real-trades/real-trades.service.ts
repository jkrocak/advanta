import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ActualBuy, ActualBuyDocument } from './schemas/actual-buy.schema';

@Injectable()
export class RealTradesService {
  constructor(@InjectModel(ActualBuy.name) private buyModel: Model<ActualBuyDocument>) {}

  async create(userId: string, data: any): Promise<ActualBuyDocument> {
    return this.buyModel.create({
      ...data,
      userId: new Types.ObjectId(userId),
      quantity: data.amountUsd / data.price,
      thesisId: data.thesisId ? new Types.ObjectId(data.thesisId) : undefined,
    });
  }

  async findByUser(userId: string, thesisId?: string) {
    const query: any = { userId: new Types.ObjectId(userId) };
    if (thesisId) query.thesisId = new Types.ObjectId(thesisId);
    return this.buyModel.find(query).sort({ date: -1 }).exec();
  }

  async delete(id: string, userId: string) {
    return this.buyModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
  }
}
