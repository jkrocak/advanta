import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { periodBars } from './core/cipher';
import { Block, htfLabel, initialState, MachineState, PHASE_SM_VERSION, rawReads, stepMachine, Timeframe, TF_SPECS } from './core/phase-machine';

/** Approval / lock date (Jeremy, t2317u). Blocks that ended on or before it are seeded history, not forward data. */
export const PHASE_LOCK_DATE = '2026-12-02';
/** How far back the daily machine is seeded the first time (weekly / monthly use all completed bars). */
const SEED_DAILY_BARS = 500;
const HISTORY_N = 12;
const TFS: Timeframe[] = ['day', 'week', 'month'];

/**
 * Runs the phase state machine for every symbol and timeframe, persists the state, and writes completed blocks
 * to an append-only block ledger (lq_phase_blocks). Record only: no strategy reads any of this.
 */
@Injectable()
export class PhaseService {
  private readonly log = new Logger('Phase');
  constructor(
    private readonly data: LquidDataService,
    @InjectModel('PhaseState') private readonly states: Model<any>,
    @InjectModel('PhaseBlock') private readonly blocks: Model<any>,
  ) {}

  /** Advance every symbol; returns counts. Errors per symbol are logged and counted, never thrown. */
  async updateAll(symbols: string[]) {
    const t0 = Date.now();
    const out = { symbols: 0, seeded: 0, newBlocks: 0, failed: [] as string[] };
    for (const s of symbols) {
      try {
        const r = await this.update(s);
        out.symbols++;
        out.seeded += r.seeded;
        out.newBlocks += r.newBlocks;
      } catch (e) {
        out.failed.push(s);
        this.log.warn(`${s}: ${(e as Error).message}`);
      }
    }
    this.log.log(`phase machine: ${out.symbols} symbols, ${out.newBlocks} new blocks (${out.seeded} seeded tf), ${out.failed.length} failed, ${Date.now() - t0} ms`);
    return { ...out, ms: Date.now() - t0 };
  }

  async update(symbol: string) {
    const daily = await this.data.getBars(symbol);
    let seeded = 0, newBlocks = 0;
    for (const tf of TFS) {
      const spec = TF_SPECS[tf];
      const tb = tf === 'day' ? daily : periodBars(daily, tf);
      const doc = await this.states.findOne({ symbol, tf, version: PHASE_SM_VERSION }).lean<any>();
      if (tb.length < spec.minBars) {
        await this.states.updateOne({ symbol, tf, version: PHASE_SM_VERSION }, { $set: { available: false, bars: tb.length, minBars: spec.minBars, state: null, open: null } }, { upsert: true });
        continue;
      }
      const st0: MachineState = doc?.state ?? initialState();
      const isSeed = !doc?.state;
      let from = isSeed ? (tf === 'day' ? Math.max(0, tb.length - SEED_DAILY_BARS) : 0) : tb.findIndex((b) => b.d > st0.lastDate!);
      if (from < 0) continue; // nothing new
      const { reads, ind } = rawReads(tb, spec, from);
      const r = stepMachine(st0, reads, tb, from, ind, tf, spec.dwell);
      if (r.completed.length) {
        // one round trip per symbol/timeframe; $setOnInsert keeps ledger rows write-once
        await this.blocks.bulkWrite(
          r.completed.map((b) => ({
            updateOne: {
              filter: { symbol, tf, version: PHASE_SM_VERSION, start: b.start },
              update: { $setOnInsert: { ...b, symbol, version: PHASE_SM_VERSION, seeded: isSeed, beforeLock: b.end <= PHASE_LOCK_DATE } },
              upsert: true,
            },
          })),
          { ordered: false },
        );
        newBlocks += r.completed.length;
      }
      await this.states.updateOne({ symbol, tf, version: PHASE_SM_VERSION }, { $set: { available: true, bars: tb.length, minBars: spec.minBars, state: r.state, open: r.open } }, { upsert: true });
      if (isSeed) seeded++;
    }
    return { seeded, newBlocks };
  }

  /** Current state per timeframe plus the last 12 blocks (phase history log). */
  async history(symbol: string) {
    const [sts, bl] = await Promise.all([
      this.states.find({ symbol, version: PHASE_SM_VERSION }).lean<any[]>(),
      this.blocks.find({ symbol, version: PHASE_SM_VERSION }).sort({ start: -1 }).limit(HISTORY_N * 3).lean<any[]>(),
    ]);
    const byTf: Record<string, any> = {};
    for (const tf of TFS) {
      const s = sts.find((x) => x.tf === tf);
      const blocks = bl.filter((b) => b.tf === tf).slice(0, HISTORY_N).map(clean);
      byTf[tf] = s?.available ? { available: true, phase: s.state.phase, since: s.state.since, candidate: s.state.candidate, candidateCount: s.state.count, dwell: TF_SPECS[tf].dwell, lastDate: s.state.lastDate, open: s.open ? clean(s.open) : null, blocks } : { available: false, bars: s?.bars ?? 0, minBars: TF_SPECS[tf].minBars, blocks: [] };
    }
    const top = byTf.month.available ? byTf.month.phase : byTf.week.available ? byTf.week.phase : null;
    const label = byTf.day.available ? htfLabel(byTf.day.phase, byTf.week.available ? byTf.week.phase : top) : null;
    return { version: PHASE_SM_VERSION, lockDate: PHASE_LOCK_DATE, htfLabel: label, timeframes: byTf };
  }

  /** Compact record-only snapshot for ctx_v1: phase + since per timeframe and the last 3 completed daily phases. */
  async snapshot(symbol: string) {
    try {
      const h = await this.history(symbol);
      const t = h.timeframes;
      const one = (x: any) => (x.available ? { phase: x.phase, since: x.since, candidate: x.candidate ?? null } : 'n/a');
      return { version: h.version, day: one(t.day), week: one(t.week), month: one(t.month), htfLabel: h.htfLabel, lastDaily: t.day.blocks.slice(0, 3).map((b: any) => ({ phase: b.phase, start: b.start, end: b.end, bars: b.bars })) };
    } catch {
      return null;
    }
  }

  /** Block-ledger counts (for the daily log / review routine). */
  async ledgerStats() {
    const rows = await this.blocks.aggregate([{ $match: { version: PHASE_SM_VERSION } }, { $group: { _id: { tf: '$tf', phase: '$phase', forward: { $not: ['$beforeLock'] } }, n: { $sum: 1 } } }]);
    return rows.map((r: any) => ({ tf: r._id.tf, phase: r._id.phase, forward: r._id.forward, n: r.n }));
  }
}

function clean(b: Block & Record<string, any>) {
  const { _id, __v, createdAt, updatedAt, ...rest } = b as any;
  return rest;
}
