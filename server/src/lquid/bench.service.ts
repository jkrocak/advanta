import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { dailyOf, waveExitAt } from './core/cipher';
import { exitSignalAt, signalAt, SignalContext, StrategyConfig, strategyKey } from './core/strategies';
import { historyGate } from './core/portfolio';
import { BenchTrade, fillBench, stepBench } from './core/bench';
import { BenchShortTrade, fillShort, isShort, stepBenchShort } from './core/short';
import { LTrade, statsOf } from './core/lifecycle';
import { COST_PER_SIDE, ALL_DAILY, eligibleFrom } from './lquid.config';
import { atomic } from './jobs/atomic';
import { PaperService } from './paper.service';
import { familyOfCfg, TierService } from './tiers.service';

/** The session before the first bench signal day (candidates count from the 2026-12-09 close). */
export const BENCH_INIT_DATE = '2026-12-08';
const CFG = new Map(ALL_DAILY.map((c) => [c.id, c]));

/**
 * Bench ledger runner (docs/strategy-lifecycle.md). After the nightly paper pass, advances every bench strategy through
 * each completed session not yet processed: fills pending signals at the open, steps open trades, then looks for new
 * signals on the close. Uses the same signal, fill and exit code as the active sleeves, on its own virtual $10,000 book per
 * trade (core/bench.ts), writes only to lq_bench_trades and lq_bench_state, never to the portfolio account or its ledger.
 */
@Injectable()
export class BenchService {
  private readonly log = new Logger('Bench');
  private running = false;

  constructor(
    @InjectModel('BenchTrade') private readonly trades: Model<any>,
    @InjectModel('BenchState') private readonly state: Model<any>,
    private readonly tiers: TierService,
    private readonly paper: PaperService,
  ) {}

  async processAll(expectedDate?: string) {
    if (this.running) return { processed: [], busy: true };
    this.running = true;
    try {
      await this.tiers.ready();
      const { ctxs, mkt } = await this.paper.buildContexts();
      if (!mkt.summary) throw new Error('no market bars');
      const latest: string = mkt.summary.date;
      if (expectedDate && latest !== expectedDate) this.log.warn(`market data latest ${latest}, expected ${expectedDate}`);
      const st = (await this.state.findById('bench').lean<any>()) ?? (await this.state.create({ _id: 'bench', lastProcessedDate: BENCH_INIT_DATE, at: new Date() })).toObject();
      const dates = mkt.bars.map((b: any) => b.d).filter((d: string) => d > st.lastProcessedDate && d <= latest);
      const log: string[] = [];
      for (const d of dates) {
        log.push(...(await atomic(this.trades.db, `bench ${d}`, async () => {
          const out = await this.day(d, ctxs);
          await this.state.updateOne({ _id: 'bench' }, { $set: { lastProcessedDate: d, at: new Date() } });
          return out;
        })));
      }
      return { processed: dates, latest, log };
    } finally {
      this.running = false;
    }
  }

  private exitSig(ctx: SignalContext, i: number, cfg: StrategyConfig, entryDate?: string) {
    if (cfg.exit.waveExitLevel != null) {
      const e = entryDate ? ctx.idx.get(entryDate) : undefined;
      return e != null && waveExitAt(dailyOf(ctx.bars).w, e, i, cfg.exit.waveExitLevel);
    }
    return exitSignalAt(ctx, i, cfg);
  }

  /** One session: step open trades, fill yesterday's signals at today's open, then new signals at today's close. */
  private async day(d: string, ctxs: Map<string, SignalContext>): Promise<string[]> {
    const log: string[] = [];
    const bar = (s: string) => { const c = ctxs.get(s); const i = c?.idx.get(d); return c && i != null ? { ctx: c, i, bar: c.bars[i] } : null; };
    // 1) open trades vs this session's bar
    for (const t of await this.trades.find({ status: 'open', entryDate: { $lt: d } })) {
      const cfg = CFG.get(t.strategyId);
      const x = bar(t.symbol);
      if (!cfg || !x) continue;
      // bench-only shorts (docs/SHORT-SIDE-SPEC.md) step through their own mirrored function; longs are unchanged
      const closed = isShort(cfg)
        ? stepBenchShort(t as unknown as BenchShortTrade, x.bar, d, COST_PER_SIDE)
        : stepBench(t as unknown as BenchTrade, x.bar, this.exitSig(x.ctx, x.i, cfg, t.entryDate), cfg, d, COST_PER_SIDE);
      t.markModified('state');
      t.markModified('partials');
      await t.save();
      if (closed) log.push(`bench ${t.strategyId} ${d} ${isShort(cfg) ? 'COVER' : 'SELL'} ${t.symbol} (${t.exitReason}, ${(t.r ?? 0).toFixed(2)}R)`);
    }
    // 2) pending signals fill at this session's open (any tier: a signal already made is honoured; a retired family's is cancelled)
    for (const o of await this.trades.find({ status: 'pending', signalDate: { $lt: d } }).sort({ score: -1 })) {
      const cfg = CFG.get(o.strategyId);
      const x = bar(o.symbol);
      if (!cfg) continue;
      if (this.tiers.tierOf(familyOfCfg(cfg)) === 'retired') { Object.assign(o, { status: 'cancelled', statusReason: 'strategy retired' }); await o.save(); continue; }
      if (isShort(cfg)) {
        const sd = fillShort(o, cfg, x ? x.bar.o : null, COST_PER_SIDE);
        if (sd.kind !== 'fill') { Object.assign(o, { status: 'cancelled', statusReason: x ? sd.reason : 'no bar' }); await o.save(); continue; }
        Object.assign(o, { status: 'open', side: 'short', entryDate: d, entry: sd.entry, shares: sd.shares, state: sd.st, partials: [], lastClose: x!.bar.c, mark: x!.bar.c });
        const closedS = stepBenchShort(o as unknown as BenchShortTrade, x!.bar, d, COST_PER_SIDE, true);
        o.markModified('state');
        await o.save();
        log.push(`bench ${cfg.id} ${d} SELL SHORT ${sd.shares} ${o.symbol} @ ${sd.entry.toFixed(2)}${closedS ? ` and covered the same day (${o.exitReason})` : ''}`);
        continue;
      }
      const dec = fillBench(o, cfg, x ? x.bar.o : null, COST_PER_SIDE);
      if (dec.kind !== 'fill') { Object.assign(o, { status: 'cancelled', statusReason: dec.kind === 'drop' ? dec.reason : 'no bar' }); await o.save(); continue; }
      Object.assign(o, { status: 'open', entryDate: d, entry: dec.entry, shares: dec.shares, state: dec.st, partials: [], lastClose: x!.bar.c, mark: x!.bar.c });
      const closed = stepBench(o as unknown as BenchTrade, x!.bar, this.exitSig(x!.ctx, x!.i, cfg, d), cfg, d, COST_PER_SIDE, true);
      o.markModified('state');
      o.markModified('partials');
      await o.save();
      log.push(`bench ${cfg.id} ${d} BUY ${dec.shares} ${o.symbol} @ ${dec.entry.toFixed(2)}${closed ? ` and out the same day (${o.exitReason})` : ''}`);
    }
    // 3) new signals on this close, for the strategies on the bench
    for (const cfg of this.tiers.benchDaily()) {
      const row = this.tiers.row(familyOfCfg(cfg));
      if (row.lastChange ? d <= row.lastChange : d < row.since) continue; // forward only: nothing before it joined the bench
      const busy = new Set((await this.trades.find({ strategyId: cfg.id, status: { $in: ['open', 'pending'] } }, { symbol: 1 }).lean<any[]>()).map((x) => x.symbol));
      let n = 0;
      for (const [s, ctx] of ctxs) {
        const i = ctx.idx.get(d);
        if (i == null || busy.has(s) || d < eligibleFrom(s)) continue;
        const sig = signalAt(ctx, i, cfg);
        if (!sig || historyGate(cfg.kind, ctx.bars[0].d, d)) continue;
        await this.trades.create({ family: familyOfCfg(cfg), strategyId: cfg.id, strategyVersion: cfg.version, symbol: s, status: 'pending', signalDate: d, refPrice: sig.refPrice, pivot: sig.pivot, maxEntry: sig.maxEntry, score: sig.score, plan: sig.plan ?? null, notes: sig.notes, ...(isShort(cfg) ? { side: 'short' } : {}) });
        n++;
      }
      if (n) log.push(`bench ${cfg.id} ${d}: ${n} signal${n === 1 ? '' : 's'} queued for the next open`);
    }
    return log;
  }

  /** Closed bench trades as lifecycle input. */
  async closedTrades(): Promise<(LTrade & { family: string })[]> {
    const rows = await this.trades.find({ status: 'closed' }, { family: 1, strategyId: 1, strategyVersion: 1, r: 1, exitDate: 1 }).lean<any[]>();
    return rows.filter((x) => Number.isFinite(x.r)).map((x) => ({ family: String(x.family), r: Number(x.r), exitDate: String(x.exitDate ?? ''), version: `${x.strategyId}@${x.strategyVersion}`, source: 'bench' as const }));
  }
  /** Entries (open or closed) by family since a date. */
  async entriesSince(family: string, since: string): Promise<number> {
    return this.trades.countDocuments({ family, status: { $in: ['open', 'closed'] }, entryDate: { $gte: since } });
  }

  /** What the Trades page line and the review read: one row per family that has a bench ledger or sits on the bench. */
  async overview() {
    await this.tiers.ready();
    const closed = await this.closedTrades();
    const open = await this.trades.aggregate([{ $match: { status: 'open' } }, { $group: { _id: '$family', n: { $sum: 1 } } }]);
    const pending = await this.trades.aggregate([{ $match: { status: 'pending' } }, { $group: { _id: '$family', n: { $sum: 1 } } }]);
    const openBy = new Map<string, number>(open.map((x: any) => [x._id, x.n]));
    const pendBy = new Map<string, number>(pending.map((x: any) => [x._id, x.n]));
    const fams = new Set<string>([...this.tiers.benchDaily().map(familyOfCfg), ...closed.map((c) => c.family)]);
    const rows = [...fams].map((family) => {
      const cfgs = ALL_DAILY.filter((c) => familyOfCfg(c) === family);
      const s = statsOf(closed.filter((c) => c.family === family));
      return {
        family, name: cfgs[0]?.short ?? family, strategies: cfgs.map(strategyKey), tier: this.tiers.tierOf(family), since: this.tiers.row(family).since,
        closed: s.n, open: openBy.get(family) ?? 0, pending: pendBy.get(family) ?? 0, avgR: s.meanR, shrunkR: s.shrunkR, winRate: s.winRate,
      };
    }).filter((r) => r.tier === 'bench');
    const st = await this.state.findById('bench').lean<any>();
    return { lastProcessedDate: st?.lastProcessedDate ?? null, bench: rows };
  }

  async recent(limit = 100) {
    return this.trades.find({}).sort({ updatedAt: -1 }).limit(Math.min(500, Math.max(1, limit))).lean();
  }
}
