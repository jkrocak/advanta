import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { computeIndicators } from './core/indicators';
import { checklist, makeContext, signalAt, SignalContext, strategyKey } from './core/strategies';
import { stablePhase } from './core/phase';
import { LquidDataService } from './lquid-data.service';
import { ACTIVE_STRATEGY, MARKET_SYMBOL, UNIVERSE } from './lquid.config';

@Injectable()
export class AnalysisService {
  constructor(
    private readonly data: LquidDataService,
    @InjectModel('Scan') private readonly scanModel: Model<any>,
  ) {}

  async market() {
    const spy = await this.data.getBars(MARKET_SYMBOL);
    const ind = computeIndicators(spy);
    const up = new Map<string, boolean>();
    spy.forEach((b, i) => up.set(b.d, b.c > ind.sma200[i]));
    const i = spy.length - 1;
    return {
      bars: spy,
      marketUp: (d: string) => up.get(d) === true,
      summary: i >= 0 ? { symbol: MARKET_SYMBOL, date: spy[i].d, close: spy[i].c, sma200: ind.sma200[i], uptrend: up.get(spy[i].d) === true, change1d: i > 0 ? spy[i].c / spy[i - 1].c - 1 : null } : null,
    };
  }

  async context(symbol: string, mkt?: Awaited<ReturnType<AnalysisService['market']>>): Promise<SignalContext | null> {
    const bars = await this.data.getBars(symbol);
    if (bars.length < 60) return null;
    mkt = mkt || (await this.market());
    return makeContext(symbol, bars, computeIndicators(bars), ACTIVE_STRATEGY, mkt.marketUp);
  }

  /** Full read of one stock: phase with evidence, strategy checklist, levels, recent bars. */
  async analyze(symbol: string, days = 260) {
    const mkt = await this.market();
    const ctx = await this.context(symbol, mkt);
    if (!ctx) return null;
    const { bars, ind } = ctx;
    const i = bars.length - 1;
    const phase = stablePhase(bars, ind, i);
    const check = checklist(ctx, i, ACTIVE_STRATEGY);
    const signal = signalAt(ctx, i, ACTIVE_STRATEGY);
    const r = ACTIVE_STRATEGY.rules;
    // what a breakout from today's base would look like (plan, not a forecast)
    const plan = isFinite(check.pivot)
      ? { pivot: check.pivot, buyUpTo: check.pivot * (1 + r.buyZonePct), stopIfFilledAtPivot: check.pivot * (1 - r.stopLossPct), targetIfFilledAtPivot: check.pivot * (1 + r.profitTargetPct), minVolume: ind.vol50[i] * r.breakoutVolumeMult }
      : null;
    const meta = await this.data.meta(symbol);
    const ath = bars.reduce((m, b) => (b.h > m.h ? b : m), bars[0]);
    const from = Math.max(0, bars.length - days);
    return {
      symbol,
      asOf: bars[i].d,
      source: meta?.source,
      last: bars[i],
      change1d: bars[i].c / bars[i - 1].c - 1,
      indicators: {
        sma20: ind.sma20[i],
        sma50: ind.sma50[i],
        sma200: ind.sma200[i],
        atr14: ind.atr14[i],
        atrPct: ind.atr14[i] / bars[i].c,
        rsi14: ind.rsi14[i],
        adx14: ind.adx14[i],
        relVol: bars[i].v / ind.vol50[i],
      },
      allTimeHigh: { price: ath.h, date: ath.d, drawdown: bars[i].c / ath.h - 1 },
      phase,
      strategy: { key: strategyKey(ACTIVE_STRATEGY), rules: ACTIVE_STRATEGY.rules, checklist: check.items, pivot: check.pivot, baseLow: check.baseLow, baseDepth: check.depth, signal, plan },
      market: mkt.summary,
      chart: bars.slice(from).map((b, k) => ({ ...b, sma50: ind.sma50[from + k], sma200: ind.sma200[from + k] })),
    };
  }

  /** Screen the universe with the active strategy. Stored per date. */
  async scan() {
    const mkt = await this.market();
    const rows: any[] = [];
    for (const s of UNIVERSE) {
      const ctx = await this.context(s, mkt);
      if (!ctx) continue;
      const i = ctx.bars.length - 1;
      const b = ctx.bars[i];
      const check = checklist(ctx, i, ACTIVE_STRATEGY);
      const phase = stablePhase(ctx.bars, ctx.ind, i);
      const sig = signalAt(ctx, i, ACTIVE_STRATEGY);
      const passed = check.items.filter((x) => x.pass).length;
      rows.push({
        symbol: s,
        date: b.d,
        close: b.c,
        change1d: b.c / ctx.bars[i - 1].c - 1,
        phase: phase.phase,
        pivot: check.pivot,
        baseLow: check.baseLow,
        baseDepth: check.depth,
        distToTrigger: check.pivot / b.c - 1,
        relVol: b.v / ctx.ind.vol50[i],
        atrPct: ctx.ind.atr14[i] / b.c,
        rulesPassed: passed,
        rulesTotal: check.items.length,
        signal: sig ? { maxEntry: sig.maxEntry, notes: sig.notes } : null,
      });
    }
    rows.sort((a, b) => Number(!!b.signal) - Number(!!a.signal) || b.rulesPassed - a.rulesPassed || a.distToTrigger - b.distToTrigger);
    const date = mkt.summary?.date;
    await this.scanModel.updateOne({ date, strategyId: strategyKey(ACTIVE_STRATEGY) }, { $set: { date, strategyId: strategyKey(ACTIVE_STRATEGY), rows, createdAt: new Date() } }, { upsert: true });
    return { date, strategyId: strategyKey(ACTIVE_STRATEGY), market: mkt.summary, rows };
  }

  async latestScan() {
    return this.scanModel.findOne({ strategyId: strategyKey(ACTIVE_STRATEGY) }).sort({ date: -1 }).lean();
  }

}
