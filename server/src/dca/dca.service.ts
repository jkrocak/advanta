import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DcaPlan, DcaPlanDocument } from './schemas/dca-plan.schema';

@Injectable()
export class DcaService {
  constructor(@InjectModel(DcaPlan.name) private planModel: Model<DcaPlanDocument>) {}

  async createPlan(userId: string, data: any): Promise<DcaPlanDocument> {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    const weeks = Math.ceil((end.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000));
    const weeklyAmount = data.totalBudget / Math.max(weeks, 1);

    const schedule = [];
    for (let i = 0; i < weeks; i++) {
      const date = new Date(start.getTime() + i * 7 * 24 * 60 * 60 * 1000);
      schedule.push({ date: date.toISOString().split('T')[0], plannedAmountUsd: weeklyAmount, executed: false });
    }

    return this.planModel.create({
      ...data,
      userId: new Types.ObjectId(userId),
      thesisId: new Types.ObjectId(data.thesisId),
      schedule,
    });
  }

  async findByThesis(thesisId: string): Promise<DcaPlanDocument[]> {
    return this.planModel.find({ thesisId: new Types.ObjectId(thesisId) }).exec();
  }

  async markExecuted(planId: string, scheduleIndex: number, actualAmount: number): Promise<DcaPlanDocument> {
    const plan = await this.planModel.findById(planId);
    plan.schedule[scheduleIndex].executed = true;
    plan.schedule[scheduleIndex].actualAmountUsd = actualAmount;
    return plan.save();
  }

  async adaptPlan(planId: string, currentPrice: number): Promise<DcaPlanDocument> {
    const plan = await this.planModel.findById(planId);
    if (!plan || !plan.adaptive) return plan;

    const remaining = plan.schedule.filter(e => !e.executed);
    if (!remaining.length) return plan;

    const remainingBudget = remaining.reduce((s, e) => s + e.plannedAmountUsd, 0);
    const inZone = currentPrice >= plan.targetZoneLow && currentPrice <= plan.targetZoneHigh;
    const belowZone = currentPrice < plan.targetZoneLow;

    // Weight multipliers: in zone = even, below zone = front-load, above zone = back-load
    const weights = remaining.map((_, i) => {
      if (belowZone) return Math.pow(1.3, remaining.length - 1 - i); // front-load
      if (inZone) return 1; // even
      return Math.pow(1.3, i); // back-load (above zone — wait for dip)
    });

    const totalWeight = weights.reduce((s, w) => s + w, 0);
    let scheduleIdx = 0;
    for (let i = 0; i < plan.schedule.length; i++) {
      if (!plan.schedule[i].executed) {
        plan.schedule[i].plannedAmountUsd = parseFloat(((weights[scheduleIdx] / totalWeight) * remainingBudget).toFixed(2));
        scheduleIdx++;
      }
    }

    plan.markModified('schedule');
    return plan.save();
  }
}
