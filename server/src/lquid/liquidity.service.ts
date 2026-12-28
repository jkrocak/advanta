import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { closeUtc } from './core/news';
import { hourlyBars } from './core/hourlyCache';
import type { IBar } from './core/intraday';
import type { Bar } from './core/types';
import { LIQ_READ_RULES, LIQ_TFS, LiqTf, LiquidityReading, readLiquidity } from './core/liquidity-read';
import { PORTFOLIO_ACCOUNT } from './core/portfolio';

/**
 * LQ-18 (docs/LIQUIDITY-CHECK.md): records the liquidity reading and its shadow verdict on every new buy signal and
 * logs it in lq_liquidity_reads (append-only). It never blocks, resizes or changes an order; the callers only store the
 * result on the order's record-only context. The switch lives in lq_settings (_id 'liquidity': shadow | off, default
 * shadow) with the env fallback LQUID_LIQUIDITY=off; off wins. Off stops new readings and leaves the history.
 */
export type LiquidityMode = 'shadow' | 'off';
const asMode = (x: unknown): LiquidityMode | null => { const s = String(x ?? '').trim().toLowerCase(); return s === 'off' || s === 'shadow' ? s : null; };
const SETTING_ID = 'liquidity';

export interface StoredLiquidity extends Partial<LiquidityReading> {
  v: string;
  mode: LiquidityMode;
  /** always false: the verdict is recorded, never applied */
  enforced: false;
  key: string;
  error?: string;
}
export interface LiquidityArgs {
  account: string;
  strategyId: string;
  symbol: string;
  signalDate: string;
  signalT?: number;
  refPrice?: number;
  /** the instant of the decision; nothing that ended after it is read */
  asOfMs: number;
  /** completed daily bars up to the decision (read from storage when not given) */
  daily?: Bar[];
}

@Injectable()
export class LiquidityService {
  private readonly log = new Logger('Liquidity');
  private modeCache: { at: number; value: { mode: LiquidityMode; env: LiquidityMode | null; db: LiquidityMode | null } } | null = null;
  private h1Cache: { at: number; docs: Map<string, IBar[]> } | null = null;

  constructor(
    @InjectModel('LiquidityRead') private readonly reads: Model<any>,
    @InjectModel('Setting') private readonly settings: Model<any>,
    @InjectModel('IntradayBars') private readonly barsModel: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @Inject(LquidDataService) private readonly data: Pick<LquidDataService, 'getBars'>,
  ) {}

  /* ---------------- switch ---------------- */
  async mode() {
    if (this.modeCache && Date.now() - this.modeCache.at < 10_000) return this.modeCache.value;
    const env = asMode(process.env.LQUID_LIQUIDITY);
    let db: LiquidityMode | null = null;
    try { db = asMode((await this.settings.findOne({ _id: SETTING_ID }).lean<any>())?.mode); } catch (e) { this.log.warn(`mode read failed: ${(e as Error).message}`); }
    const value = { mode: (env === 'off' || db === 'off' ? 'off' : 'shadow') as LiquidityMode, env, db };
    this.modeCache = { at: Date.now(), value };
    return value;
  }

  async setMode(mode: string, by: string) {
    const m = asMode(mode);
    if (!m) throw new Error('mode must be shadow or off');
    await this.settings.updateOne({ _id: SETTING_ID }, { $set: { mode: m, by, at: new Date() } }, { upsert: true });
    this.modeCache = null;
    this.log.warn(`liquidity reading set to ${m} by ${by}`);
    return this.mode();
  }

  /* ---------------- the reading ---------------- */
  static keyOf(a: Pick<LiquidityArgs, 'account' | 'strategyId' | 'symbol' | 'signalDate' | 'signalT'>) {
    return [a.account, a.strategyId, a.symbol, a.signalDate, a.signalT ?? ''].join('|');
  }

  /** the intraday job's stored 1h bars (one shared copy; re-read at most once a minute within a pass) */
  private async h1(symbol: string): Promise<IBar[] | null> {
    if (!this.h1Cache || Date.now() - this.h1Cache.at > 60_000) this.h1Cache = { at: Date.now(), docs: await hourlyBars(this.barsModel, '1h') };
    return this.h1Cache.docs.get(symbol) ?? null;
  }

  /** Compute a reading as of an instant. Writes nothing. */
  async evaluate(symbol: string, asOfMs: number, daily?: Bar[]): Promise<LiquidityReading> {
    const d = daily ?? (await this.data.getBars(symbol)).filter((b) => closeUtc(b.d) <= asOfMs);
    let h1: IBar[] | null = null;
    try { h1 = await this.h1(symbol); } catch (e) { this.log.warn(`1h bars for ${symbol}: ${(e as Error).message}`); }
    return readLiquidity({ symbol, asOfMs, daily: d, h1 });
  }

  /**
   * Record the reading for one buy signal. Idempotent (a re-run gets the logged reading back). Returns null when the
   * switch is off. Never throws: a failure is recorded as an error note, and the order goes on exactly as it would have.
   */
  async record(a: LiquidityArgs): Promise<StoredLiquidity | null> {
    let mode: LiquidityMode = 'shadow';
    const key = LiquidityService.keyOf(a);
    try {
      mode = (await this.mode()).mode;
      if (mode === 'off') return null;
      const have = await this.reads.findOne({ key }).lean<any>();
      if (have?.stored) return have.stored as StoredLiquidity;
      const r = await this.evaluate(a.symbol, a.asOfMs, a.daily);
      const stored: StoredLiquidity = { ...r, mode, enforced: false, key };
      await this.reads.create({
        key, account: a.account, strategyId: a.strategyId, symbol: a.symbol, signalDate: a.signalDate, signalT: a.signalT ?? null, refPrice: a.refPrice ?? null,
        verdict: r.verdict, higher: r.higher, lower: r.lower, overall: r.overall, alignment: r.alignment, mode, rules: LIQ_READ_RULES.version, asOf: new Date(a.asOfMs), stored,
      });
      return stored;
    } catch (e) {
      this.log.warn(`liquidity reading failed on ${a.symbol}: ${(e as Error).message}`);
      return { v: LIQ_READ_RULES.version, mode, enforced: false, key, error: (e as Error).message };
    }
  }

  /* ---------------- the review (read-only) ---------------- */
  /**
   * Forward trades with a reading, against their results: by verdict, by alignment, by strategy and by each timeframe's
   * direction. Win rate and average return of closed trades; open ones are counted. Reads only.
   */
  async review() {
    const m = await this.mode();
    const [rows, counts, recent] = await Promise.all([
      this.positions.find({ account: PORTFOLIO_ACCOUNT, 'context.liquidity.v': { $exists: true } }, { symbol: 1, strategyId: 1, entry: 1, exit: 1, pnl: 1, r: 1, shares: 1, status: 1, entryDate: 1, exitDate: 1, 'context.liquidity': 1 }).lean<any[]>(),
      this.reads.aggregate([{ $group: { _id: '$verdict', n: { $sum: 1 } } }]),
      this.reads.find({}, { stored: 0 }).sort({ createdAt: -1 }).limit(40).lean<any[]>(),
    ]);
    type Cell = { n: number; closed: number; wins: number; sumRet: number; open: number };
    const cell = (): Cell => ({ n: 0, closed: 0, wins: 0, sumRet: 0, open: 0 });
    const add = (map: Record<string, Cell>, k: string, ret: number | null) => {
      const c = (map[k] ??= cell());
      c.n++;
      if (ret == null) c.open++;
      else { c.closed++; c.sumRet += ret; if (ret > 0) c.wins++; }
    };
    const byVerdict: Record<string, Cell> = {}, byAlign: Record<string, Cell> = {}, byStrategy: Record<string, Record<string, Cell>> = {};
    const byTf: Record<LiqTf, Record<string, Cell>> = { month: {}, week: {}, day: {}, '4h': {}, '1h': {} };
    const trades: any[] = [];
    for (const p of rows) {
      const L = p.context?.liquidity;
      if (!L || L.error) continue;
      const ret = p.status === 'closed' && p.entry > 0 && p.exit > 0 ? p.exit / p.entry - 1 : null;
      add(byVerdict, L.verdict, ret);
      add(byAlign, L.alignment, ret);
      add((byStrategy[p.strategyId] ??= {}), L.verdict, ret);
      for (const tf of LIQ_TFS) { const t = L.tfs?.[tf]; add(byTf[tf], t?.status === 'ok' ? t.direction : 'not read', ret); }
      trades.push({ symbol: p.symbol, strategyId: p.strategyId, entryDate: p.entryDate, exitDate: p.exitDate ?? null, status: p.status, retPct: ret == null ? null : Math.round(ret * 1e4) / 100, r: p.r ?? null, verdict: L.verdict, alignment: L.alignment, higher: L.higher, lower: L.lower, dirs: Object.fromEntries(LIQ_TFS.map((tf) => [tf, L.tfs?.[tf]?.status === 'ok' ? L.tfs[tf].direction : null])) });
    }
    const out = (c: Cell) => ({ n: c.n, closed: c.closed, open: c.open, winRate: c.closed ? Math.round((c.wins / c.closed) * 1000) / 10 : null, avgRetPct: c.closed ? Math.round((c.sumRet / c.closed) * 1e4) / 100 : null });
    const outMap = (mp: Record<string, Cell>) => Object.fromEntries(Object.entries(mp).map(([k, c]) => [k, out(c)]));
    const readCounts: Record<string, number> = { pass: 0, caution: 0, would_veto: 0, total: 0 };
    for (const r of counts) { readCounts[r._id] = r.n; readCounts.total += r.n; }
    trades.sort((a, b) => String(b.entryDate).localeCompare(String(a.entryDate)));
    return {
      version: LIQ_READ_RULES.version, mode: m.mode, env: m.env, db: m.db, reads: readCounts,
      byVerdict: outMap(byVerdict), byAlignment: outMap(byAlign),
      byStrategy: Object.fromEntries(Object.entries(byStrategy).map(([k, mp]) => [k, outMap(mp)])),
      byTimeframe: Object.fromEntries(LIQ_TFS.map((tf) => [tf, outMap(byTf[tf])])),
      trades: trades.slice(0, 200),
      recent: recent.map((r) => ({ strategyId: r.strategyId, symbol: r.symbol, signalDate: r.signalDate, refPrice: r.refPrice, verdict: r.verdict, higher: r.higher, lower: r.lower, alignment: r.alignment, createdAt: r.createdAt })),
    };
  }
}
