import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { JobQueueService } from './jobs/job-queue.service';
import { etParts } from './market-time';
import { PORTFOLIO_ACCOUNT } from './core/portfolio';
import { ClosedTrade, computeWeights, diffWeights, Multiplier, multiplierFor, NO_SECTOR, Selection, selectionFor, WEIGHTING_V1, weightingKey, WeightTable } from './core/weighting';

const TICK_MS = 10 * 60e3;
export const WEIGHTING_SETTING = 'weighting';
export type WeightingMode = 'on' | 'off';

/** Most recent Friday on or before an ET date (YYYY-MM-DD). */
export function fridayOnOrBefore(d: string): string {
  const t = Date.parse(`${d}T12:00:00Z`);
  const dow = new Date(t).getUTCDay(); // 0 Sun .. 5 Fri .. 6 Sat
  const back = (dow + 2) % 7; // Fri 0, Sat 1, Sun 2, Mon 3 ...
  return new Date(t - back * 864e5).toISOString().slice(0, 10);
}
/**
 * The weekly slot that is due at `now` (America/New_York), or null: Friday from 7 PM ET (after the nightly job), and
 * Saturday / Sunday as a catch-up if the API was down Friday evening. The dedupe key makes it run once per week.
 */
export function dueSlot(now = new Date()): string | null {
  const p = etParts(now);
  if (p.weekday === 'Fri' && p.hour >= 19) return p.date;
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return fridayOnOrBefore(p.date);
  return null;
}

/**
 * strategy_weighting@1.0.0 (docs/strategy-weighting.md). Keeps the latest weight table in memory for sizing, recomputes
 * it once a week (Friday after the close, queue job `weights_recompute`) or on request (POST /api/lquid/weights/recompute),
 * and stores every table with its inputs in lq_strategy_weights (append-only). Kill switch: WEIGHTING_V1.enabled
 * (config) or lq_settings { _id: 'weighting', mode: 'off' } (in the app) => every multiplier is 1.0.
 */
@Injectable()
export class WeightingService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Weighting');
  private timer: NodeJS.Timeout | null = null;
  private table: WeightTable | null = null;
  private tableMeta: { id?: string; computedAt?: Date; slot?: string } = {};
  private sectorOf = new Map<string, string>();
  private modeDb: WeightingMode | null = null;
  private selDb: WeightingMode | null = null;
  private loading: Promise<void> | null = null;

  constructor(
    @InjectModel('StrategyWeights') private readonly weights: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('Company') private readonly companies: Model<any>,
    @InjectModel('Setting') private readonly settings: Model<any>,
    @Optional() @Inject(JobQueueService) private readonly queue?: JobQueueService,
  ) {}

  onModuleInit() {
    this.queue?.register<{ slot: string; reason?: string }, any>('weights_recompute', {
      lane: 'weights',
      maxFailures: 3,
      handler: (p) => this.recompute(p.reason ?? `weekly ${p.slot}`, p.slot),
      summarize: (r) => ({ key: r?.key, trades: r?.inputs?.trades, changes: r?.changes?.length ?? 0 }),
    });
    if (process.env.NODE_ENV === 'test') return;
    this.ready().catch(() => null);
    if (process.env.LQUID_SCHEDULER === 'off') return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), TICK_MS);
    setTimeout(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), 90_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Load (once) the latest table, the sector map and the switch. Sizing callers await this before a pass. */
  ready(): Promise<void> {
    if (!this.loading) this.loading = this.load().catch((e) => { this.loading = null; this.log.warn(`load: ${(e as Error).message}`); });
    return this.loading;
  }

  async load() {
    const [doc, comps, set] = await Promise.all([
      this.weights.findOne({}).sort({ computedAt: -1 }).lean<any>(),
      this.companies.find({}, { symbol: 1, sector: 1 }).lean<any[]>(),
      this.settings.findOne({ _id: WEIGHTING_SETTING }).lean<any>(),
    ]);
    this.sectorOf = new Map((comps ?? []).filter((c) => c?.symbol && c?.sector).map((c) => [String(c.symbol), String(c.sector)]));
    this.modeDb = set?.mode === 'off' ? 'off' : set?.mode === 'on' ? 'on' : null;
    this.selDb = set?.selection === 'off' ? 'off' : set?.selection === 'on' ? 'on' : null;
    if (doc?.table) { this.table = doc.table; this.tableMeta = { id: String(doc._id), computedAt: doc.computedAt, slot: doc.slot }; }
  }

  async tick(now = new Date()) {
    // refresh the switch and sectors every tick (cheap), so an in-app change is picked up within 10 minutes
    this.loading = null;
    await this.ready();
    if (!this.queue) return;
    if (!(await this.weights.exists({}))) { await this.queue.enqueue('weights_recompute', { slot: 'init', reason: 'first table' }, 'weights:init'); return; }
    // a new config version (for example 1.1.0 adding the selection tilt) gets its own audited table right away
    if (this.table && this.table.key !== weightingKey()) { await this.queue.enqueue('weights_recompute', { slot: `v${WEIGHTING_V1.version}`, reason: `config ${weightingKey()}` }, `weights:key:${weightingKey()}`); return; }
    const slot = dueSlot(now);
    if (slot) await this.queue.enqueue('weights_recompute', { slot }, `weights:${slot}`);
  }

  /** Whether multipliers are live: config switch AND the in-app switch (off wins). */
  on(): boolean { return WEIGHTING_V1.enabled && this.modeDb !== 'off'; }
  /** Whether the entry-selection tilt is live: the size switch AND the selection switch AND config (off wins). */
  selOn(): boolean { return this.on() && WEIGHTING_V1.selection.enabled && this.selDb !== 'off'; }
  sector(symbol: string): string { return this.sectorOf.get(symbol) ?? NO_SECTOR; }

  /** Synchronous lookup for sizing (call ready() once before a pass). 1.0 until a table with enough trades exists. */
  multiplier(sleeveId: string, symbol: string): Multiplier { return multiplierFor(this.table, sleeveId, this.sector(symbol), this.on()); }
  mult(sleeveId: string, symbol: string): number { return this.multiplier(sleeveId, symbol).mult; }
  /** Entry-selection decision for one candidate (neutral until there is enough data). Call ready() once before a pass. */
  selection(sleeveId: string, symbol: string, score: number | null | undefined): Selection & { on: boolean; table: string | null; key: string } {
    const x = selectionFor(this.table, sleeveId, this.sector(symbol), symbol, score, this.selOn());
    return { ...x, on: this.selOn(), table: this.tableMeta.id ?? null, key: weightingKey() };
  }
  /** compact record stored on the order / position sizing */
  record(sleeveId: string, symbol: string) {
    const m = this.multiplier(sleeveId, symbol);
    return { mult: m.mult, strategy: m.strategy, tilt: m.tilt, sector: m.sector, on: this.on(), table: this.tableMeta.id ?? null, key: weightingKey() };
  }

  /** The forward paper trades the table is built from: closed positions of the shared portfolio since PORTFOLIO_START. */
  async closedTrades(): Promise<ClosedTrade[]> {
    const rows = await this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'closed', exitDate: { $gte: WEIGHTING_V1.since } }, { strategyId: 1, symbol: 1, r: 1, exitDate: 1 }).lean<any[]>();
    return rows.filter((r) => Number.isFinite(r?.r)).map((r) => ({ strategyId: String(r.strategyId), symbol: String(r.symbol), r: Number(r.r), exitDate: String(r.exitDate ?? ''), sector: this.sector(String(r.symbol)) }));
  }

  /** Recompute and store a new table (append-only). Returns the stored document. */
  async recompute(reason: string, slot = `manual:${new Date().toISOString()}`) {
    this.loading = null;
    await this.ready();
    const trades = await this.closedTrades();
    const table = computeWeights(trades);
    const prev = this.table;
    const changes = diffWeights(prev, table);
    const doc = {
      key: weightingKey(), slot, reason, computedAt: new Date(), config: { ...WEIGHTING_V1 }, mode: this.on() ? 'on' : 'off',
      inputs: { trades: trades.length, since: WEIGHTING_V1.since, account: PORTFOLIO_ACCOUNT, lastExit: trades.reduce((m, t) => (t.exitDate && t.exitDate > m ? t.exitDate : m), '') || null },
      table, changes, prevId: this.tableMeta.id ?? null,
    };
    const saved = await this.weights.create(doc);
    this.table = table;
    this.tableMeta = { id: String(saved._id), computedAt: doc.computedAt, slot };
    this.log.log(`weights ${slot}: ${trades.length} trades, ${changes.length ? changes.join('; ') : 'no change'}`);
    return { ...doc, _id: String(saved._id) };
  }

  /** part: 'all' (size and selection), or 'selection' (only the entry-selection tilt; size stays as it is) */
  async setMode(mode: string, by: string, part: string = 'all') {
    if (mode !== 'on' && mode !== 'off') throw new Error('mode must be on or off');
    if (part !== 'all' && part !== 'selection') throw new Error("part must be all or selection");
    const set = part === 'selection' ? { selection: mode } : { mode, selection: mode };
    await this.settings.updateOne({ _id: WEIGHTING_SETTING }, { $set: { ...set, by, at: new Date() } }, { upsert: true });
    if (part !== 'selection') this.modeDb = mode;
    this.selDb = mode;
    this.log.warn(`weighting ${part} set to ${mode} by ${by}`);
    return this.overview();
  }

  /** What the Trades page and the weekly review read. */
  async overview() {
    await this.ready();
    const n = await this.weights.countDocuments({});
    const t = this.table;
    return {
      key: weightingKey(), on: this.on(), configEnabled: WEIGHTING_V1.enabled, mode: this.modeDb ?? 'on',
      config: WEIGHTING_V1, computedAt: this.tableMeta.computedAt ?? null, slot: this.tableMeta.slot ?? null, tables: n,
      trades: t?.trades ?? 0,
      strategies: Object.entries(t?.strategies ?? {}).map(([family, s]) => ({ family, ...s, effective: this.on() ? s.weight : 1 })),
      sectors: Object.entries(t?.sectors ?? {}).flatMap(([family, m]) => Object.entries(m).filter(([, c]) => c.tilt !== 1).map(([sector, c]) => ({ family, sector, ...c }))),
      selection: {
        on: this.selOn(), mode: this.selDb ?? 'on', config: WEIGHTING_V1.selection,
        cells: Object.entries(t?.selection ?? {}).flatMap(([family, f]) => [
          ...Object.entries(f.sector ?? {}).filter(([, c]) => c.shift !== 0).map(([key, c]) => ({ family, level: 'sector', key, ...c })),
          ...Object.entries(f.stock ?? {}).filter(([, c]) => c.shift !== 0).map(([key, c]) => ({ family, level: 'stock', key, ...c })),
        ]),
      },
    };
  }

  async history(limit = 12) {
    return this.weights.find({}, { key: 1, slot: 1, reason: 1, computedAt: 1, mode: 1, inputs: 1, changes: 1 }).sort({ computedAt: -1 }).limit(Math.min(52, Math.max(1, limit))).lean();
  }
}
