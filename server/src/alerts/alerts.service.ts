import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Alert, AlertDocument } from './schemas/alert.schema';
import { IndicatorSnapshot } from '../indicators/indicators.types';
import { Socket } from 'socket.io';

@Injectable()
export class AlertsService {
  constructor(@InjectModel(Alert.name) private alertModel: Model<AlertDocument>) {}

  async create(userId: string, data: any): Promise<AlertDocument> {
    return this.alertModel.create({
      ...data,
      userId: new Types.ObjectId(userId),
      thesisId: data.thesisId ? new Types.ObjectId(data.thesisId) : undefined,
    });
  }

  async findByUser(userId: string): Promise<AlertDocument[]> {
    return this.alertModel.find({ userId: new Types.ObjectId(userId) }).exec();
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.alertModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
  }

  async reset(id: string): Promise<AlertDocument> {
    return this.alertModel.findByIdAndUpdate(id, { triggered: false, triggeredAt: null }, { new: true });
  }

  async checkAlerts(symbol: string, price: number, indicators: IndicatorSnapshot, client: Socket): Promise<void> {
    const alerts = await this.alertModel.find({ symbol, triggered: false }).exec();
    const rsiLast = indicators.rsi.rsi.slice(-1)[0] ?? 50;
    const lastCross = indicators.waveTrend.crosses.slice(-1)[0];

    for (const alert of alerts) {
      let shouldTrigger = false;
      switch (alert.condition) {
        case 'PRICE_ABOVE': shouldTrigger = price > alert.value; break;
        case 'PRICE_BELOW': shouldTrigger = price < alert.value; break;
        case 'RSI_ABOVE': shouldTrigger = rsiLast > alert.value; break;
        case 'RSI_BELOW': shouldTrigger = rsiLast < alert.value; break;
        case 'WT_CROSS_UP': shouldTrigger = lastCross?.direction === 'up'; break;
        case 'WT_CROSS_DOWN': shouldTrigger = lastCross?.direction === 'down'; break;
      }

      if (shouldTrigger) {
        alert.triggered = true;
        alert.triggeredAt = new Date();
        await alert.save();
        client.to(alert.userId.toString()).emit('alert:triggered', {
          alertId: alert._id,
          symbol,
          condition: alert.condition,
          value: alert.value,
          triggeredAt: alert.triggeredAt,
          message: alert.message,
        });
      }
    }
  }
}
