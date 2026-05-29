import { Injectable } from '@nestjs/common';
import { ThesisService } from '../thesis/thesis.service';
import { PaperTradingService } from '../paper-trading/paper-trading.service';
import { RealTradesService } from '../real-trades/real-trades.service';

@Injectable()
export class DashboardService {
  constructor(
    private thesisService: ThesisService,
    private paperTradingService: PaperTradingService,
    private realTradesService: RealTradesService,
  ) {}

  async getSummary(userId: string) {
    const [allTheses, account, realTrades, allTrades] = await Promise.all([
      this.thesisService.findByUser(userId),
      this.paperTradingService.getAccount(userId),
      this.realTradesService.findByUser(userId),
      this.paperTradingService.getAllTrades(userId),
    ]);

    const activeTheses = allTheses.filter(t => !['INVALIDATED', 'COMPLETED'].includes(t.currentState));
    const completedTheses = allTheses.filter(t => t.currentState === 'COMPLETED');
    const invalidatedTheses = allTheses.filter(t => t.currentState === 'INVALIDATED');

    const realTotalInvested = realTrades.reduce((s, t) => s + t.amountUsd, 0);

    const sells = allTrades.filter(t => t.side === 'SELL');
    const winningSells = sells.filter(t => t.pnl > 0);
    const winRate = sells.length > 0 ? (winningSells.length / sells.length) * 100 : 0;
    const avgReturn = sells.length > 0 ? sells.reduce((s, t) => s + t.pnl, 0) / sells.length : 0;
    const bestTrade = sells.length > 0 ? sells.reduce((best, t) => t.pnl > best.pnl ? t : best, sells[0]) : null;
    const worstTrade = sells.length > 0 ? sells.reduce((worst, t) => t.pnl < worst.pnl ? t : worst, sells[0]) : null;

    return {
      totalPaperPnl: account.totalPnl,
      paperBalance: account.paperBalance,
      paperTradeCount: account.tradeCount,
      realTotalInvested,
      realTradeCount: realTrades.length,
      activeThesisCount: activeTheses.length,
      completedThesisCount: completedTheses.length,
      invalidatedThesisCount: invalidatedTheses.length,
      totalThesisCount: allTheses.length,
      recentTheses: allTheses.slice(0, 5),
      winRate,
      avgReturn,
      bestTrade: bestTrade ? { symbol: bestTrade.symbol, pnl: bestTrade.pnl, createdAt: (bestTrade as any).createdAt } : null,
      worstTrade: worstTrade ? { symbol: worstTrade.symbol, pnl: worstTrade.pnl, createdAt: (worstTrade as any).createdAt } : null,
    };
  }
}
