import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { etDateOf } from './market-time';
import { ALL_DAILY, COST_PER_SIDE } from './lquid.config';
import { LADDER } from './core/ladder-config';
import { SESSION_V1 } from './core/session-config';
import { PORTFOLIO_ACCOUNT } from './core/portfolio';
import { BuyIn, compare, measure, Outcome, REASON_LABEL, REASON_ORDER, REASON_RULE, reasonOf, SKIPPED_BUYS_RULES, skipSession, SkipReason } from './core/skipped-buys';

/** each strategy's exit rules, for the stop of a buy that carries no stop plan */
const EXITS = new Map<string, any>([...ALL_DAILY, ...LADDER, SESSION_V1 as any].map((c: any) => [c.id, c.exit ?? null]));

/** the stop a buy would have had: its own plan stop (cipher rail applied in core), else the strategy's fixed stop, else none */
export function stopOf(o: any): BuyIn['stop'] {
  const exit = EXITS.get(o.strategyId);
  if (o.plan?.stop > 0) return exit?.waveExitLevel != null && exit?.stopLossPct > 0 ? { price: o.plan.stop, railPct: exit.stopLossPct } : { price: o.plan.stop };
  if (exit?.stopLossPct > 0 && !exit?.managed) return { pct: exit.stopLossPct };
  return null;
}

/**
 * Skipped buys (LQ-6, docs/SKIPPED-BUYS.md): READ-ONLY. Every buy the shared portfolio skipped since Dec 2, measured from
 * the stored daily bars, by reason and by strategy, beside the buys that filled on the same days.
 * Writes nothing, places nothing, and nothing here feeds a trading decision, limit or size.
 */
@Injectable()
export class SkippedBuysService {
  private cache: { at: number; value: any } | null = null;

  constructor(
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @Inject(LquidDataService) private readonly data: Pick<LquidDataService, 'getBars'>,
  ) {}

  async overview(force = false) {
    if (!force && this.cache && Date.now() - this.cache.at < 5 * 60e3) return this.cache.value;
    const R = SKIPPED_BUYS_RULES;
    const notRandom = { $not: /^random_/ };
    const [skippedDocs, filledDocs] = await Promise.all([
      this.orders.find({ account: PORTFOLIO_ACCOUNT, side: 'buy', status: 'skipped', strategyId: notRandom }).lean<any[]>(),
      this.orders.find({ account: PORTFOLIO_ACCOUNT, side: 'buy', status: 'filled', strategyId: notRandom, fillDate: { $gte: R.from } }).lean<any[]>(),
    ]);
    const bars = new Map<string, any[]>();
    const barsOf = async (s: string) => { if (!bars.has(s)) bars.set(s, await this.data.getBars(s).catch(() => [])); return bars.get(s)!; };

    const skipped: (Outcome & { group: SkipReason })[] = [];
    for (const o of skippedDocs) {
      const settled = o.updatedAt ? new Date(o.updatedAt) : null;
      const day = skipSession(o, settled && !isNaN(settled.getTime()) ? etDateOf(settled) : null);
      if (!day || day < R.from) continue;
      const m = measure({ id: String(o._id), strategyId: o.strategyId, symbol: o.symbol, day, entry: null, intradayPrice: o.signalT ? o.refPrice : null, stop: stopOf(o), reason: o.statusReason ?? '' }, await barsOf(o.symbol), COST_PER_SIDE);
      skipped.push({ ...m, group: reasonOf(o.statusReason) });
    }
    const filled: Outcome[] = [];
    for (const o of filledDocs) {
      const day = String(o.fillDate ?? '').slice(0, 10);
      if (!day) continue;
      filled.push(measure({ id: String(o._id), strategyId: o.strategyId, symbol: o.symbol, day, entry: o.fillPrice ?? null, stop: stopOf(o) }, await barsOf(o.symbol), COST_PER_SIDE));
    }

    const newestFirst = (a: Outcome, b: Outcome) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.symbol.localeCompare(b.symbol));
    const row = (rows: (Outcome & { group: SkipReason })[]) => ({ ...compare(rows, filled), buys: [...rows].sort(newestFirst) });
    const byReason = REASON_ORDER.map((k) => ({ key: k, label: REASON_LABEL[k], rule: REASON_RULE[k], ...row(skipped.filter((r) => r.group === k)) })).filter((r) => r.skipped.n > 0 || r.key !== 'other'); // the six named reasons always show, 0 included
    const ids = [...new Set(skipped.map((r) => r.strategyId))];
    const byStrategy = ids.map((id) => ({ key: id, ...row(skipped.filter((r) => r.strategyId === id)) })).sort((a, b) => b.skipped.n - a.skipped.n || a.key.localeCompare(b.key));
    const value = {
      rules: R, reasons: REASON_ORDER.map((k) => ({ key: k, label: REASON_LABEL[k], rule: REASON_RULE[k] })),
      asOf: new Date().toISOString(), filledTotal: filled.length,
      all: compare(skipped, filled), byReason, byStrategy,
    };
    this.cache = { at: Date.now(), value };
    return value;
  }
}
