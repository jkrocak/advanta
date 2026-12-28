import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { derive4h, dueKey, IBar, mergeBars, parseYahooHourly, Rung } from './core/intraday';
import { hourlyBars } from './core/hourlyCache';
import { controlOrders, LAccount, LOrder, LPos, stepAccount } from './core/ladder-engine';
import { ACTIVE_LADDER, LADDER, LadderConfig, ladderKey } from './core/ladder-config';
import { COUNTERPART_LIVE_FROM, computeCounterparts } from './core/counterpart';
import { computeIndicators, IndicatorSet } from './core/indicators';
import { evaluate, makeContext, SignalContext } from './core/strategies';
import { etParts } from './market-time';
import { EarningsService } from './earnings.service';
import { NewsService } from './news.service';
import { LquidDataService } from './lquid-data.service';
import { PhaseService } from './phase.service';
import { UNIVERSE } from './lquid.config';
import { DAILY_IDS, PaperService } from './paper.service';
import { ALAB_CHANNEL_V2 } from './core/alab-channel-v2';
import { JobQueueService } from './jobs/job-queue.service';
import { atomic } from './jobs/atomic';
import { SkepticService } from './skeptic.service';
import { WeightingService } from './weighting.service';
import { LiquidityService } from './liquidity.service';
import { skepticSizing } from './core/skeptic';
import { Book, bookEquity, drawdownCheck, Holding, PORTFOLIO_ACCOUNT, PORTFOLIO_ALLOC_V1, sizeEntry, withPortfolioLock } from './core/portfolio';

const TF = '1h';
const SEED_RANGE = '1y';
const INCR_RANGE = '5d';
const KEEP_MS = 400 * 864e5;
const TAIL_READ = 120; // stored bars read back per refresh (5 days of fresh bars is about 35)
const SPACING_MS = 400; // polite: one Yahoo call at a time, 0.4 s apart
const TICK_MS = 5 * 60e3;
const MAX_ATTEMPTS = 3;
const HELD_STALE_MS = 3 * 24 * 3600e3; // a symbol whose last bar is this much older than the newest is left out of the cutoff

class RateLimited extends Error {}

/**
 * Timeframe ladder, first rungs (1h, and 4h built from it). Market-hours loop beside the nightly job:
 * every 5 minutes on weekdays it checks whether a 1h bar has closed (plus a 2-minute data delay), then
 * (1) refreshes Yahoo 1h bars for the universe, politely, with 429 back-off, and
 * (2) advances the ladder paper accounts bar by bar up to the latest timestamp every live symbol has (so a failed
 *     fetch can delay processing but never skips a bar for a held stock).
 * Runs are recorded in lq_job_runs as name 'intraday'. Paper only.
 */
@Injectable()
export class IntradayService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Intraday');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly data: LquidDataService,
    private readonly earnings: EarningsService,
    private readonly news: NewsService,
    private readonly phase: PhaseService,
    private readonly paper: PaperService,
    @InjectModel('IntradayBars') private readonly barsModel: Model<any>,
    @InjectModel('JobRun') private readonly runs: Model<any>,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('Ledger') private readonly ledger: Model<any>,
    @InjectModel('EquitySnapshot') private readonly equity: Model<any>,
    @Optional() private readonly queue?: JobQueueService,
    @Optional() private readonly skeptic?: SkepticService,
    @Optional() @Inject(WeightingService) private readonly weighting?: WeightingService,
    @Optional() @Inject(LiquidityService) private readonly liquidity?: LiquidityService,
  ) {}

  onModuleInit() {
    // job type 'intraday' (docs/JOBS.md): the hourly pass, its ladder step and the counterpart update
    this.queue?.register<{ key: string }, any>('intraday', {
      handler: (p) => this.runPass(p.key),
      failedIf: (r) => (r?.status === 'error' ? r.error ?? 'error' : r?.status === 'busy' ? 'busy' : null),
      summarize: (r) => ({ status: r?.status, key: r?.key, runId: r?._id ? String(r._id) : undefined, cutoff: r?.summary?.ladder?.cutoff, bars: r?.summary?.refresh?.ok }),
    });
    if (process.env.LQUID_INTRADAY === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.error(e.message)), TICK_MS);
    setTimeout(() => this.tick().catch((e) => this.log.error(e.message)), 20000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    const seeded = await this.barsModel.countDocuments({ tf: TF });
    const key = dueKey() ?? (seeded < UNIVERSE.length / 2 ? `seed ${etParts().date}` : null);
    if (!key) return;
    if (await this.runs.findOne({ name: 'intraday', key, status: { $in: ['ok', 'running'] } }).lean()) return;
    const tries = await this.runs.countDocuments({ name: 'intraday', key, status: { $ne: 'interrupted' } });
    if (tries >= MAX_ATTEMPTS) return;
    if (this.queue) await this.queue.enqueue('intraday', { key }, `intraday:${key}:${tries}`);
    else await this.runPass(key);
  }

  get busy() {
    return this.running;
  }

  /** One pass: refresh bars, then advance the ladder accounts. Also callable from the API. */
  async runPass(key = dueKey() ?? `manual ${new Date().toISOString()}`) {
    if (this.running) return { status: 'busy' };
    this.running = true;
    const run = await this.runs.create({ name: 'intraday', key, status: 'running', startedAt: new Date() });
    try {
      const refresh = await this.refresh(UNIVERSE);
      const ladder = await this.processLadder();
      run.summary = { refresh, ladder };
      run.status = refresh.rateLimited ? 'partial' : 'ok';
      this.log.log(`intraday ${key}: ${run.status}; bars ${refresh.ok} ok / ${refresh.failed.length} failed; processed to ${ladder.cutoff}`);
    } catch (e) {
      run.status = 'error';
      run.error = (e as Error).message;
      this.log.error(`intraday ${key} failed: ${run.error}`);
    } finally {
      run.finishedAt = new Date();
      await run.save();
      this.running = false;
    }
    return run.toObject();
  }

  private async fetchHourly(symbol: string, range: string): Promise<IBar[]> {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=60m`;
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await axios.get(url, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
        return parseYahooHourly(res.data, Date.now());
      } catch (e: any) {
        if (e?.response?.status !== 429) throw e;
        if (attempt >= 2) throw new RateLimited('HTTP 429');
        await new Promise((r) => setTimeout(r, attempt === 0 ? 15000 : 45000));
      }
    }
  }

  /** Incremental 1h refresh (seed = 1 year for symbols without data). Stops the batch on repeated 429s. */
  async refresh(symbols: string[]) {
    const t0 = Date.now();
    const failed: string[] = [];
    let ok = 0, seeded = 0, rateLimited = false;
    const docs = new Map((await this.barsModel.find({ tf: TF }, { symbol: 1, lastT: 1 }).lean<any[]>()).map((d) => [d.symbol, d]));
    for (const s of symbols) {
      if (rateLimited) { failed.push(s); continue; }
      try {
        const have = docs.get(s);
        const fresh = await this.fetchHourly(s, have ? INCR_RANGE : SEED_RANGE);
        if (!fresh.length) throw new Error('no bars');
        // Dec 21 (traffic only, same stored result): the stored year of bars is no longer read and rewritten whole every
        // hour. mergeBars keeps every stored bar and lets a fresh bar replace one with the same time, so bars older than
        // the first fresh bar never change: read only the stored tail from there, merge it with the fresh bars, and in
        // one update keep the untouched head (trimmed to KEEP_MS as before) and append the merged tail.
        const cut = Date.now() - KEEP_MS;
        const first = Math.min(...fresh.map((b) => b.t));
        const tailDoc = have ? await this.barsModel.findOne({ symbol: s, tf: TF }, { bars: { $slice: -TAIL_READ } }).lean<any>() : null;
        const tail: IBar[] = tailDoc?.bars ?? [];
        if (have && tail.length >= TAIL_READ && tail[0].t >= first) {
          // the fresh bars reach further back than the tail we read: the old way (whole document)
          const old = (await this.barsModel.findOne({ symbol: s, tf: TF }, { bars: 1 }).lean<any>())?.bars ?? [];
          const merged = mergeBars(old, fresh).filter((b) => b.t >= cut);
          await this.barsModel.updateOne({ symbol: s, tf: TF }, { $set: { bars: merged, lastT: merged[merged.length - 1].t, lastD: merged[merged.length - 1].d, source: 'yahoo-chart-60m', updatedAt: new Date() } }, { upsert: true });
        } else if (have) {
          const mergedTail = mergeBars(tail.filter((b) => b.t >= first), fresh).filter((b) => b.t >= cut);
          const last = mergedTail[mergedTail.length - 1];
          await this.barsModel.updateOne({ symbol: s, tf: TF }, [
            { $set: {
              bars: { $concatArrays: [{ $filter: { input: { $ifNull: ['$bars', []] }, as: 'b', cond: { $and: [{ $gte: ['$$b.t', cut] }, { $lt: ['$$b.t', first] }] } } }, { $literal: mergedTail }] },
              lastT: last.t, lastD: { $literal: last.d }, source: 'yahoo-chart-60m', updatedAt: '$$NOW',
            } },
          ], { updatePipeline: true } as any);
        } else {
          const merged = mergeBars([], fresh).filter((b) => b.t >= cut);
          await this.barsModel.updateOne({ symbol: s, tf: TF }, { $set: { bars: merged, lastT: merged[merged.length - 1].t, lastD: merged[merged.length - 1].d, source: 'yahoo-chart-60m', updatedAt: new Date() } }, { upsert: true });
        }
        ok++;
        if (!have) seeded++;
      } catch (e) {
        failed.push(s);
        if (e instanceof RateLimited) rateLimited = true;
        else this.log.warn(`${s}: ${(e as Error).message}`);
      }
      await new Promise((r) => setTimeout(r, SPACING_MS));
    }
    if (rateLimited) this.log.warn(`1h refresh stopped after HTTP 429 (${failed.length} symbols not refreshed)`);
    return { ok, seeded, failed, rateLimited, ms: Date.now() - t0 };
  }

  /** Bars per symbol for a rung (1h as stored; 4h derived). */
  async series(rung: Rung): Promise<Map<string, IBar[]>> {
    const docs = await hourlyBars(this.barsModel, TF); // one shared in-memory copy, re-read when the stored bars change
    return new Map([...docs].map(([s, b]) => [s, rung === '1h' ? b : derive4h(b)]));
  }

  async status() {
    const docs = await this.barsModel.find({ tf: TF }, { symbol: 1, lastT: 1, lastD: 1, updatedAt: 1 }).lean<any[]>();
    const last: any = await this.runs.findOne({ name: 'intraday' }).sort({ startedAt: -1 }).lean();
    const lastDs = docs.map((d) => d.lastD).sort();
    return { symbols: docs.length, newestBar: lastDs[lastDs.length - 1] ?? null, oldestLastBar: lastDs[0] ?? null, lastRun: last ? { key: last.key, status: last.status, finishedAt: last.finishedAt, summary: last.summary?.refresh ? { ok: last.summary.refresh.ok, failed: last.summary.refresh.failed?.length, cutoff: last.summary.ladder?.cutoff } : null } : null, accounts: LADDER.map((c) => ({ id: c.id, key: ladderKey(c), rung: c.rung })) };
  }

  /**
   * Advance the intraday sleeves of the shared portfolio (and the random controls, which keep their own shadow
   * accounts) through completed bars up to the common cutoff. Serialized with the nightly job (one cash).
   */
  processLadder() {
    // one all-or-nothing unit: sleeve positions, orders, ledger, portfolio cash and progress, counterparts and marks
    return withPortfolioLock(() => atomic(this.accounts.db, 'intraday ladder', () => this.processLadderLocked()));
  }

  private async processLadderLocked() {
    await this.paper.ensurePortfolio();
    const P = PORTFOLIO_ACCOUNT;
    const sleeveIds = LADDER.filter((c) => c.kind === 'range_reversion').map((c) => c.id);
    const out: Record<string, any> = {};
    let cutoffD = '';
    for (const rung of ['1h', '4h'] as Rung[]) {
      const series = await this.series(rung);
      // cutoff: the newest timestamp that every live symbol already has (a failed fetch delays, never skips)
      const lasts = [...series.values()].filter((b) => b.length).map((b) => b[b.length - 1].t);
      if (!lasts.length) continue;
      const newest = Math.max(...lasts);
      const live = lasts.filter((t) => t >= newest - HELD_STALE_MS);
      const cutoff = Math.min(...live);
      const idx = new Map<string, Map<number, number>>();
      for (const [s, b] of series) idx.set(s, new Map(b.map((x, i) => [x.t, i])));
      const ctxCache = new Map<string, { ctx: SignalContext; ind: IndicatorSet }>();
      const earnings = new Map<string, any[]>();
      const ctxOf = async (s: string, cfg: LadderConfig) => {
        if (!ctxCache.has(s)) {
          const bars = series.get(s)!;
          const ind = computeIndicators(bars);
          if (!earnings.has(s)) earnings.set(s, await this.earnings.forSymbol(s));
          ctxCache.set(s, { ctx: makeContext(s, bars, ind, () => true, () => NaN, earnings.get(s)!), ind });
        }
        return ctxCache.get(s)!;
      };
      // all timestamps
      const allT = new Set<number>();
      for (const b of series.values()) for (const x of b) if (x.t <= cutoff) allT.add(x.t);
      const times = [...allT].sort((a, b) => a - b);
      const cfgs = ACTIVE_LADDER.filter((c) => c.rung === rung); // the random controls are retired (RETIRE_CONTROLS)
      const pf: any = await this.accounts.findOne({ name: P }).lean();
      const wallet = { cash: pf.cash as number };
      const accts = new Map<string, LAccount>();
      await this.weighting?.ready(); // strategy_weighting@1.0.0 (docs/strategy-weighting.md)
      for (const cfg of cfgs) accts.set(cfg.id, cfg.kind === 'range_reversion' ? await this.loadSleeve(cfg, pf, cutoff, series) : await this.loadAccount(cfg, cutoff, series));
      // the rest of the portfolio as the allocator sees it: daily positions, daily reservations, the other rung's sleeves
      const mine = new Set(cfgs.map((c) => c.id));
      const [restPos, resv] = await Promise.all([
        this.positions.find({ account: P, status: 'open', strategyId: { $nin: [...mine] } }).lean<any[]>(),
        this.orders.find({ account: P, status: 'pending', strategyId: { $in: DAILY_IDS }, 'reserved.shares': { $gt: 0 } }).lean<any[]>(),
      ]);
      const restH: Holding[] = [...restPos.map(PaperService.holdingOf), ...(resv.map(PaperService.reservationOf).filter(Boolean) as Holding[])];
      const book = (): Book => {
        const live: Holding[] = [];
        for (const id of mine) {
          if (!sleeveIds.includes(id)) continue;
          for (const p of accts.get(id)!.positions) if (p.status === 'open') live.push({ sleeve: id, symbol: p.symbol, cost: p.shares * p.entry, value: p.shares * p.lastClose, risk: p.shares * Math.max(0, p.entry - p.state.stop), intraday: true });
        }
        const holdings = [...restH, ...live];
        return { equity: bookEquity(wallet.cash, holdings), cash: wallet.cash, holdings, paused: !!pf.paused };
      };
      for (const T of times) {
        if (cfgs.every((c) => accts.get(c.id)!.lastT >= T)) continue;
        const atT = new Map<string, { bar: IBar; i: number }>();
        for (const [s, b] of series) {
          const i = idx.get(s)!.get(T);
          if (i != null) atT.set(s, { bar: b[i], i });
        }
        const leaderOrders = new Map<string, Omit<LOrder, 'status'>[]>();
        for (const cfg of cfgs) {
          const a = accts.get(cfg.id)!;
          if (a.lastT >= T) continue;
          let sigs: Omit<LOrder, 'status'>[];
          if (cfg.kind === 'range_reversion') {
            const want: string[] = [];
            a.cash = wallet.cash;
            a.paused = !!pf.paused;
            const hook = { size: (o: LOrder, entry: number) => {
              const z = sizeEntry(book(), { sleeve: cfg.id, symbol: o.symbol, entry, stop: o.plan.stop, riskPerTrade: cfg.rules.riskPerTrade, intraday: true, ...(this.weighting ? { weight: this.weighting.mult(cfg.id, o.symbol) } : {}) }, PORTFOLIO_ALLOC_V1);
              // skeptic_v1 (docs/SKEPTIC.md): an enforced REDUCE can only make the order smaller
              const r = skepticSizing({ shares: z.shares, binding: z.binding, skip: z.skip }, o.skeptic);
              return { shares: r.shares, binding: r.binding, skip: r.skip };
            } };
            stepAccount(a, T, atT, cfg.rules, cfg.plan, (s) => { want.push(s); return null; }, hook);
            wallet.cash = a.cash;
            sigs = [];
            for (const s of want) {
              const { ctx } = await ctxOf(s, cfg);
              const x = atT.get(s)!;
              const ev = evaluate(ctx, x.i, cfg.base!);
              if (ev.setup?.plan) sigs.push({ symbol: s, signalDate: x.bar.d, signalT: x.bar.t, refPrice: x.bar.c, maxEntry: ev.setup.maxEntry, score: ev.setup.score, plan: ev.setup.plan, notes: ev.setup.notes });
            }
          } else {
            stepAccount(a, T, atT, cfg.rules, cfg.plan, null);
            const lead = leaderOrders.get(cfg.leader!) ?? [];
            sigs = lead.length ? controlOrders(cfg.id, T, lead, new Map([...atT].filter(([s]) => !a.positions.some((p) => p.status === 'open' && p.symbol === s) && !a.orders.some((o) => o.status === 'pending' && o.symbol === s))), (s, i) => { const b = series.get(s)!; return computeAtrAt(b, i); }) : [];
          }
          const accepted: Omit<LOrder, 'status'>[] = [];
          for (const o of sigs) {
            // entry-selection tilt (strategy_weighting 1.1.0): only the real range sleeves; the random controls mirror their leader
            const sel = cfg.kind === 'range_reversion' ? this.weighting?.selection(cfg.id, o.symbol, o.score) : undefined;
            if (sel?.gated) {
              a.orders.push({ ...o, status: 'skipped', statusReason: `selection tilt: reward:risk ${o.score.toFixed(2)} is under the ${sel.threshold!.toFixed(2)} this strategy needs in ${sel.sector}${sel.level === 'stock' ? ` / ${o.symbol}` : ''} while its forward results there are weak`, selection: sel, dirty: true });
              a.log.push(`${a.name} ${o.signalDate} SKIP ${o.symbol}: selection tilt (${sel.level} ${sel.sector}, bar +${sel.shift})`);
              continue;
            }
            const veto = await this.newsVeto(o.symbol, atT.get(o.symbol)!.bar);
            const context: Record<string, any> = { v: 'ladder_ctx_v1', rung, bar: o.signalDate, phases: await this.phase.snapshot(o.symbol) };
            // liquidity_read (LQ-18, docs/LIQUIDITY-CHECK.md): the real range sleeves; measurement and a shadow verdict only, read at the signal bar's end; it never changes the order
            if (cfg.kind === 'range_reversion' && this.liquidity) {
              const liq = await this.liquidity.record({ account: P, strategyId: cfg.id, symbol: o.symbol, signalDate: o.signalDate, signalT: o.signalT, refPrice: o.refPrice, asOfMs: Math.min(Date.now(), o.signalT + (rung === '4h' ? 4 : 1) * 3600e3) });
              if (liq) context.liquidity = liq;
            }
            if (cfg.kind === 'range_reversion' && veto?.veto) {
              a.orders.push({ ...o, status: 'vetoed', statusReason: `news veto: ${veto.vetoReason}`, news: veto, context, dirty: true });
              a.log.push(`${a.name} ${o.signalDate} VETO ${o.symbol}: ${veto.vetoReason}`);
              continue;
            }
            // skeptic_v1 (docs/SKEPTIC.md): the real range sleeves only; decided at the signal bar's end, with nothing newer
            let skeptic: any;
            if (cfg.kind === 'range_reversion' && this.skeptic) {
              const barMs = (rung === '4h' ? 4 : 1) * 3600e3;
              skeptic = (await this.skeptic.check({ account: P, strategyId: cfg.id, symbol: o.symbol, signalDate: o.signalDate, signalT: o.signalT, refPrice: o.refPrice, livePrice: o.refPrice, stage: 'queue', asOfMs: Math.min(Date.now(), o.signalT + barMs) })) ?? undefined;
              if (skeptic?.enforced && skeptic.verdict === 'VETO') {
                a.orders.push({ ...o, status: 'vetoed', statusReason: `skeptic veto: ${skeptic.reasons[0]}`, news: veto, context, skeptic, dirty: true });
                a.log.push(`${a.name} ${o.signalDate} VETO ${o.symbol}: skeptic: ${skeptic.reasons[0]}`);
                continue;
              }
            }
            a.orders.push({ ...o, status: 'pending', news: veto, context, ...(skeptic ? { skeptic } : {}), ...(sel ? { selection: sel } : {}), notes: [...o.notes, veto ? `news: ${veto.vetoReason}` : 'news: unavailable'], dirty: true });
            accepted.push(o);
            a.log.push(`${a.name} ${o.signalDate} SIGNAL ${o.symbol} close ${o.refPrice.toFixed(2)} stop ${o.plan.stop.toFixed(2)}`);
          }
          leaderOrders.set(cfg.id, accepted);
        }
      }
      const sleeveT = { ...(pf.sleeveT ?? {}) }, sleeveD = { ...(pf.sleeveD ?? {}) };
      for (const cfg of cfgs) {
        const a = accts.get(cfg.id)!;
        if (cfg.kind === 'range_reversion') {
          await this.saveSleeve(cfg, a);
          sleeveT[cfg.id] = a.lastT;
          sleeveD[cfg.id] = a.lastDate;
        } else await this.saveAccount(cfg, a);
        out[cfg.id] = { lastProcessed: a.lastDate, log: a.log.slice(-30) };
      }
      await this.accounts.updateOne({ name: P }, { $set: { cash: wallet.cash, sleeveT, sleeveD } });
      // counterpart metric for the real trades of this rung: a record on the position only; never touches cash, orders or the sleeves
      try { out[`counterpart_${rung}`] = await this.advanceCounterparts(rung, series, cutoff); } catch (e) { this.log.warn(`counterpart ${rung}: ${(e as Error).message}`); }
      if (rung === '1h') cutoffD = [...series.values()].flatMap((b) => b.filter((x) => x.t === cutoff).map((x) => x.d))[0] ?? '';
    }
    // alab_channel@2.0.0 (docs/ALAB-CHANNEL.md): its 4-hour layer on ALAB's completed 4h bars, in this same lock and transaction
    const alab = await this.barsModel.findOne({ symbol: ALAB_CHANNEL_V2.symbol, tf: TF }, { bars: 1 }).lean<any>();
    if (alab?.bars?.length) out.alab_channel_4h = await this.paper.alab4hPass(derive4h(alab.bars as IBar[]));
    out.portfolio = await this.markPortfolio();
    return { cutoff: cutoffD, accounts: out };
  }

  /**
   * Counterpart metric (core/counterpart.ts): for the real range_reversion trades of this rung, open the logged
   * counterpart where it is missing and advance the open ones to `cutoff`. Writes only `positions.counterpart`.
   */
  private async advanceCounterparts(rung: Rung, series: Map<string, IBar[]>, cutoff: number) {
    const cfgs = LADDER.filter((c) => c.kind === 'range_reversion' && c.rung === rung);
    const ids = cfgs.map((c) => c.id);
    const P = PORTFOLIO_ACCOUNT;
    const rows = await this.positions.find({ account: P, strategyId: { $in: ids }, $or: [{ counterpart: { $exists: false } }, { counterpart: null }, { 'counterpart.status': 'open' }] }).lean<any[]>();
    if (!rows.length) return { created: 0, advanced: 0 };
    const have = await this.positions.find({ account: P, strategyId: { $in: ids }, 'counterpart.symbol': { $exists: true } }, { 'counterpart.symbol': 1, 'counterpart.entryT': 1 }).lean<any[]>();
    const taken = new Map<number, Set<string>>();
    for (const h of have) { const t = h.counterpart.entryT; if (!taken.has(t)) taken.set(t, new Set()); taken.get(t)!.add(h.counterpart.symbol); }
    const res = computeCounterparts(rows, series, cutoff, cfgs[0].rules.costPerSide, taken, (x) => x.entryT < COUNTERPART_LIVE_FROM);
    for (const r of res) await this.positions.updateOne({ _id: r._id }, { $set: { counterpart: r.counterpart } }, { timestamps: false });
    return { created: res.filter((r) => r.created).length, advanced: res.filter((r) => !r.created).length };
  }

  /** Latest 1h close as the mark for every open portfolio position (daily ones too), then the portfolio drawdown rule. */
  private async markPortfolio() {
    const P = PORTFOLIO_ACCOUNT;
    const open = await this.positions.find({ account: P, status: 'open' }).lean<any[]>();
    const series = await this.series('1h');
    for (const p of open) {
      const b = series.get(p.symbol);
      const last = b?.[b.length - 1];
      if (!last) continue;
      // never mark with a bar older than the position's own latest price
      if (p.markAt && String(p.markAt) > last.d) continue;
      if (String(p.entryDate) > last.d) continue;
      await this.positions.updateOne({ _id: p._id }, { $set: { mark: last.c, markAt: last.d } });
      p.mark = last.c;
    }
    const pf: any = await this.accounts.findOne({ name: P }).lean();
    const equity = bookEquity(pf.cash, open.map(PaperService.holdingOf));
    const hwm = Math.max(pf.hwm, equity);
    const why = !pf.paused ? drawdownCheck(equity, hwm, PORTFOLIO_ALLOC_V1) : null;
    await this.accounts.updateOne({ name: P }, { $set: { hwm, ...(why ? { paused: true, pauseReason: why } : {}) } });
    if (why) await this.ledger.create({ account: P, date: etParts().date, kind: 'note', memo: why, cashAfter: pf.cash });
    return { equity, cash: pf.cash, open: open.length };
  }

  /**
   * An intraday sleeve of the shared portfolio as an engine account (cash is the portfolio's, synced per bar).
   * Progress is saved on the portfolio doc (sleeveT / sleeveD), not on the archived per-strategy account of the same name,
   * so that account's lastProcessedDate stays at its archive bar by design.
   */
  private async loadSleeve(cfg: LadderConfig, pf: any, cutoff: number, series: Map<string, IBar[]>): Promise<LAccount> {
    const P = PORTFOLIO_ACCOUNT;
    let lastT: number | undefined = pf.sleeveT?.[cfg.id];
    let lastDate: string | undefined = pf.sleeveD?.[cfg.id];
    if (lastT == null) {
      // first pass: start where the archived per-strategy account started (forward bars only), else at the cutoff
      const start: string | undefined = pf.sleeveStart?.[cfg.id];
      const hit = start ? [...series.values()].flatMap((b) => b.filter((x) => x.d === start)).map((x) => x.t)[0] : undefined;
      lastT = hit ?? cutoff;
      lastDate = start ?? [...series.values()].flatMap((b) => b.filter((x) => x.t === cutoff).map((x) => x.d))[0] ?? '';
      if (!pf.sleeveStart?.[cfg.id]) await this.accounts.updateOne({ name: P }, { $set: { [`sleeveStart.${cfg.id}`]: lastDate } });
    }
    const [pos, ord, recentFills] = await Promise.all([
      this.positions.find({ account: P, strategyId: cfg.id, status: 'open' }).lean<any[]>(),
      this.orders.find({ account: P, strategyId: cfg.id, status: 'pending' }).lean<any[]>(),
      this.orders.find({ account: P, strategyId: cfg.id, status: 'filled' }).sort({ fillDate: -1 }).limit(60).lean<any[]>(),
    ]);
    const entries: LAccount['entries'] = {};
    for (const o of recentFills) {
      const e = (entries[String(o.fillDate).slice(0, 10)] ??= { total: 0, bySym: {} });
      e.total++;
      e.bySym[o.symbol] = (e.bySym[o.symbol] ?? 0) + 1;
    }
    return { name: cfg.id, cash: pf.cash, hwm: pf.hwm, paused: !!pf.paused, pauseReason: pf.pauseReason ?? null, lastT, lastDate: lastDate ?? '', positions: pos.map((p) => ({ ...p, partials: p.partials ?? [] }) as LPos), orders: ord as LOrder[], entries, ledger: [], equity: {}, log: [] };
  }

  private async saveSleeve(cfg: LadderConfig, a: LAccount) {
    const P = PORTFOLIO_ACCOUNT;
    for (const p of a.positions) {
      if (!p.dirty) continue;
      const { _id, dirty, ...doc } = p as any;
      const mark = { mark: doc.lastClose, markAt: doc.status === 'open' ? a.lastDate : doc.exitDate };
      if (_id) await this.positions.updateOne({ _id }, { $set: { ...doc, ...mark } });
      else await this.positions.create({ ...doc, ...mark, account: P, strategyId: cfg.id, strategyVersion: cfg.version });
    }
    for (const o of a.orders) {
      if (!o.dirty) continue;
      const { _id, dirty, signalT, ...doc } = o as any;
      if (_id) await this.orders.updateOne({ _id }, { $set: doc });
      else await this.orders.create({ ...doc, signalT, account: P, side: 'buy', strategyId: cfg.id, strategyVersion: cfg.version });
    }
    if (a.ledger.length) await this.ledger.insertMany(a.ledger.map((x) => ({ ...x, account: P, sleeve: cfg.id, memo: `${cfg.short}: ${x.memo}` })));
  }

  private newsDaily = new Map<string, { bars: any[]; atr: number[] }>();
  /** News read as of the bar end, on the daily bars before the bar's session (stored news only). */
  private async newsVeto(symbol: string, bar: IBar) {
    try {
      let d = this.newsDaily.get(symbol);
      if (!d) {
        const bars = await this.data.getBars(symbol);
        d = { bars, atr: computeIndicators(bars).atr14 };
        this.newsDaily.set(symbol, d);
      }
      let i = d.bars.length - 1;
      while (i > 0 && d.bars[i].d >= bar.s) i--;
      if (i < 1) return null;
      const endMs = bar.t + 3600e3;
      return NewsService.snapshot(await this.news.read(symbol, d.bars, d.atr, i, endMs));
    } catch {
      return null;
    }
  }

  private async loadAccount(cfg: LadderConfig, cutoff: number, series: Map<string, IBar[]>): Promise<LAccount> {
    let acct: any = await this.accounts.findOne({ name: cfg.id }).lean();
    if (!acct) {
      // forward only: start at the current cutoff, no replay
      const d = [...series.values()].flatMap((b) => b.filter((x) => x.t === cutoff).map((x) => x.d))[0] ?? '';
      const eq = cfg.rules.startingEquity;
      acct = await this.accounts.create({ name: cfg.id, strategyId: cfg.id, strategyVersion: cfg.version, strategyConfig: cfg, rung: cfg.rung, startingEquity: eq, cash: eq, hwm: eq, rules: cfg.rules, startedOn: d, lastProcessedDate: d, lastT: cutoff });
      await this.ledger.create({ account: cfg.id, date: d, kind: 'deposit', amount: eq, cashAfter: eq, memo: `paper account opened; strategy ${ladderKey(cfg)} (${cfg.rung} bars, forward only)` });
      acct = acct.toObject();
    }
    const [pos, ord, recentFills] = await Promise.all([
      this.positions.find({ account: cfg.id, status: 'open' }).lean<any[]>(),
      this.orders.find({ account: cfg.id, status: 'pending' }).lean<any[]>(),
      this.orders.find({ account: cfg.id, status: 'filled' }).sort({ fillDate: -1 }).limit(60).lean<any[]>(),
    ]);
    const entries: LAccount['entries'] = {};
    for (const o of recentFills) {
      const s = String(o.fillDate).slice(0, 10);
      const e = (entries[s] ??= { total: 0, bySym: {} });
      e.total++;
      e.bySym[o.symbol] = (e.bySym[o.symbol] ?? 0) + 1;
    }
    return {
      name: cfg.id, cash: acct.cash, hwm: acct.hwm, paused: !!acct.paused, pauseReason: acct.pauseReason ?? null, lastT: acct.lastT ?? 0, lastDate: acct.lastProcessedDate,
      positions: pos.map((p) => ({ ...p, partials: p.partials ?? [] }) as LPos), orders: ord as LOrder[], entries, ledger: [], equity: {}, log: [],
    };
  }

  private async saveAccount(cfg: LadderConfig, a: LAccount) {
    for (const p of a.positions) {
      if (!p.dirty) continue;
      const { _id, dirty, ...doc } = p as any;
      if (_id) await this.positions.updateOne({ _id }, { $set: doc });
      else await this.positions.create({ ...doc, account: cfg.id, strategyId: cfg.id, strategyVersion: cfg.version });
    }
    for (const o of a.orders) {
      if (!o.dirty) continue;
      const { _id, dirty, signalT, ...doc } = o as any;
      if (_id) await this.orders.updateOne({ _id }, { $set: doc });
      else await this.orders.create({ ...doc, signalT, account: cfg.id, side: 'buy', strategyId: cfg.id, strategyVersion: cfg.version });
    }
    if (a.ledger.length) await this.ledger.insertMany(a.ledger.map((x) => ({ ...x, account: cfg.id })));
    for (const [date, e] of Object.entries(a.equity)) await this.equity.updateOne({ account: cfg.id, date }, { $set: e }, { upsert: true });
    await this.accounts.updateOne({ name: cfg.id }, { $set: { cash: a.cash, hwm: a.hwm, paused: a.paused, pauseReason: a.pauseReason ?? null, lastT: a.lastT, lastProcessedDate: a.lastDate } });
  }
}

/** Wilder ATR(14) at bar i (computed on demand for the control's chosen stock). */
function computeAtrAt(bars: IBar[], i: number): number {
  return computeIndicators(bars.slice(0, i + 1)).atr14[i];
}
