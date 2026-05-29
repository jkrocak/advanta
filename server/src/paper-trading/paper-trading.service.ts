import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PaperTrade, PaperTradeDocument } from './schemas/paper-trade.schema';
import { UsersService } from '../users/users.service';

@Injectable()
export class PaperTradingService {
  constructor(
    @InjectModel(PaperTrade.name) private tradeModel: Model<PaperTradeDocument>,
    private usersService: UsersService,
  ) {}

  async buy(userId: string, data: { symbol: string; amountUsd: number; price: number; thesisId?: string; notes?: string; reason?: string; indicatorSnapshot?: any; marketContext?: string }) {
    const user = await this.usersService.findById(userId);
    if (user.paperBalance < data.amountUsd) throw new BadRequestException('Insufficient paper balance');

    const quantity = data.amountUsd / data.price;
    await this.usersService.updatePaperBalance(userId, user.paperBalance - data.amountUsd);

    return this.tradeModel.create({
      userId: new Types.ObjectId(userId),
      thesisId: data.thesisId ? new Types.ObjectId(data.thesisId) : undefined,
      symbol: data.symbol,
      side: 'BUY',
      quantity,
      price: data.price,
      amountUsd: data.amountUsd,
      notes: data.notes,
      reason: data.reason,
      indicatorSnapshot: data.indicatorSnapshot,
      marketContext: data.marketContext,
    });
  }

  async sell(userId: string, data: { symbol: string; quantity: number; price: number; thesisId?: string; reason?: string; indicatorSnapshot?: any; marketContext?: string }) {
    const buys = await this.tradeModel.find({ userId: new Types.ObjectId(userId), symbol: data.symbol, side: 'BUY' }).exec();
    const sells = await this.tradeModel.find({ userId: new Types.ObjectId(userId), symbol: data.symbol, side: 'SELL' }).exec();
    const held = buys.reduce((s, t) => s + t.quantity, 0) - sells.reduce((s, t) => s + t.quantity, 0);
    if (held < data.quantity) throw new BadRequestException('Insufficient holdings');

    const totalBuyQty = buys.reduce((s, t) => s + t.quantity, 0);
    const avgEntry = totalBuyQty > 0
      ? buys.reduce((s, t) => s + t.price * t.quantity, 0) / totalBuyQty
      : data.price;
    const amountUsd = data.quantity * data.price;
    const pnl = (data.price - avgEntry) * data.quantity;

    const user = await this.usersService.findById(userId);
    await this.usersService.updatePaperBalance(userId, user.paperBalance + amountUsd);

    return this.tradeModel.create({
      userId: new Types.ObjectId(userId),
      thesisId: data.thesisId ? new Types.ObjectId(data.thesisId) : undefined,
      symbol: data.symbol,
      side: 'SELL',
      quantity: data.quantity,
      price: data.price,
      amountUsd,
      pnl,
      reason: data.reason,
      indicatorSnapshot: data.indicatorSnapshot,
      marketContext: data.marketContext,
    });
  }

  async getAllTrades(userId: string): Promise<PaperTradeDocument[]> {
    return this.tradeModel.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).exec();
  }

  async getTrades(userId: string, thesisId?: string) {
    const query: any = { userId: new Types.ObjectId(userId) };
    if (thesisId) query.thesisId = new Types.ObjectId(thesisId);
    return this.tradeModel.find(query).sort({ createdAt: -1 }).exec();
  }

  async getAccount(userId: string) {
    const user = await this.usersService.findById(userId);
    const trades = await this.tradeModel.find({ userId: new Types.ObjectId(userId) }).exec();
    const totalPnl = trades.filter(t => t.side === 'SELL').reduce((s, t) => s + t.pnl, 0);
    return { paperBalance: user.paperBalance, totalPnl, tradeCount: trades.length };
  }
}
