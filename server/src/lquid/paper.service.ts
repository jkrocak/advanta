import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { dailyOf, waveExitAt } from './core/cipher';
import { DAILY_SLEEVE_FROM, exitSignalAt, signalAt, SignalContext, StrategyConfig, strategyKey } from './core/strategies';
import { NewsService } from './news.service';
import { closeUtc } from './core/news';
import { managedResult, ManagedState, openManaged, openPosition, PositionState, stepManaged, stepPosition } from './core/position';
import { scorecard } from './core/scorecard';
import { AnalysisService } from './analysis.service';
import { PhaseService } from './phase.service';
import { BreadthRow, contextSnapshot, marketSnapshot, stockSnapshot } from './core/context-snapshot';
import { phaseModel } from './core/phase-model';
import { LADDER, LadderConfig, ladderKey, RETIRE_CONTROLS } from './core/ladder-config';
import { compareCounterparts } from './core/counterpart';
import { accountFor, ALL_DAILY, COST_PER_SIDE, eligibleFrom, STRATEGIES, TRADING_MODE, UNIVERSE } from './lquid.config';
import { TierService } from './tiers.service';
import { decideDailyFill, etInstant, FillSource, openFillPlan } from './core/open-fill';
import { atomic } from './jobs/atomic';
import { etDateOf } from './market-time';
import { capBinds, capOfReason } from './core/capbinds';
import { skipTrail } from './core/skiptrail';
import { benchOnDays, rStats } from './perf';
import { SkepticService } from './skeptic.service';
import { LiquidityService } from './liquidity.service';
import { WeightingService } from './weighting.service';
import { SESSION_ID, SESSION_V1 } from './core/session-config';
import { ALAB_CHANNEL_ID } from './core/alab-channel';
import { ALAB_CHANNEL_V2, alabV2Key, heldCostOf, heldOf, loadV2, StateV2, step4hV2, stepDailyV2, textV2, V2Event } from './core/alab-channel-v2';
import { addHolding, allocKey, Book, bookEquity, drawdownCheck, historyGate, Holding, PORTFOLIO_ACCOUNT, PORTFOLIO_ALLOC_V1, PORTFOLIO_START, rankSignals, sizeEntry, skipText, withPortfolioLock } from './core/portfolio';

/** Sleeves of the shared portfolio: the daily strategies, then the intraday range rungs. Controls are separate. */
export const SLEEVES: (StrategyConfig | LadderConfig)[] = [...ALL_DAILY, ...LADDER.filter((c) => c.kind === 'range_reversion'), SESSION_V1 as unknown as StrategyConfig, ALAB_CHANNEL_V2 as unknown as StrategyConfig];
export const DAILY_IDS = ALL_DAILY.map((c) => c.id);
const DAILY_CFG = new Map(ALL_DAILY.map((c) => [c.id, c]));
export const CONTROL_IDS = LADDER.filter((c) => c.kind === 'random_control').map((c) => c.id);

type Ctxs = Map<string, SignalContext>;

/** Inputs of one fill pass (nightly step 2 or the morning open-fill job). */
export interface FillOpts {
  orders: any[];
  /** the pass's cash (a live accessor at night, so exits and fills share one number) */
  wallet: { cash: number };
  startEquity: number;
  /** open daily positions (for "already holding in this sleeve") and all open positions (for the caps) */
  open: any[];
  allOpen: any[];
  log: string[];
  source: FillSource;
  /** no open for a stock: cancel it (nightly, stale bar) or leave it pending (morning; the nightly is the fallback) */
  missing: 'cancel' | 'wait';
  dryRun?: boolean;
  /** the new position's first mark (nightly: the bar close; default: the open) */
  markOf?: (symbol: string, open: number) => number;
  fillContext?: (o: any, cfg: StrategyConfig) => Promise<any>;
  /** the instant the fill decision is made (the session open); the skeptic reads nothing after it */
  skepticAsOf?: number;
  /** nightly: step the new position through its entry bar */
  afterFill?: (pos: any, cfg: StrategyConfig, fillContext: any) => Promise<void>;
}
export interface FillReport {
  strategyId: string; sleeve: string; symbol: string; signalDate: string; open: number | null; reserved: number;
  action: 'fill' | 'skipped' | 'cancelled' | 'wait'; reason?: string; binding?: string;
  shares?: number; price?: number; stop?: number; cost?: number; cashAfter?: number;
}
export interface OpenFillResult {
  d: string; dryRun: boolean; ok: boolean; reason?: string; signalDate?: string; startEquity?: number;
  cashBefore: number | null; cashAfter: number | null; fills: FillReport[]; log: string[];
}

/**
 * Internal paper broker (forward test): ONE shared portfolio (portfolio_alloc@1.0.0); every strategy is a sleeve
 * that draws from the same equity and cash, sized and capped by core/portfolio.ts. Signals are decided after a
 * close and filled at the next session's open; exits are checked against
 * each completed daily bar; nothing fills without that day's bar.
 * Never sends orders anywhere: TRADING_MODE is paper and live is not built.
 */
const LIST_LIMIT = 500;

@Injectable()
export class PaperService implements OnModuleInit {
  constructor(
    private readonly analysis: AnalysisService,
    private readonly news: NewsService,
    private readonly phase: PhaseService,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('Ledger') private readonly ledger: Model<any>,
    @InjectModel('EquitySnapshot') private readonly equity: Model<any>,
    @Optional() private readonly skeptic?: SkepticService,
    @Optional() @InjectModel('DailyBars') private readonly dailyBars?: Model<any>,
    @Optional() @Inject(WeightingService) private readonly weighting?: WeightingService,
    @Optional() @Inject(TierService) private readonly tiers?: TierService,
    @Optional() @InjectModel('AlabChannelLog') private readonly alabLog?: Model<any>,
    @Optional() @Inject(LiquidityService) private readonly liquidity?: LiquidityService,
  ) {
    if (TRADING_MODE !== 'paper') throw new Error('only paper trading is supported');
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    // open the shared portfolio (and archive the per-strategy accounts) as soon as the new version starts
    withPortfolioLock(() => this.ensurePortfolio()).catch((e) => this.logger.error(`portfolio: ${(e as Error).message}`));
  }

  /** News snapshot for a signal/exit on session d: news up to the next open (or now, if earlier). */
  private async newsSnap(symbol: string, ctx: SignalContext, i: number, d: string) {
    try {
      const endMs = Math.min(Date.now(), closeUtc(d) + 17.5 * 3600e3);
      return NewsService.snapshot(await this.news.read(symbol, ctx.bars, ctx.ind.atr14, i, endMs));
    } catch {
      return null;
    }
  }

  private readonly logger = new Logger('Paper');
  /** per-run caches for record-only context snapshots (cleared at the start of processAll) */
  private mktSnaps = new Map<string, any>();
  private series: Awaited<ReturnType<AnalysisService['contextSeries']>> | null = null;

  /** Market arrows as of session d, computed from the universe contexts (breadth, phase mix) and SPY/QQQ/VIX up to d. */
  private async marketSnap(d: string, ctxs: Ctxs) {
    if (this.mktSnaps.has(d)) return this.mktSnaps.get(d);
    let snap: any = null;
    try {
      if (!this.series) this.series = await this.analysis.contextSeries();
      const rows: BreadthRow[] = [];
      for (const ctx of ctxs.values()) {
        const i = ctx.idx.get(d);
        if (i == null) continue;
        let stage: string | null = null;
        try { stage = phaseModel(ctx.bars, ctx.ind, i).phase; } catch { stage = null; }
        rows.push({ aboveSma200: isFinite(ctx.ind.sma200[i]) ? ctx.bars[i].c > ctx.ind.sma200[i] : null, stage });
      }
      snap = marketSnapshot(d, this.series.spy, this.series.qqq, this.series.vix, rows);
    } catch (e) {
      this.logger.warn(`market snapshot ${d} failed: ${(e as Error).message}`);
    }
    this.mktSnaps.set(d, snap);
    return snap;
  }

  /** ctx_v1 record-only snapshot for one symbol on session d. Never throws (a failed snapshot is recorded as an error note). */
  private async ctxSnap(ctx: SignalContext, i: number, d: string, ctxs: Ctxs, extra: Record<string, unknown> = {}) {
    try {
      return contextSnapshot(stockSnapshot(ctx.bars, ctx.ind, i), await this.marketSnap(d, ctxs), { ...extra, phases: await this.phase.snapshot(ctx.symbol) });
    } catch (e) {
      return { v: 'ctx_v1', error: (e as Error).message };
    }
  }

  strategy(id: string) {
    return ALL_DAILY.find((s) => s.id === id) || null;
  }

  /** Daily strategy or ladder (1h / 4h) account config by id. */
  anyConfig(id: string): { cfg: StrategyConfig | LadderConfig; ladder: boolean; key: string; account: string } | null {
    const d = this.strategy(id);
    if (d) return { cfg: d, ladder: false, key: strategyKey(d), account: accountFor(d) };
    if (id === SESSION_ID) return { cfg: SESSION_V1 as unknown as StrategyConfig, ladder: false, key: `${SESSION_ID}@${SESSION_V1.version}`, account: SESSION_ID };
    if (id === ALAB_CHANNEL_ID) return { cfg: ALAB_CHANNEL_V2 as unknown as StrategyConfig, ladder: false, key: alabV2Key(), account: ALAB_CHANNEL_ID };
    const l = LADDER.find((c) => c.id === id);
    return l ? { cfg: l, ladder: true, key: ladderKey(l), account: l.id } : null;
  }

  async buildContexts(): Promise<{ ctxs: Ctxs; mkt: Awaited<ReturnType<AnalysisService['market']>> }> {
    const mkt = await this.analysis.market();
    const ctxs: Ctxs = new Map();
    for (const s of UNIVERSE) {
      const ctx = await this.analysis.context(s, mkt);
      if (ctx) ctxs.set(s, ctx);
    }
    return { ctxs, mkt };
  }

  /**
   * Shared portfolio (portfolio_alloc@1.0.0). Created once: the per-strategy daily accounts (no trades) and the
   * 1h / 4h range accounts are archived read-only (never deleted) and every strategy becomes a sleeve of one
   * $10,000 portfolio that opens on the PORTFOLIO_START close. The intraday sleeves restart from the first bar
   * their archived accounts had (forward data only, same rules), now sized by the portfolio.
   */
  async ensurePortfolio(): Promise<any> {
    const have = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }).lean<any>();
    if (have) return have;
    const dailyNames = STRATEGIES.map(accountFor);
    const ladderNames = LADDER.filter((c) => c.kind === 'range_reversion').map((c) => c.id);
    const [dailyPos, dailyPend] = await Promise.all([
      this.positions.countDocuments({ account: { $in: dailyNames } }),
      this.orders.countDocuments({ account: { $in: dailyNames }, status: 'pending' }),
    ]);
    if (dailyPos || dailyPend) throw new Error(`portfolio migration refused: the per-strategy daily accounts hold ${dailyPos} positions and ${dailyPend} pending orders`);
    const migration: Record<string, any> = {};
    const sleeveStart: Record<string, string> = {};
    const note = `archived ${new Date().toISOString().slice(0, 10)}: replaced by the shared portfolio (${allocKey()}); kept read-only for the record`;
    for (const name of [...dailyNames, ...ladderNames]) {
      const a = await this.accounts.findOne({ name }).lean<any>();
      if (!a) continue;
      const [positions, filled, pend] = await Promise.all([
        this.positions.countDocuments({ account: name }),
        this.orders.countDocuments({ account: name, status: 'filled' }),
        this.orders.countDocuments({ account: name, status: 'pending' }),
      ]);
      migration[name] = { startedOn: a.startedOn, lastProcessed: a.lastProcessedDate, cash: a.cash, positions, filled, pendingCancelled: pend };
      if (ladderNames.includes(name)) sleeveStart[name] = a.startedOn;
      await this.orders.updateMany({ account: name, status: 'pending' }, { $set: { status: 'cancelled', statusReason: 'account archived: moved to the shared portfolio' } });
      await this.accounts.updateOne({ name }, { $set: { archived: true, archivedAt: new Date(), archiveNote: note } });
      await this.ledger.create({ account: name, date: a.lastProcessedDate, kind: 'note', memo: note, cashAfter: a.cash });
    }
    const A = PORTFOLIO_ALLOC_V1;
    const eq = A.startingEquity;
    await this.accounts.create({ name: PORTFOLIO_ACCOUNT, kind: 'portfolio', alloc: A, allocKey: allocKey(), strategyId: 'portfolio', strategyVersion: A.version, startingEquity: eq, cash: eq, hwm: eq, rules: A, startedOn: PORTFOLIO_START, lastProcessedDate: PORTFOLIO_START, sleeveStart, sleeveT: {}, sleeveD: {}, migration });
    await this.ledger.create({ account: PORTFOLIO_ACCOUNT, date: PORTFOLIO_START, kind: 'deposit', amount: eq, cashAfter: eq, memo: `shared paper portfolio opened (${allocKey()}); every strategy is a sleeve of this one account` });
    await this.equity.updateOne({ account: PORTFOLIO_ACCOUNT, date: PORTFOLIO_START }, { $set: { equity: eq, cash: eq, positionsValue: 0, hwm: eq } }, { upsert: true });
    this.logger.log(`shared portfolio opened; archived ${Object.keys(migration).join(', ')}`);
    return this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }).lean<any>();
  }

  /** Open portfolio positions by symbol (sleeve ids), for the screener's "In trade" chip. */
  async openBySymbol(): Promise<Map<string, { sleeves: string[]; since: string }>> {
    const m = new Map<string, { sleeves: string[]; since: string }>();
    for (const p of await this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }, { symbol: 1, strategyId: 1, entryDate: 1 }).lean<any[]>()) {
      const x = m.get(p.symbol) ?? { sleeves: [], since: p.entryDate };
      if (!x.sleeves.includes(p.strategyId)) x.sleeves.push(p.strategyId);
      if (p.entryDate < x.since) x.since = p.entryDate;
      m.set(p.symbol, x);
    }
    return m;
  }

  /** Allocator view of one open position. */
  /**
   * The session day a skipped order was skipped on (for "what happened today"). A skip at the morning open-fill has no
   * fillDate and an older signalDate (e.g. Friday's signal skipped Monday 9:30 ET), so use the ET date it was settled
   * (updatedAt) when there is no fillDate; fall back to the signal date. Display only.
   */
  static skipDay(o: any): string {
    if (o?.fillDate) return String(o.fillDate).slice(0, 10);
    const at = o?.updatedAt ? new Date(o.updatedAt) : null;
    const d = at && !isNaN(at.getTime()) ? etDateOf(at) : '';
    const sig = String(o?.signalDate ?? '').slice(0, 10);
    return d > sig ? d : sig;
  }

  static holdingOf(p: any): Holding {
    const px = p.mark ?? p.lastClose;
    return { sleeve: p.strategyId, symbol: p.symbol, cost: p.shares * p.entry, value: p.shares * px, risk: p.shares * Math.max(0, p.entry - (p.state?.stop ?? p.entry)), intraday: !DAILY_IDS.includes(p.strategyId) && p.strategyId !== SESSION_ID && p.strategyId !== ALAB_CHANNEL_ID };
  }
  static reservationOf(o: any): Holding | null {
    const r = o.reserved;
    return r?.shares > 0 ? { sleeve: o.strategyId, symbol: o.symbol, cost: r.cost, value: r.cost, risk: r.risk, intraday: false, reserved: true } : null;
  }

  /** Advance the shared portfolio's daily sleeves through every completed session not yet processed. */
  async processAll(expectedDate?: string) {
    return withPortfolioLock(async () => {
      const { ctxs, mkt } = await this.buildContexts();
      this.mktSnaps.clear();
      this.series = null;
      if (!mkt.summary) throw new Error('no market bars');
      const latest: string = mkt.summary.date;
      const acct = await this.ensurePortfolio();
      if (expectedDate && latest !== expectedDate) this.logger.warn(`market data latest ${latest}, expected ${expectedDate}`);
      const dates = mkt.bars.map((b: any) => b.d).filter((d: string) => d > acct.lastProcessedDate && d <= latest);
      const log: string[] = [];
      // one all-or-nothing unit per session: fills, exits, ledger rows, signals, cash and lastProcessedDate commit together
      for (const d of dates) log.push(...(await atomic(this.accounts.db, `nightly paper ${d}`, () => this.portfolioDay(d, ctxs))));
      return { portfolio: { processed: dates, latest, log } };
    });
  }

  private async portfolioDay(d: string, ctxs: Ctxs) {
    const P = PORTFOLIO_ACCOUNT;
    const A = PORTFOLIO_ALLOC_V1;
    const acct = await this.accounts.findOne({ name: P });
    const log: string[] = [];
    let cash: number = acct.cash;
    const allOpen: any[] = await this.positions.find({ account: P, status: 'open' });
    const open = allOpen.filter((p) => DAILY_IDS.includes(p.strategyId));
    const isOpen = (x: any) => x.status === 'open';
    const markValue = () => allOpen.filter(isOpen).reduce((a, x) => a + x.shares * (x.mark ?? x.lastClose), 0);
    const startEquity = cash + markValue();
    const barOf = (s: string, cfg: StrategyConfig) => {
      const ctx = ctxs.get(s);
      const i = ctx?.idx.get(d);
      return ctx && i != null ? { bar: ctx.bars[i], sig: exitSignalAt(ctx, i, cfg), ctx, i } : null;
    };
    const closePos = async (pos: any, raw: number, reason: string, cfg: StrategyConfig) => {
      const px = raw * (1 - COST_PER_SIDE);
      const st: PositionState = pos.state;
      cash += pos.shares * px;
      if ((st as ManagedState).managed) {
        const ms = st as ManagedState;
        const fills = [...(pos.partials ?? []).map((p: any) => ({ shares: p.shares, price: p.price })), { shares: pos.shares, price: px }];
        const res = managedResult(ms.entry, ms.initialStop, ms.sharesInitial, fills);
        const avgExit = fills.reduce((a, f) => a + f.shares * f.price, 0) / ms.sharesInitial;
        Object.assign(pos, { status: 'closed', exitDate: d, exit: avgExit, finalExit: px, exitReason: reason, pnl: res.pnl, r: res.r, lastClose: px, mark: px, markAt: d, shares: ms.sharesInitial });
        await this.ledger.create({ account: P, sleeve: cfg.id, date: d, kind: 'sell', symbol: pos.symbol, shares: fills[fills.length - 1].shares, price: px, amount: fills[fills.length - 1].shares * px, cashAfter: cash, memo: `${cfg.short}: ${reason}` });
        log.push(`${cfg.id} ${d} SELL ${fills[fills.length - 1].shares} ${pos.symbol} @ ${px.toFixed(2)} (${reason}; trade ${pos.r.toFixed(2)}R)`);
        return;
      }
      Object.assign(pos, { status: 'closed', exitDate: d, exit: px, exitReason: reason, pnl: pos.shares * (px - pos.entry), r: (px - pos.entry) / (st.entry * cfg.exit.stopLossPct), lastClose: px, mark: px, markAt: d });
      await this.ledger.create({ account: P, sleeve: cfg.id, date: d, kind: 'sell', symbol: pos.symbol, shares: pos.shares, price: px, amount: pos.shares * px, cashAfter: cash, memo: `${cfg.short}: ${reason}` });
      log.push(`${cfg.id} ${d} SELL ${pos.shares} ${pos.symbol} @ ${px.toFixed(2)} (${reason}, ${pos.r.toFixed(2)}R)`);
    };
    /** Managed positions: apply this bar's events (partial at the target, then possibly a full exit). */
    const stepManagedPos = async (pos: any, x: NonNullable<ReturnType<typeof barOf>>, isEntryBar: boolean, cfg: StrategyConfig) => {
      const st: ManagedState = { ...pos.state, plan: { ...pos.state.plan } };
      let sig = x.sig;
      if (cfg.exit.waveExitLevel != null) {
        const e = x.ctx.idx.get(pos.entryDate);
        sig = e != null && waveExitAt(dailyOf(x.ctx.bars).w, e, x.i, cfg.exit.waveExitLevel);
      }
      const evs = stepManaged(st, x.bar, sig, isEntryBar);
      pos.state = st;
      pos.markModified?.('state');
      let exit: { reason: string } | null = null;
      for (const e of evs) {
        if (e.kind === 'partial') {
          const px = e.price * (1 - COST_PER_SIDE);
          cash += e.shares * px;
          pos.partials = [...(pos.partials ?? []), { date: d, shares: e.shares, price: px, reason: 'target (partial)' }];
          pos.markModified?.('partials');
          pos.shares = st.sharesOpen;
          await this.ledger.create({ account: P, sleeve: cfg.id, date: d, kind: 'sell', symbol: pos.symbol, shares: e.shares, price: px, amount: e.shares * px, cashAfter: cash, memo: `${cfg.short}: target (partial)` });
          log.push(`${cfg.id} ${d} SELL ${e.shares} ${pos.symbol} @ ${px.toFixed(2)} (partial at target; stop on the rest → ${st.stop.toFixed(2)})`);
        } else {
          await closePos(pos, e.price, e.reason, cfg);
          exit = { reason: e.reason };
        }
      }
      return exit;
    };

    /**
     * A position filled at this session's open, stepped through this session's bar with isEntryBar = true (exactly what
     * the nightly has always done right after a fill). Used by step 2 (nightly fills) and by step 1 for positions the
     * morning open-fill job already opened today (entryDate === d), so both paths give the same result.
     */
    const stepEntryBar = async (pos: any, x: NonNullable<ReturnType<typeof barOf>>, cfg: StrategyConfig, fillContext: any) => {
      const st: PositionState = pos.state;
      if ((st as ManagedState).managed) {
        const ex = await stepManagedPos(pos, x, true, cfg);
        if (ex) pos.exitContext = { ...fillContext, event: 'exit', reason: ex.reason };
      } else {
        const ex = stepPosition(st, x.bar, x.sig, cfg.exit, true);
        pos.state = st;
        pos.markModified?.('state');
        if (ex) {
          await closePos(pos, ex.price, ex.reason, cfg);
          pos.exitContext = { ...fillContext, event: 'exit', reason: ex.reason };
        }
      }
    };

    // 1) open daily positions vs this session's bar (each sleeve's own exit rules, unchanged)
    for (const pos of open) {
      const cfg = DAILY_CFG.get(pos.strategyId)!;
      const x = barOf(pos.symbol, cfg);
      if (!x) {
        log.push(`${cfg.id} ${d} ${pos.symbol}: no bar for this session; not evaluated`);
        continue;
      }
      if (pos.entryDate === d) {
        // opened this morning at the live open (fillSource 'open-live'): this bar is its entry bar
        if (!pos.fillContext) pos.fillContext = await this.ctxSnap(x.ctx, x.i, d, ctxs, { event: 'fill' });
        Object.assign(pos, { lastClose: x.bar.c, mark: x.bar.c, markAt: d });
        await stepEntryBar(pos, x, cfg, pos.fillContext);
        await pos.save();
        continue;
      }
      if (pos.state?.managed) {
        const ex = await stepManagedPos(pos, x, false, cfg);
        if (ex) {
          pos.exitNews = await this.newsSnap(pos.symbol, x.ctx, x.i, d);
          pos.exitContext = await this.ctxSnap(x.ctx, x.i, d, ctxs, { event: 'exit', reason: ex.reason });
        } else Object.assign(pos, { lastClose: x.bar.c, mark: x.bar.c, markAt: d });
        await pos.save();
        continue;
      }
      const st: PositionState = { ...pos.state };
      const ex = stepPosition(st, x.bar, x.sig, cfg.exit, false);
      pos.state = st;
      pos.markModified('state');
      if (ex) {
        await closePos(pos, ex.price, ex.reason, cfg);
        pos.exitNews = await this.newsSnap(pos.symbol, x.ctx, x.i, d);
        pos.exitContext = await this.ctxSnap(x.ctx, x.i, d, ctxs, { event: 'exit', reason: ex.reason });
      } else Object.assign(pos, { lastClose: x.bar.c, mark: x.bar.c, markAt: d });
      await pos.save();
    }

    // 2) pending daily entries fill at this session's open, in the fixed ranking order, sized by the portfolio.
    //    Pending only: orders the morning open-fill job already filled (status 'filled') are never filled again.
    const wallet = { get cash() { return cash; }, set cash(v: number) { cash = v; } };
    const pendingDocs = await this.orders.find({ account: P, status: 'pending', side: 'buy', strategyId: { $in: DAILY_IDS } });
    await this.fillPendingDaily(d, (s) => { const x = ctxs.get(s); const i = x?.idx.get(d); return x && i != null ? x.bars[i].o : null; }, ctxs, acct, {
      orders: pendingDocs, wallet, startEquity, open, allOpen, log, source: 'nightly-bar', missing: 'cancel',
      markOf: (s) => { const x = ctxs.get(s)!; return x.bars[x.idx.get(d)!].c; },
      fillContext: (o, cfg) => { const x = barOf(o.symbol, cfg)!; return this.ctxSnap(x.ctx, x.i, d, ctxs, { event: 'fill' }); },
      // the fill session's own bar: same-day stop / target / partial (isEntryBar)
      afterFill: async (pos, cfg, fillContext) => {
        const x = barOf(pos.symbol, cfg)!;
        await stepEntryBar(pos, x, cfg, fillContext);
      },
    });
    // 2b) alab_channel@1.0.0 (docs/ALAB-CHANNEL.md): the ALAB ladder on this session's daily bar (after the open fills)
    await this.alabChannelDay(d, ctxs, acct, wallet, allOpen, log);

    // 3) mark to market + portfolio drawdown pause
    const equity = cash + markValue();
    const hwm = Math.max(acct.hwm, equity);
    Object.assign(acct, { cash, hwm, lastProcessedDate: d });
    const why = !acct.paused ? drawdownCheck(equity, hwm, A) : null;
    if (why) {
      Object.assign(acct, { paused: true, pauseReason: `${why} (${d})` });
      await this.ledger.create({ account: P, date: d, kind: 'note', memo: acct.pauseReason, cashAfter: cash });
      log.push(acct.pauseReason);
    }
    await acct.save();
    await this.equity.updateOne({ account: P, date: d }, { $set: { equity, cash, positionsValue: equity - cash, hwm } }, { upsert: true });

    // 4) signals for the next open, then reserve room for them in the fixed ranking order
    if (acct.paused) { log.push(`portfolio ${d}: paused, no new signals`); return log; }
    const fresh: any[] = [];
    // strategy_lifecycle (docs/strategy-lifecycle.md): only ACTIVE families generate portfolio signals; bench ones run in the bench ledger, retired ones stop. Open positions of a stepped-back family still exit by their own rules (step 1 above).
    await this.tiers?.ready();
    for (const cfg of this.tiers?.activeDaily() ?? STRATEGIES) if (!(DAILY_SLEEVE_FROM[cfg.id] && d < DAILY_SLEEVE_FROM[cfg.id])) fresh.push(...(await this.generateSignals(cfg, d, ctxs, log)));
    const book: Book = { equity, cash, holdings: allOpen.filter(isOpen).map(PaperService.holdingOf), paused: false };
    await this.weighting?.ready(); // strategy_weighting@1.0.0 (docs/strategy-weighting.md); 1.0 until there are enough closed trades
    for (const { o } of rankSignals(fresh.map((o) => ({ o, sleeve: o.strategyId, score: o.score, symbol: o.symbol, rank: o.selection?.adjusted })))) {
      const cfg = DAILY_CFG.get(o.strategyId)!;
      const est = o.refPrice * (1 + COST_PER_SIDE);
      const managed = cfg.exit.managed;
      if (managed && !(o.plan?.stop > 0)) continue;
      const stop = managed ? (cfg.exit.waveExitLevel != null ? Math.max(o.plan.stop, est * (1 - cfg.exit.stopLossPct)) : o.plan.stop) : est * (1 - cfg.exit.stopLossPct);
      const wt = this.weighting?.record(cfg.id, o.symbol);
      const sz = sizeEntry(book, { sleeve: cfg.id, symbol: o.symbol, entry: est, stop, riskPerTrade: cfg.risk.riskPerTrade, intraday: false, ...(wt ? { weight: wt.mult } : {}) }, A);
      const reserved: any = sz.shares >= 1 ? { shares: sz.shares, cost: sz.shares * est, risk: sz.shares * Math.max(0, est - stop), binding: sz.binding } : { shares: 0, cost: 0, risk: 0, binding: sz.binding, note: `no room reserved: ${sz.skip}; fills at the open only if room appears` };
      if (wt) reserved.weight = wt;
      if (reserved.shares > 0) addHolding(book, { sleeve: cfg.id, symbol: o.symbol, cost: reserved.cost, value: reserved.cost, risk: reserved.risk, intraday: false, reserved: true }, false);
      await this.orders.updateOne({ _id: o._id }, { $set: { reserved } });
      log.push(`${cfg.id} ${d} RESERVE ${o.symbol}: ${reserved.shares} shares (${reserved.binding})`);
    }
    return log;
  }

  /** The sleeve's open position as stored state for display (no stop; the next levels per layer). */
  private static alabPosState(st: StateV2) {
    const C = ALAB_CHANNEL_V2;
    const nextSell = C.daily.sells.find((t) => !st.daily.sellsFilled.includes(t.id))?.level ?? null;
    const h4 = Object.fromEntries(Object.entries(st.h4).map(([k, x]) => [k, x ? { held: x.held, buyClose: x.buyClose, target: x.target, at: x.at } : null]));
    const t4 = Object.values(st.h4).filter((x): x is NonNullable<typeof x> => !!x && x.held > 0).map((x) => x.target);
    return { ladder: true, version: C.version, cycle: st.cycle, X: st.X, below: st.below, daily: { buysFilled: st.daily.buysFilled, sellsFilled: st.daily.sellsFilled, held: st.daily.held }, h4, target: [...t4, ...(st.daily.held > 0 && nextSell != null ? [nextSell] : [])].sort((a, b) => a - b)[0] ?? null };
  }

  /**
   * Apply alab_channel@2.0.0 events (from the nightly's daily layer or the intraday job's 4-hour layer): cash, orders,
   * ledger and the sleeve's one position per cycle (both layers' shares together; each sale keeps its own P&L; it closes
   * when the cycle sells out). Returns the position still open (or null) and the log rows.
   */
  private async applyAlab(d: string, events: V2Event[], state: StateV2, io: { wallet: { cash: number }; pos: any | null; mark: number; markAt: string; at?: Date; allOpen?: any[] }, log: string[]) {
    const C = ALAB_CHANNEL_V2;
    const P = PORTFOLIO_ACCOUNT;
    let pos = io.pos;
    const rows: any[] = [];
    const at = io.at ? { at: io.at } : {};
    for (const e of events) {
      const text = textV2(e, C);
      log.push(`${C.id} ${io.markAt} ${text}`);
      rows.push({ date: d, kind: e.kind === 'state' ? e.what : e.kind, cycle: e.cycle, ...(e.kind === 'state' ? { close: e.close, note: e.note, summary: e.summary ?? null } : { layer: e.layer, tranche: e.slice, level: e.level }), ...(e.kind === 'buy' || e.kind === 'sell' ? { raw: e.raw, price: e.price, shares: e.shares, dollars: e.dollars } : {}), ...(e.kind === 'buy' ? { X: e.X, equity: e.equity, binding: e.binding, shrunk: e.shrunk } : {}), ...(e.kind === 'sell' ? { pnl: e.pnl } : {}), ...(e.kind === 'skip' ? { reason: e.reason } : {}), text, version: C.version, at: io.at ?? new Date() });
      if (e.kind === 'buy') {
        io.wallet.cash -= e.dollars;
        const sizing = { equity: e.equity, X: e.X, layer: e.layer, slice: e.slice, dollars: e.X * C.layerFrac * C.sliceFrac, binding: e.binding, alloc: allocKey(), sizedBy: 'dollars (no stop), fractional shares' };
        await this.orders.create({ account: P, symbol: C.symbol, side: 'buy', strategyId: C.id, strategyVersion: C.version, signalDate: d, refPrice: e.level, status: 'filled', fillDate: d, fillPrice: e.price, shares: e.shares, sizing, fillSource: e.layer === '4h' ? 'alab-ladder-4h' : 'alab-ladder-daily', notes: [text] });
        await this.ledger.create({ account: P, sleeve: C.id, date: d, kind: 'buy', symbol: C.symbol, shares: e.shares, price: e.price, amount: -e.dollars, cashAfter: io.wallet.cash, memo: `${alabV2Key()} ${text}`, ...at });
        if (!pos) {
          pos = new this.positions({ account: P, symbol: C.symbol, strategyId: C.id, strategyVersion: C.version, signalDate: d, entryDate: d, entry: e.price, shares: 0, state: {}, lastClose: io.mark, mark: io.mark, markAt: io.markAt, status: 'open', notes: [`cycle ${e.cycle}: X = $${e.X.toFixed(2)}`], sizing, fillSource: 'alab-ladder', partials: [] });
          io.allOpen?.push(pos);
        }
      } else if (e.kind === 'sell' && pos) {
        io.wallet.cash += e.dollars;
        pos.partials = [...(pos.partials ?? []), { date: d, shares: e.shares, price: e.price, pnl: e.pnl, reason: `${e.layer} ${e.slice}`, ...at }];
        pos.markModified?.('partials');
        await this.ledger.create({ account: P, sleeve: C.id, date: d, kind: 'sell', symbol: C.symbol, shares: e.shares, price: e.price, amount: e.dollars, cashAfter: io.wallet.cash, memo: `${alabV2Key()} ${text}`, ...at });
      } else if (e.kind === 'skip' && !/^(below the channel|strategy retired|same-session rule)/.test(e.reason)) {
        // a slice the portfolio had no room for is a "not taken" order like any other strategy's (below-channel, retired and same-session skips are logged only)
        await this.orders.create({ account: P, symbol: C.symbol, side: 'buy', strategyId: C.id, strategyVersion: C.version, signalDate: d, refPrice: e.level, status: 'skipped', statusReason: `${e.layer} ${e.slice}: ${e.reason}`, notes: [text] });
      } else if (e.kind === 'state' && e.what === 'cycle-complete' && pos && e.summary) {
        const sm = e.summary;
        Object.assign(pos, { status: 'closed', exitDate: d, entry: sm.boughtCost / sm.bought, exit: sm.soldProceeds / sm.sold, shares: sm.bought, pnl: sm.realized, r: null, exitReason: `ladder sold out (cycle ${e.cycle}, ${sm.days} days)`, lastClose: io.mark, mark: io.mark, markAt: io.markAt, state: { ladder: true, version: C.version, cycle: e.cycle, closedSummary: sm } });
        pos.markModified?.('state');
        await pos.save();
        pos = null;
      }
    }
    if (pos && pos.status === 'open') {
      const held = heldOf(state);
      Object.assign(pos, { shares: held, entry: held > 0 ? heldCostOf(state) / held : pos.entry, lastClose: io.mark, mark: io.mark, markAt: io.markAt, state: PaperService.alabPosState(state) });
      pos.markModified?.('state');
      await pos.save();
    }
    return { pos, rows };
  }

  /**
   * alab_channel@2.0.0, nightly step 2b: the DAILY layer on ALAB's completed daily bar (after the open fills), plus the
   * close's below / above flags. State on the portfolio account (sleeveState.alab_channel); log rows to lq_alab_channel.
   */
  private async alabChannelDay(d: string, ctxs: Ctxs, acct: any, wallet: { cash: number }, allOpen: any[], log: string[]) {
    const C = ALAB_CHANNEL_V2;
    const P = PORTFOLIO_ACCOUNT;
    if (d < C.forwardFrom) return;
    const ctx = ctxs.get(C.symbol);
    const i = ctx?.idx.get(d);
    if (!ctx || i == null) { log.push(`${C.id} ${d}: no ${C.symbol} bar for this session; not evaluated`); return; }
    const b = ctx.bars[i];
    const prev = loadV2(acct.sleeveState?.[C.id]);
    const isOpen = (x: any) => x.status === 'open';
    const pos: any = allOpen.find((p) => isOpen(p) && p.strategyId === C.id) ?? null;
    const holdings = allOpen.filter(isOpen).map(PaperService.holdingOf);
    const book: Book = { equity: bookEquity(wallet.cash, holdings), cash: wallet.cash, holdings, paused: !!acct.paused };
    await this.tiers?.ready();
    const canBuy = this.tiers ? this.tiers.isActive(C.id) : true;
    const { state, events } = stepDailyV2(prev, { d, o: b.o, h: b.h, l: b.l, c: b.c }, { book, alloc: PORTFOLIO_ALLOC_V1, costPerSide: COST_PER_SIDE, canBuy }, C);
    if (state === prev) return;
    const { rows } = await this.applyAlab(d, events, state, { wallet, pos, mark: b.c, markAt: d, allOpen }, log);
    acct.sleeveState = { ...(acct.sleeveState ?? {}), [C.id]: state };
    acct.markModified?.('sleeveState');
    if (this.alabLog) {
      const closed = await this.positions.find({ account: P, strategyId: C.id, status: 'closed' }, { pnl: 1 }).lean<any[]>();
      const held = heldOf(state), value = held * b.c;
      rows.push({ date: d, kind: 'day', cycle: state.cycle, close: b.c, held, avgCost: held ? heldCostOf(state) / held : null, value, unrealized: held ? value - heldCostOf(state) : 0, realizedCycle: state.open ? state.totals.realized : 0, realizedClosed: closed.reduce((a, x) => a + (x.pnl ?? 0), 0), buysFilled: state.daily.buysFilled, sellsFilled: state.daily.sellsFilled, slices: state.h4, below: state.below, above: state.above, version: C.version, at: new Date() });
      await this.alabLog.insertMany(rows);
    }
  }

  /**
   * alab_channel@2.0.0, the 4-HOUR layer: called by the market-hours intraday job (inside its portfolio lock and
   * transaction) with ALAB's completed 4-hour bars (lquid's 09:30-13:30 and 13:30-16:00 ET bars built from the 1h bars).
   * Steps every bar not yet processed, from the first forward session on.
   */
  async alab4hPass(bars: { t: number; d: string; s: string; o: number; h: number; l: number; c: number }[], log: string[] = []) {
    const C = ALAB_CHANNEL_V2;
    const P = PORTFOLIO_ACCOUNT;
    const pf = await this.accounts.findOne({ name: P });
    if (!pf) return { processed: 0 };
    let state = loadV2(pf.sleeveState?.[C.id]);
    const todo = bars.filter((b) => b.s >= C.forwardFrom && b.t > state.lastT4h).sort((a, b) => a.t - b.t);
    if (!todo.length) return { processed: 0 };
    const allOpen: any[] = await this.positions.find({ account: P, status: 'open' });
    let pos: any = allOpen.find((p) => p.strategyId === C.id) ?? null;
    const wallet = { cash: pf.cash as number };
    await this.tiers?.ready();
    const canBuy = this.tiers ? this.tiers.isActive(C.id) : true;
    const rows: any[] = [];
    for (const b of todo) {
      const holdings = allOpen.filter((x) => x.status === 'open').map(PaperService.holdingOf);
      const book: Book = { equity: bookEquity(wallet.cash, holdings), cash: wallet.cash, holdings, paused: !!pf.paused };
      const r = step4hV2(state, b, { book, alloc: PORTFOLIO_ALLOC_V1, costPerSide: COST_PER_SIDE, canBuy }, C);
      state = r.state;
      const end = new Date(b.t + (b.d.endsWith('09:30') ? 4 : 2.5) * 3600e3);
      const res = await this.applyAlab(b.s, r.events, state, { wallet, pos, mark: b.c, markAt: b.d, at: end, allOpen }, log);
      pos = res.pos;
      rows.push(...res.rows);
    }
    pf.cash = wallet.cash;
    pf.sleeveState = { ...(pf.sleeveState ?? {}), [C.id]: state };
    pf.markModified('sleeveState');
    await pf.save();
    if (this.alabLog && rows.length) await this.alabLog.insertMany(rows);
    return { processed: todo.length, through: todo[todo.length - 1].d, events: rows.length };
  }

  /** alab_channel's registry tier (active / retired), for the status payload. */
  async alabTier(): Promise<string> {
    await this.tiers?.ready();
    return this.tiers ? this.tiers.tierOf(ALAB_CHANNEL_ID) : 'active';
  }

  /** Read-only view for the Strategies page: the locked config, both ladders now, the open cycle, closed cycles and the log. */
  async alabChannel(limit = 120) {
    const C = ALAB_CHANNEL_V2;
    const pf = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }, { sleeveState: 1 }).lean<any>();
    const state = loadV2(pf?.sleeveState?.[C.id]);
    const [open, closed, events, days] = await Promise.all([
      this.positions.findOne({ account: PORTFOLIO_ACCOUNT, strategyId: C.id, status: 'open' }).lean<any>(),
      this.positions.find({ account: PORTFOLIO_ACCOUNT, strategyId: C.id, status: 'closed' }).sort({ exitDate: -1 }).lean<any[]>(),
      this.alabLog ? this.alabLog.find({ kind: { $ne: 'day' } }).sort({ date: -1, at: -1 }).limit(Math.min(500, Math.max(1, limit))).lean<any[]>() : [],
      this.alabLog ? this.alabLog.find({ kind: 'day' }).sort({ date: -1 }).limit(60).lean<any[]>() : [],
    ]);
    await this.tiers?.ready();
    const held = heldOf(state);
    return {
      key: alabV2Key(), config: C, tier: this.tiers ? this.tiers.tierOf(C.id) : 'active', state,
      held, avgCost: held > 0 ? heldCostOf(state) / held : null,
      ladder: {
        daily: { buys: C.daily.buys.map((t) => ({ ...t, filled: state.daily.buysFilled.includes(t.id) })), sells: C.daily.sells.map((t) => ({ ...t, filled: state.daily.sellsFilled.includes(t.id) })), held: state.daily.held },
        h4: C.h4.buys.map((t) => ({ ...t, slice: state.h4[t.id] ?? null })),
      },
      open: open ? PaperService.openRow(open, C) : null,
      cycles: closed.map((p) => ({ cycle: p.state?.cycle ?? null, version: p.strategyVersion, entryDate: p.entryDate, exitDate: p.exitDate, bought: p.shares, avgBuy: p.entry, avgSell: p.exit, pnl: p.pnl, days: p.state?.closedSummary?.days ?? null })),
      events, days,
    };
  }

  /**
   * Step 2 of the nightly, shared with the morning open-fill job: pending daily buys fill at the session open in the
   * fixed ranking order, each sized by core/portfolio.ts (5% per trade, >= 20% cash, 80% deployed, sleeve and stock
   * caps, <= 4% open risk, then min(reserved, allowed)). Writes the order, the ledger row and the position and moves
   * cash through `wallet`. `openOf` gives the open per symbol (the daily bar's open at night; the first 1-minute bar
   * at the morning job). With `dryRun` nothing is written: the same decisions are returned as a preview.
   */
  async fillPendingDaily(d: string, openOf: (symbol: string) => number | null, ctxs: Ctxs | null, acct: any, f: FillOpts): Promise<FillReport[]> {
    const P = PORTFOLIO_ACCOUNT;
    const A = PORTFOLIO_ALLOC_V1;
    const isOpen = (x: any) => x.status === 'open';
    const out: FillReport[] = [];
    const ranked = rankSignals(f.orders.map((o: any) => ({ o, sleeve: o.strategyId, score: o.score, symbol: o.symbol, rank: o.selection?.adjusted }))).map((x) => x.o);
    await this.weighting?.ready(); // strategy_weighting@1.0.0 (docs/strategy-weighting.md)
    for (const o of ranked) {
      const cfg = DAILY_CFG.get(o.strategyId)!;
      const open = openOf(o.symbol);
      const base = { strategyId: cfg.id, sleeve: cfg.short, symbol: o.symbol, signalDate: o.signalDate, open, reserved: o.reserved?.shares ?? 0 };
      // skeptic_v1 (docs/SKEPTIC.md): every order not yet filled gets its open-stage check here (forward-only: orders already
      // filled are never touched). Only when the order will really be decided at this open (a missing open waits).
      let sk: any = null;
      if (this.skeptic && open != null && open > 0 && !acct.paused) {
        const cur = await this.skeptic.check({ account: P, strategyId: o.strategyId, symbol: o.symbol, signalDate: o.signalDate, refPrice: o.refPrice, livePrice: open, stage: 'fill', orderCreatedMs: o.createdAt ? new Date(o.createdAt).getTime() : undefined, asOfMs: f.skepticAsOf ?? Math.min(Date.now(), etInstant(d, 9, 30)), dryRun: f.dryRun });
        if (cur) {
          sk = SkepticService.merge(o.skeptic, cur);
          if (!f.dryRun) { o.skeptic = sk; if (typeof o.markModified === 'function') o.markModified('skeptic'); }
          if (sk.enforced && sk.verdict === 'VETO') {
            const reason = `skeptic veto: ${sk.reasons[0]}`;
            out.push({ ...base, action: 'cancelled', reason });
            f.log.push(`${cfg.id} ${d} VETO ${o.symbol}: ${reason}`);
            if (!f.dryRun) {
              Object.assign(o, { status: 'vetoed', statusReason: reason, fillSource: f.source });
              await o.save();
            }
            continue;
          }
        }
      }
      const dec = decideDailyFill(o, cfg, open, {
        equity: f.startEquity, cash: f.wallet.cash, holdings: f.allOpen.filter(isOpen).map(PaperService.holdingOf), paused: !!acct.paused,
        held: (sym, sleeve) => f.open.some((q) => isOpen(q) && q.symbol === sym && q.strategyId === sleeve),
        ...(this.weighting ? { weight: this.weighting.mult(cfg.id, o.symbol) } : {}),
      }, A, COST_PER_SIDE, f.missing, sk?.enforced ? { mult: sk.mult } : null);
      if (dec.kind === 'wait') {
        out.push({ ...base, action: 'wait', reason: dec.reason });
        f.log.push(`${cfg.id} ${d} WAIT ${o.symbol}: ${dec.reason}`);
        continue;
      }
      if (dec.kind === 'drop') {
        out.push({ ...base, action: dec.status, reason: dec.reason, binding: dec.sizing?.binding });
        f.log.push(`${cfg.id} ${d} ${dec.status === 'skipped' ? 'SKIP' : 'skip'} ${o.symbol}: ${dec.reason}`);
        if (f.dryRun) continue;
        if (dec.sizing) o.sizing = dec.sizing;
        Object.assign(o, { status: dec.status, statusReason: dec.reason, fillSource: f.source });
        await o.save();
        continue;
      }
      const { entry, shares, binding, sizing, st } = dec;
      const managed = cfg.exit.managed;
      f.wallet.cash -= shares * entry;
      out.push({ ...base, action: 'fill', shares, price: entry, binding, stop: st.stop, cost: shares * entry, cashAfter: f.wallet.cash });
      f.log.push(`${cfg.id} ${d} BUY ${shares} ${o.symbol} @ ${entry.toFixed(2)} stop ${st.stop.toFixed(2)}${st.target ? ` target ${st.target.toFixed(2)}${managed ? ' (partial)' : ''}` : ''} (size: ${binding}${f.source === 'open-live' ? '; live open' : ''})`);
      const mark = f.markOf ? f.markOf(o.symbol, dec.open) : dec.open;
      if (f.dryRun) {
        // the preview still has to see this fill when it sizes the next order
        const pos = { symbol: o.symbol, strategyId: cfg.id, shares, entry, state: st, lastClose: mark, mark, status: 'open' };
        f.open.push(pos);
        f.allOpen.push(pos);
        continue;
      }
      await this.ledger.create({ account: P, sleeve: cfg.id, date: d, kind: 'buy', symbol: o.symbol, shares, price: entry, amount: -shares * entry, cashAfter: f.wallet.cash, memo: `${strategyKey(cfg)} entry; size set by ${binding}${f.source === 'open-live' ? '; filled at the live 09:30 ET open' : ''}`, ...(f.source === 'open-live' ? { at: new Date(etInstant(d, 9, 30)) } : {}) });
      Object.assign(o, { status: 'filled', fillDate: d, fillPrice: entry, shares, sizing, fillSource: f.source });
      await o.save();
      const fillContext = f.fillContext ? await f.fillContext(o, cfg) : null;
      const pos = new this.positions({ account: P, symbol: o.symbol, strategyId: cfg.id, strategyVersion: cfg.version, signalDate: o.signalDate, entryDate: d, entry, shares, state: st, lastClose: mark, mark, markAt: d, status: 'open', notes: o.notes, news: o.news, context: o.context, fillContext, sizing, fillSource: f.source, skeptic: o.skeptic ?? null });
      if (f.afterFill) await f.afterFill(pos, cfg, fillContext);
      await pos.save();
      f.open.push(pos);
      f.allOpen.push(pos);
    }
    return out;
  }

  /** What the morning job would fill for session d (no writes, no lock): the plan and the symbols to fetch. */
  async openFillPlan(d: string) {
    const acct = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }).lean<any>();
    const pending = acct ? await this.orders.find({ account: PORTFOLIO_ACCOUNT, status: 'pending', side: 'buy', strategyId: { $in: DAILY_IDS } }).lean<any[]>() : [];
    return openFillPlan(d, acct, pending, DAILY_IDS, TRADING_MODE);
  }

  /**
   * Morning open-fill (paper only): fill last night's pending daily orders for session d at the live opens given
   * (first 1-minute bar at/after 09:30 ET). Same decisions as the nightly step 2. A stock without an open stays
   * pending (the nightly fills it from the daily bar). Never touches lastProcessedDate, signals or reservations.
   * With dryRun nothing is written (preview).
   */
  fillOpenOrders(d: string, opens: Map<string, number>, opt: { dryRun?: boolean } = {}): Promise<OpenFillResult> {
    // fills, positions, ledger rows and cash commit together (a preview writes nothing and needs no transaction)
    return withPortfolioLock(() => (opt.dryRun ? this.fillOpenOrdersLocked(d, opens, opt) : atomic(this.accounts.db, `openfill ${d}`, () => this.fillOpenOrdersLocked(d, opens, opt))));
  }

  private async fillOpenOrdersLocked(d: string, opens: Map<string, number>, opt: { dryRun?: boolean }): Promise<OpenFillResult> {
    const P = PORTFOLIO_ACCOUNT;
    const dryRun = !!opt.dryRun;
    const acct = dryRun ? await this.accounts.findOne({ name: P }).lean<any>() : await this.accounts.findOne({ name: P });
    const pendingQ = { account: P, status: 'pending', side: 'buy', strategyId: { $in: DAILY_IDS } };
    const pending: any[] = dryRun ? await this.orders.find(pendingQ).lean<any[]>() : await this.orders.find(pendingQ);
    const plan = openFillPlan(d, acct, pending, DAILY_IDS, TRADING_MODE);
    if (!('orders' in plan)) return { d, dryRun, ok: false, reason: (plan as { reason: string }).reason, fills: [], cashBefore: acct?.cash ?? null, cashAfter: acct?.cash ?? null, log: [] };
    const allOpen: any[] = dryRun ? await this.positions.find({ account: P, status: 'open' }).lean<any[]>() : await this.positions.find({ account: P, status: 'open' });
    const open = allOpen.filter((p) => DAILY_IDS.includes(p.strategyId));
    let cash: number = acct.cash;
    const cashBefore = cash;
    const startEquity = cash + allOpen.reduce((a, x) => a + x.shares * (x.mark ?? x.lastClose), 0);
    const wallet = { get cash() { return cash; }, set cash(v: number) { cash = v; } };
    const log: string[] = [];
    const fills = await this.fillPendingDaily(d, (s) => opens.get(s) ?? null, null, acct, { orders: plan.orders, wallet, startEquity, open, allOpen, log, source: 'open-live', missing: 'wait', dryRun });
    if (!dryRun && fills.some((x) => x.action !== 'wait')) {
      // cash only (lastProcessedDate, hwm, signals and reservations are the nightly's)
      await this.accounts.updateOne({ name: P }, { $set: { cash } });
    }
    return { d, dryRun, ok: true, signalDate: plan.signalDate, startEquity, cashBefore, cashAfter: cash, fills, log };
  }

  /** One sleeve's signals for the next open (rules unchanged). Returns the new pending orders. */
  private async generateSignals(cfg: StrategyConfig, d: string, ctxs: Ctxs, log: string[]) {
    const P = PORTFOLIO_ACCOUNT;
    const held = new Set((await this.positions.find({ account: P, strategyId: cfg.id, status: 'open' }, { symbol: 1 }).lean<any[]>()).map((x) => x.symbol));
    const pend = new Set((await this.orders.find({ account: P, strategyId: cfg.id, status: 'pending' }, { symbol: 1 }).lean<any[]>()).map((x) => x.symbol));
    const out: any[] = [];
    await this.weighting?.ready(); // strategy_weighting 1.1.0 entry-selection tilt (docs/strategy-weighting.md); neutral until there is enough data
    for (const [s, ctx] of ctxs) {
      const i = ctx.idx.get(d);
      if (i == null || held.has(s) || pend.has(s)) continue;
      if (d < eligibleFrom(s)) continue; // universe_v1 additions: signals only from their effective session, never retroactive
      const sig = signalAt(ctx, i, cfg);
      if (!sig) continue;
      const news = await this.newsSnap(s, ctx, i, d);
      const context = await this.ctxSnap(ctx, i, d, ctxs, { event: 'signal' });
      const base: Record<string, any> = { account: P, symbol: s, side: 'buy', strategyId: cfg.id, strategyVersion: cfg.version, signalDate: d, refPrice: sig.refPrice, pivot: sig.pivot, maxEntry: sig.maxEntry, score: sig.score, notes: sig.notes, news, context, plan: sig.plan ?? null };
      // liquidity_read (LQ-18, docs/LIQUIDITY-CHECK.md): measurement and a shadow verdict only, stored on the record-only context; it never changes the order
      if (this.liquidity) {
        const liq = await this.liquidity.record({ account: P, strategyId: cfg.id, symbol: s, signalDate: d, refPrice: sig.refPrice, asOfMs: Math.min(Date.now(), closeUtc(d) + 17.5 * 3600e3), daily: ctx.bars.slice(0, i + 1) });
        if (liq) base.context = { ...(context ?? {}), liquidity: liq };
      }
      const young = historyGate(cfg.kind, ctx.bars[0].d, d);
      if (young) {
        await this.orders.create({ ...base, status: 'vetoed', statusReason: young });
        log.push(`${cfg.id} ${d} VETO ${s}: ${young}`);
        continue;
      }
      // entry-selection tilt: a weak (strategy, sector or stock) cell needs a stronger score; a strong one ranks higher. Never for strict patterns; capped, so a strong enough setup always passes.
      const sel = this.weighting?.selection(cfg.id, s, sig.score);
      if (sel) base.selection = sel;
      if (sel?.gated) {
        await this.orders.create({ ...base, status: 'skipped', statusReason: `selection tilt: score ${Number(sig.score).toFixed(2)} is under the ${sel.threshold!.toFixed(2)} this strategy needs in ${sel.sector}${sel.level === 'stock' ? ` / ${s}` : ''} while its forward results there are weak` });
        log.push(`${cfg.id} ${d} SKIP ${s}: selection tilt (${sel.level} ${sel.sector}, bar +${sel.shift})`);
        continue;
      }
      // skeptic_v1 (docs/SKEPTIC.md): before the order is queued. It can only block or shrink; a news-vetoed order is already blocked.
      let sk: any = null;
      if (this.skeptic && !(cfg.kind !== 'pead' && news?.veto)) {
        sk = await this.skeptic.check({ account: P, strategyId: cfg.id, symbol: s, signalDate: d, refPrice: sig.refPrice, livePrice: sig.refPrice, stage: 'queue', asOfMs: Math.min(Date.now(), closeUtc(d) + 17.5 * 3600e3) });
        if (sk?.enforced && sk.verdict === 'VETO') {
          await this.orders.create({ ...base, status: 'vetoed', statusReason: `skeptic veto: ${sk.reasons[0]}`, skeptic: sk });
          log.push(`${cfg.id} ${d} VETO ${s}: skeptic: ${sk.reasons[0]}`);
          continue;
        }
        if (sk) base.skeptic = sk;
      }
      if (cfg.kind === 'pead') {
        // news_v1: PEAD entries are not filtered; only record whether news confirms
        out.push((await this.orders.create({ ...base, status: 'pending', notes: [...sig.notes, `news ${news ? (news.positiveConfirm ? 'confirms (positive, no bad category)' : 'does not confirm') : 'unavailable'}`] })).toObject());
      } else if (news?.veto) {
        await this.orders.create({ ...base, status: 'vetoed', statusReason: `news veto: ${news.vetoReason}` });
        log.push(`${cfg.id} ${d} VETO ${s}: ${news.vetoReason}`);
        continue;
      } else {
        out.push((await this.orders.create({ ...base, status: 'pending', notes: news ? [...sig.notes, `news: ${news.vetoReason}`] : [...sig.notes, 'news: unavailable'] })).toObject());
      }
      log.push(`${cfg.id} ${d} SIGNAL ${s} close ${sig.refPrice.toFixed(2)}${sig.maxEntry != null ? ` → buy next open if ≤ ${sig.maxEntry.toFixed(2)}` : ' → buy next open'}`);
    }
    return out;
  }

  /** Clear the portfolio drawdown pause (a random control's pause is cleared on its own account). */
  async resume(id: string) {
    const name = id === PORTFOLIO_ACCOUNT ? PORTFOLIO_ACCOUNT : CONTROL_IDS.includes(id) ? id : PORTFOLIO_ACCOUNT;
    await this.accounts.updateOne({ name }, { $set: { paused: false, pauseReason: null } });
    await this.ledger.create({ account: name, date: new Date().toISOString().slice(0, 10), kind: 'note', memo: 'drawdown pause cleared by user', cashAfter: (await this.accounts.findOne({ name }).lean<any>())?.cash });
    return name === PORTFOLIO_ACCOUNT ? this.portfolio() : this.summary(id);
  }

  /** A sleeve shows (floor, Strategy page, walls) when its family is active, or while it still has open positions or pending orders to finish. Bench and retired families are hidden; candidates not yet promoted never show. */
  private shown(id: string, open: number, pending: number): boolean {
    if (!this.tiers) return !ALL_DAILY.some((c) => c.id === id) || STRATEGIES.some((c) => c.id === id);
    return this.tiers.isActive(id) || open > 0 || pending > 0;
  }

  /** Per-sleeve stats from the shared portfolio's positions and orders. */
  private async sleeveStats(id: string) {
    const P = PORTFOLIO_ACCOUNT;
    const [openPos, closed, pending, skipped] = await Promise.all([
      this.positions.find({ account: P, strategyId: id, status: 'open' }).lean<any[]>(),
      this.positions.find({ account: P, strategyId: id, status: 'closed' }).sort({ exitDate: -1 }).lean<any[]>(),
      this.orders.find({ account: P, strategyId: id, status: 'pending' }).lean<any[]>(),
      this.orders.countDocuments({ account: P, strategyId: id, status: 'skipped' }),
    ]);
    const cost = openPos.reduce((a, x) => a + x.shares * x.entry, 0);
    const value = openPos.reduce((a, x) => a + x.shares * (x.mark ?? x.lastClose), 0);
    const partialsPnl = (x: any) => (x.partials ?? []).reduce((a: number, p: any) => a + (typeof p.pnl === 'number' ? p.pnl : p.shares * (p.price - x.entry)), 0);
    const unrealized = openPos.reduce((a, x) => a + x.shares * ((x.mark ?? x.lastClose) - x.entry) + partialsPnl(x), 0);
    const realized = closed.reduce((a, x) => a + (x.pnl ?? 0), 0);
    return { openPos, closed, pending, skipped, cost, value, unrealized, realized };
  }

  /** Side-by-side: one row per sleeve of the shared portfolio, then the random-entry controls (separate shadow accounts). */
  async compare() {
    const pf = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }).lean<any>();
    const eq = pf ? await this.portfolioEquity(pf) : PORTFOLIO_ALLOC_V1.startingEquity;
    const rows: any[] = [];
    for (const cfg of SLEEVES) {
      const s = await this.sleeveStats(cfg.id);
      if (!this.shown(cfg.id, s.openPos.length, s.pending.length)) continue;
      const rung = (cfg as LadderConfig).rung ?? 'daily';
      rows.push({
        id: cfg.id, sleeve: true, control: false, rung,
        key: cfg.id === SESSION_ID ? `${SESSION_ID}@${SESSION_V1.version}` : cfg.id === ALAB_CHANNEL_ID ? alabV2Key() : (cfg as LadderConfig).rung && cfg.id !== ALAB_CHANNEL_ID ? ladderKey(cfg as LadderConfig) : strategyKey(cfg as StrategyConfig),
        name: cfg.name, short: cfg.short,
        startedOn: cfg.id === ALAB_CHANNEL_ID ? ALAB_CHANNEL_V2.forwardFrom : rung === 'daily' ? DAILY_SLEEVE_FROM[cfg.id] ?? pf?.startedOn ?? null : pf?.sleeveStart?.[cfg.id] ?? null,
        inUse: s.cost, inUsePct: eq ? s.cost / eq : 0, value: s.value, capPct: PORTFOLIO_ALLOC_V1.maxSleevePct,
        realized: s.realized, unrealized: s.unrealized, pnl: s.realized + s.unrealized,
        paused: !!pf?.paused,
        open: s.openPos.length, pending: s.pending.length, skipped: s.skipped,
        pendingOrders: s.pending, openSymbols: s.openPos.map((x: any) => x.symbol),
        scorecard: scorecard(s.closed.map((c) => ({ r: c.r, exitDate: c.exitDate, pnl: c.pnl }))),
      });
    }
    for (const cfg of LADDER.filter((c) => c.kind === 'random_control')) {
      const s = await this.summary(cfg.id, true);
      rows.push({
        id: cfg.id, sleeve: false, control: true, retired: RETIRE_CONTROLS, rung: cfg.rung, key: ladderKey(cfg), name: cfg.name, short: cfg.short,
        startedOn: s.account?.startedOn ?? null, equity: s.account?.equity ?? null, returnPct: s.account?.returnPct ?? null,
        pnl: s.account ? s.account.equity - s.account.startingEquity : null, maxDrawdown: s.account?.maxDrawdown ?? null,
        paused: s.account?.paused ?? false, open: s.open?.length ?? 0, pending: s.pending?.length ?? 0, pendingOrders: [], openSymbols: (s.open ?? []).map((x: any) => x.symbol), scorecard: s.scorecard ?? null,
      });
    }
    return rows;
  }

  /** Portfolio equity at the latest marks (1h close in session, daily close at night). */
  async portfolioEquity(pf?: any) {
    pf = pf ?? (await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }).lean<any>());
    if (!pf) return PORTFOLIO_ALLOC_V1.startingEquity;
    const open = await this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }, { shares: 1, mark: 1, lastClose: 1 }).lean<any[]>();
    return pf.cash + open.reduce((a, x) => a + x.shares * (x.mark ?? x.lastClose), 0);
  }

  /** Exposure of the shared portfolio against its caps (enforced), per stock and per sleeve. */
  async exposure() {
    const A = PORTFOLIO_ALLOC_V1;
    const pf = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }).lean<any>();
    const [open, pend] = await Promise.all([
      this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }).lean<any[]>(),
      this.orders.find({ account: PORTFOLIO_ACCOUNT, status: 'pending', 'reserved.shares': { $gt: 0 } }).lean<any[]>(),
    ]);
    const hs = open.map(PaperService.holdingOf);
    const equity = pf ? bookEquity(pf.cash, hs) : A.startingEquity;
    const bySym = new Map<string, { symbol: string; value: number; risk: number; accounts: { account: string; shares: number; value: number; risk: number }[] }>();
    for (const p of open) {
      const h = PaperService.holdingOf(p);
      const row = bySym.get(p.symbol) ?? { symbol: p.symbol, value: 0, risk: 0, accounts: [] };
      row.value += h.value;
      row.risk += h.risk;
      row.accounts.push({ account: p.strategyId, shares: p.shares, value: h.value, risk: h.risk });
      bySym.set(p.symbol, row);
    }
    const openRisk = hs.reduce((a, h) => a + h.risk, 0);
    const invested = hs.reduce((a, h) => a + h.value, 0);
    const rows = [...bySym.values()].map((r) => ({ ...r, pctOfCombined: equity ? r.value / equity : 0, overCap: equity ? r.value / equity > A.maxStockPct + 1e-9 : false })).sort((a, b) => b.value - a.value);
    return {
      accounts: 1,
      combinedEquity: equity,
      cash: pf?.cash ?? equity,
      invested,
      reserved: pend.reduce((a, o) => a + (o.reserved?.cost ?? 0), 0),
      intradayCost: hs.filter((h) => h.intraday).reduce((a, h) => a + h.cost, 0),
      openRisk,
      openRiskPct: equity ? openRisk / equity : 0,
      limits: { perStockPct: A.maxStockPct, totalOpenRiskPct: A.maxOpenRiskPct, positionPct: A.maxPositionPct, sleevePct: A.maxSleevePct, deployedPct: A.maxDeployedPct, intradayPct: A.maxIntradayPct, note: `enforced on every entry by ${allocKey()}` },
      rows,
    };
  }

  /** Buys blocked by the news veto for one signal date, across all accounts. */
  vetoedOn(signalDate: string) {
    return this.orders.countDocuments({ status: 'vetoed', signalDate });
  }

  /** One open position for display (P&L at the latest mark; managed positions count partial sales). */
  static openRow(x: any, cfg?: any) {
    const px = x.mark ?? x.lastClose;
    const partial = (x.partials ?? []).reduce((a: number, p: any) => a + (typeof p.pnl === 'number' ? p.pnl : p.shares * (p.price - x.entry)), 0);
    const stopPct = cfg?.exit?.stopLossPct ?? 0.08;
    const openR = x.state?.ladder ? null : x.state?.managed ? managedResult(x.entry, x.state.initialStop, x.state.sharesInitial, [...(x.partials ?? []), { shares: x.shares, price: px }]).r : (px - x.entry) / (x.entry * stopPct);
    return { ...x, sleeve: x.strategyId, price: px, value: x.shares * px, stop: x.state?.stop, target: x.state?.partialDone ? null : x.state?.target, barsHeld: x.state?.barsHeld, unrealized: x.shares * (px - x.entry) + partial, unrealizedPct: px / x.entry - 1, openR };
  }

  /**
   * One sleeve of the shared portfolio (or, for a random control, its own shadow account). `archive` reads a
   * per-strategy account from before the shared portfolio (read-only record).
   */
  async summary(id: string, light = false, archive = false): Promise<any> {
    const x = this.anyConfig(id);
    if (!x) return null;
    const cfg: any = x.cfg;
    const strategy = { ...cfg, key: x.key, rung: x.ladder || cfg.rung ? cfg.rung : 'daily' };
    if (archive || CONTROL_IDS.includes(id)) return this.accountSummary(x.account, strategy, cfg, light);
    const P = PORTFOLIO_ACCOUNT;
    const pf = await this.accounts.findOne({ name: P }).lean<any>();
    if (!pf) return { mode: TRADING_MODE, strategy, sleeve: true, account: null };
    const s = await this.sleeveStats(id);
    const equity = await this.portfolioEquity(pf);
    const archived = await this.accounts.findOne({ name: x.account, archived: true }, { name: 1, archivedAt: 1, archiveNote: 1 }).lean<any>();
    const base = {
      mode: TRADING_MODE,
      strategy,
      sleeve: true,
      alloc: { key: allocKey(), ...PORTFOLIO_ALLOC_V1 },
      account: {
        startedOn: x.ladder ? pf.sleeveStart?.[id] ?? pf.startedOn : id === ALAB_CHANNEL_ID ? ALAB_CHANNEL_V2.forwardFrom : DAILY_SLEEVE_FROM[id] ?? pf.startedOn,
        lastProcessedDate: x.ladder ? pf.sleeveD?.[id] ?? pf.sleeveStart?.[id] ?? null : pf.lastProcessedDate,
        paused: !!pf.paused, pauseReason: pf.pauseReason ?? null,
        portfolioEquity: equity, inUse: s.cost, inUsePct: equity ? s.cost / equity : 0, capPct: PORTFOLIO_ALLOC_V1.maxSleevePct,
        value: s.value, realized: s.realized, unrealized: s.unrealized, pnl: s.realized + s.unrealized,
      },
      archivedAccount: archived ? { name: archived.name, archivedAt: archived.archivedAt, note: archived.archiveNote } : null,
      scorecard: scorecard(s.closed.map((c) => ({ r: c.r, exitDate: c.exitDate, pnl: c.pnl }))),
      // range_reversion rungs only: the strategy against its logged random counterpart (closed pairs); each open / closed row carries its own `counterpart`
      ...(x.ladder ? { counterpart: compareCounterparts([...s.closed, ...s.openPos]) } : {}),
      open: s.openPos.map((p) => PaperService.openRow(p, cfg)),
      pending: s.pending,
      skippedTotal: s.skipped,
    };
    if (light) return base;
    const q = { account: P, strategyId: id, status: { $ne: 'pending' } };
    const [recentOrders, ledger, ordersTotal, ledgerTotal] = await Promise.all([
      this.orders.find(q).sort({ updatedAt: -1 }).limit(LIST_LIMIT).lean<any[]>(),
      this.ledger.find({ account: P, sleeve: id }).sort({ at: -1 }).limit(LIST_LIMIT).lean<any[]>(),
      this.orders.countDocuments(q),
      this.ledger.countDocuments({ account: P, sleeve: id }),
    ]);
    return { ...base, closed: s.closed.slice(0, LIST_LIMIT), recentOrders, equityCurve: [], ledger, totals: { closed: s.closed.length, orders: ordersTotal, ledger: ledgerTotal, listLimit: LIST_LIMIT } };
  }

  /** A stand-alone account: a random-entry control, or an archived per-strategy account. */
  private async accountSummary(account: string, strategy: any, cfg: any, light: boolean): Promise<any> {
    const acct = await this.accounts.findOne({ name: account }).lean<any>();
    if (!acct) return { mode: TRADING_MODE, strategy, account: null };
    const [openPos, closed, pending, curve] = await Promise.all([
      this.positions.find({ account, status: 'open' }).lean<any[]>(),
      this.positions.find({ account, status: 'closed' }).sort({ exitDate: -1 }).lean<any[]>(),
      this.orders.find({ account, status: 'pending' }).lean<any[]>(),
      this.equity.find({ account }).sort({ date: 1 }).lean<any[]>(),
    ]);
    const positionsValue = openPos.reduce((a, x) => a + x.shares * x.lastClose, 0);
    const equity = acct.cash + positionsValue;
    let peak = 0, maxDD = 0;
    for (const c of curve) {
      peak = Math.max(peak, c.equity);
      maxDD = Math.max(maxDD, 1 - c.equity / peak);
    }
    const base = {
      mode: TRADING_MODE,
      strategy,
      control: CONTROL_IDS.includes(account),
      archived: !!acct.archived,
      account: { ...acct, strategyConfig: undefined, equity, positionsValue, returnPct: equity / acct.startingEquity - 1, drawdown: 1 - equity / Math.max(acct.hwm, equity), maxDrawdown: maxDD },
      scorecard: scorecard(closed.map((c) => ({ r: c.r, exitDate: c.exitDate }))),
      open: openPos.map((p) => PaperService.openRow(p, cfg)),
      pending,
    };
    if (light) return base;
    const [recentOrders, ledger, ordersTotal, ledgerTotal] = await Promise.all([
      this.orders.find({ account, status: { $ne: 'pending' } }).sort({ updatedAt: -1 }).limit(LIST_LIMIT).lean<any[]>(),
      this.ledger.find({ account }).sort({ at: -1 }).limit(LIST_LIMIT).lean<any[]>(),
      this.orders.countDocuments({ account, status: { $ne: 'pending' } }),
      this.ledger.countDocuments({ account }),
    ]);
    // Scorecard, equity and the equity curve above use ALL rows; only the three displayed lists are capped (newest first).
    return { ...base, closed: closed.slice(0, LIST_LIMIT), recentOrders, equityCurve: curve.map((c) => ({ d: c.date, equity: c.equity })), ledger, totals: { closed: closed.length, orders: ordersTotal, ledger: ledgerTotal, listLimit: LIST_LIMIT } };
  }

  /**
   * Everything the Overview needs, high level first: equity and today's change, benchmarks since the start, dollars
   * in use vs cash by sleeve with the caps, open-trade counts over time by sleeve, today's events, skipped signals
   * and why, open trades, and the controls (shadow benchmarks, not capital).
   */
  async portfolio() {
    const A = PORTFOLIO_ALLOC_V1;
    const P = PORTFOLIO_ACCOUNT;
    const pf = await this.accounts.findOne({ name: P }).lean<any>();
    if (!pf) return { ready: false };
    const [openPos, closedPos, pending, skipped, skipAgg, curve, vetoed, ledgerRecent, archived] = await Promise.all([
      this.positions.find({ account: P, status: 'open' }).lean<any[]>(),
      this.positions.find({ account: P, status: 'closed' }, { symbol: 1, strategyId: 1, entryDate: 1, exitDate: 1, pnl: 1, r: 1, exitReason: 1, shares: 1, entry: 1, exit: 1, 'sizing.binding': 1 }).lean<any[]>(),
      this.orders.find({ account: P, status: 'pending' }).lean<any[]>(),
      this.orders.find({ account: P, status: 'skipped' }).sort({ updatedAt: -1 }).limit(200).lean<any[]>(),
      this.orders.aggregate([{ $match: { account: P, status: 'skipped' } }, { $group: { _id: '$statusReason', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
      this.equity.find({ account: P }).sort({ date: 1 }).lean<any[]>(),
      this.orders.find({ account: P, status: 'vetoed' }).sort({ updatedAt: -1 }).limit(20).lean<any[]>(),
      this.ledger.find({ account: P, kind: { $in: ['buy', 'sell'] } }).sort({ at: -1 }).limit(40).lean<any[]>(),
      this.accounts.find({ archived: true }, { name: 1, strategyId: 1, strategyVersion: 1, startedOn: 1, archivedAt: 1, archiveNote: 1 }).lean<any[]>(),
    ]);
    // Trades page (display only): closed trades, vetoed / cancelled orders and per-reason counts for every not-taken status
    const [vetoList, cancelList, vetoAgg, cancelAgg, nVetoed, nCancelled] = await Promise.all([
      this.orders.find({ account: P, status: 'vetoed' }).sort({ updatedAt: -1 }).limit(100).lean<any[]>(),
      this.orders.find({ account: P, status: 'cancelled' }).sort({ updatedAt: -1 }).limit(100).lean<any[]>(),
      this.orders.aggregate([{ $match: { account: P, status: 'vetoed' } }, { $group: { _id: '$statusReason', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
      this.orders.aggregate([{ $match: { account: P, status: 'cancelled' } }, { $group: { _id: '$statusReason', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
      this.orders.countDocuments({ account: P, status: 'vetoed' }),
      this.orders.countDocuments({ account: P, status: 'cancelled' }),
    ]);
    const slim = (o: any) => ({ _id: o._id, symbol: o.symbol, strategyId: o.strategyId, signalDate: o.signalDate, refPrice: o.refPrice, statusReason: o.statusReason, updatedAt: o.updatedAt, status: o.status });
    // open positions of the random-control shadow accounts: shown beside the portfolio's (In Trades), never in its totals
    // Retired Dec 4 2026: the controls are frozen read-only history, never shown as trades (counterpart metric instead)
    const controlPos = RETIRE_CONTROLS ? [] : await this.positions.find({ account: { $in: CONTROL_IDS }, status: 'open' }).lean<any[]>();
    const ctlOf = (id: string) => LADDER.find((c) => c.id === id) as any;
    const controlOpen = controlPos.map((p) => ({ ...PaperService.openRow(p, ctlOf(p.account)), sleeveName: ctlOf(p.account)?.short ?? p.account, control: true }));
    const cfgOf = (id: string) => SLEEVES.find((c) => c.id === id) as any;
    const open = openPos.map((p) => ({ ...PaperService.openRow(p, cfgOf(p.strategyId)), sleeveName: cfgOf(p.strategyId)?.short ?? p.strategyId }));
    const closedList = [...closedPos].sort((a, b) => String(b.exitDate ?? '').localeCompare(String(a.exitDate ?? ''))).slice(0, 100)
      .map((p) => ({ _id: p._id, symbol: p.symbol, strategyId: p.strategyId, sleeveName: cfgOf(p.strategyId)?.short ?? p.strategyId, entryDate: p.entryDate, exitDate: p.exitDate, shares: p.shares, entry: p.entry, exit: p.exit, pnl: p.pnl, r: p.r ?? null, exitReason: p.exitReason ?? null, stop: p.state?.initialStop ?? p.state?.stop ?? null, target: p.state?.target ?? null }));
    const hs = openPos.map(PaperService.holdingOf);
    const equity = bookEquity(pf.cash, hs);
    const invested = hs.reduce((a, h) => a + h.value, 0);
    const openRisk = hs.reduce((a, h) => a + h.risk, 0);
    // today's change: against the last nightly close before the newest mark's session
    const newestMark = [pf.lastProcessedDate, ...openPos.map((p) => p.markAt ?? '')].sort().pop() ?? pf.lastProcessedDate;
    const session = String(newestMark).slice(0, 10);
    const base = [...curve].reverse().find((c) => c.date < session) ?? curve[0];
    const series = await this.analysis.contextSeries().catch(() => null);
    const bench = (bars: any[] | undefined, label: string) => {
      if (!bars?.length) return null;
      const b0 = bars.find((b) => b.d === pf.startedOn) ?? bars.filter((b) => b.d <= pf.startedOn).pop();
      const b1 = bars[bars.length - 1];
      return b0 && b1 ? { symbol: label, from: b0.d, to: b1.d, returnPct: b1.c / b0.c - 1 } : null;
    };
    const sleeves = SLEEVES.filter((c) => this.shown(c.id, openPos.filter((p) => p.strategyId === c.id).length, pending.filter((o) => o.strategyId === c.id).length)).map((c) => {
      const mine = openPos.filter((p) => p.strategyId === c.id);
      const cost = mine.reduce((a, p) => a + p.shares * p.entry, 0);
      const value = mine.reduce((a, p) => a + p.shares * (p.mark ?? p.lastClose), 0);
      const closedMine = closedPos.filter((p) => p.strategyId === c.id);
      return {
        id: c.id, name: c.name, short: c.short, rung: (c as any).rung ?? 'daily', ...((c as any).noDesk ? { noDesk: true } : {}), ...(c.id === ALAB_CHANNEL_ID ? { noStop: true } : {}), cost, value, pctOfEquity: equity ? cost / equity : 0,
        open: mine.length, pending: pending.filter((o) => o.strategyId === c.id).length, skipped: skipped.filter((o) => o.strategyId === c.id).length,
        realized: closedMine.reduce((a, p) => a + (p.pnl ?? 0), 0), unrealized: mine.reduce((a, p) => a + p.shares * ((p.mark ?? p.lastClose) - p.entry), 0), closed: closedMine.length,
        ...rStats(closedMine), // performance view (display only)
      };
    });
    // open trades per session by sleeve (from entry / exit dates; intraday entries count on their session)
    const days = curve.map((c) => c.date);
    if (session > (days[days.length - 1] ?? '')) days.push(session);
    const all = [...openPos, ...closedPos];
    const openCounts = days.map((d) => {
      const by: Record<string, number> = {};
      for (const p of all) {
        const e = String(p.entryDate).slice(0, 10), x = p.exitDate ? String(p.exitDate).slice(0, 10) : null;
        if (e <= d && (!x || x > d)) by[p.strategyId] = (by[p.strategyId] ?? 0) + 1;
      }
      return { d, total: Object.values(by).reduce((a, n) => a + n, 0), by };
    });
    // what happened on the latest session: entries, exits, skips, vetoes, cancels (e.g. opened above the buy zone)
    const cancelled = await this.orders.find({ account: P, status: 'cancelled' }).sort({ updatedAt: -1 }).limit(20).lean<any[]>();
    const events: any[] = [];
    for (const l of ledgerRecent) if (String(l.date).slice(0, 10) === session) events.push({ kind: l.kind === 'buy' ? 'entry' : 'exit', at: l.date, symbol: l.symbol, sleeve: l.sleeve, sleeveName: cfgOf(l.sleeve)?.short ?? l.sleeve, shares: l.shares, price: l.price, memo: l.memo });
    for (const o of skipped) if (PaperService.skipDay(o) >= session) events.push({ kind: 'skip', at: o.signalDate, symbol: o.symbol, sleeve: o.strategyId, sleeveName: cfgOf(o.strategyId)?.short ?? o.strategyId, memo: o.statusReason });
    for (const o of vetoed) if (String(o.signalDate).slice(0, 10) === session) events.push({ kind: 'veto', at: o.signalDate, symbol: o.symbol, sleeve: o.strategyId, sleeveName: cfgOf(o.strategyId)?.short ?? o.strategyId, memo: o.statusReason });
    for (const o of cancelled) if (PaperService.skipDay(o) >= session) events.push({ kind: 'cancel', at: o.signalDate, symbol: o.symbol, sleeve: o.strategyId, sleeveName: cfgOf(o.strategyId)?.short ?? o.strategyId, memo: o.statusReason });
    // how often the shared caps bound over the last 5 sessions (blocked = skipped, trimmed = size cut); display only
    const caps = capBinds(skipped.map((o) => ({ day: PaperService.skipDay(o), symbol: o.symbol, statusReason: o.statusReason })), all, days, 5);
    // what those cap-skipped signals did afterwards (skip day open -> latest close); learning only, never a decision
    let trail = null;
    try {
      const sk = skipped.map((o) => ({ day: PaperService.skipDay(o), symbol: o.symbol, sleeve: o.strategyId, cap: capOfReason(o.statusReason) })).filter((o) => o.cap && caps.from && o.day >= caps.from);
      const syms = [...new Set(sk.map((o) => o.symbol))];
      const docs = this.dailyBars && syms.length ? await this.dailyBars.find({ symbol: { $in: syms } }, { symbol: 1, bars: { $slice: -15 } }).lean<any[]>() : [];
      trail = skipTrail(sk, new Map(docs.map((d) => [d.symbol, d.bars ?? []])), caps.from);
    } catch (e) { this.logger.warn(`skip trail: ${(e as Error).message}`); }
    const controls = [];
    for (const c of LADDER.filter((x) => x.kind === 'random_control')) {
      const s = await this.summary(c.id, true);
      controls.push({ retired: RETIRE_CONTROLS, id: c.id, name: c.name, short: c.short, leader: c.leader, equity: s.account?.equity ?? null, returnPct: s.account?.returnPct ?? null, open: s.open?.length ?? 0, closed: s.scorecard?.trades ?? 0, avgR: s.scorecard?.avgR ?? null });
    }
    let peak = 0, maxDD = 0;
    for (const c of curve) { peak = Math.max(peak, c.equity); maxDD = Math.max(maxDD, 1 - c.equity / peak); }
    return {
      ready: true,
      mode: TRADING_MODE,
      alloc: { key: allocKey(), ...A },
      startedOn: pf.startedOn,
      lastProcessedDate: pf.lastProcessedDate,
      intradayThrough: pf.sleeveD ?? {},
      session,
      startingEquity: pf.startingEquity,
      equity, cash: pf.cash, invested, cashPct: equity ? pf.cash / equity : 1,
      reserved: pending.reduce((a, o) => a + (o.reserved?.cost ?? 0), 0),
      returnPct: equity / pf.startingEquity - 1,
      today: base ? { since: base.date, change: equity - base.equity, changePct: base.equity ? equity / base.equity - 1 : 0 } : null,
      hwm: Math.max(pf.hwm, equity), drawdown: 1 - equity / Math.max(pf.hwm, equity), maxDrawdown: maxDD,
      openRisk, openRiskPct: equity ? openRisk / equity : 0,
      paused: !!pf.paused, pauseReason: pf.pauseReason ?? null,
      benchmarks: [bench(series?.spy, 'SPY'), bench(series?.qqq, 'QQQ')].filter(Boolean),
      // performance view (display only): S&P 500 / Nasdaq-100 closes on each equity-curve day
      benchCurve: { spy: benchOnDays(curve.map((c) => c.date), series?.spy), qqq: benchOnDays(curve.map((c) => c.date), series?.qqq) },
      sleeves, open, controlOpen, pending, skipped: skipped.slice(0, 100), skipReasons: skipAgg.map((x: any) => ({ reason: x._id, n: x.n })),
      closed: closedList, closedTotal: closedPos.length, vetoed: vetoList.map(slim), cancelled: cancelList.map(slim),
      orderCounts: { skipped: skipAgg.reduce((a: number, x: any) => a + x.n, 0), vetoed: nVetoed, cancelled: nCancelled },
      vetoReasons: vetoAgg.map((x: any) => ({ reason: x._id, n: x.n })), cancelReasons: cancelAgg.map((x: any) => ({ reason: x._id, n: x.n })),
      events, openCounts, capBinds: { ...caps, trail },
      activity: ledgerRecent.map((l) => ({ kind: l.kind === 'buy' ? 'entry' : 'exit', at: l.date, symbol: l.symbol, sleeve: l.sleeve, sleeveName: cfgOf(l.sleeve)?.short ?? l.sleeve, shares: l.shares, price: l.price, memo: l.memo })), equityCurve: curve.map((c) => ({ d: c.date, equity: c.equity })),
      controls, archived, migration: pf.migration ?? null,
    };
  }
}
