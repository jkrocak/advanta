import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { dailyOf, waveExitAt } from './core/cipher';
import { exitSignalAt, signalAt, SignalContext, StrategyConfig, strategyKey } from './core/strategies';
import { NewsService } from './news.service';
import { closeUtc } from './core/news';
import { managedResult, ManagedState, openManaged, openPosition, PositionState, stepManaged, stepPosition } from './core/position';
import { scorecard } from './core/scorecard';
import { AnalysisService } from './analysis.service';
import { PhaseService } from './phase.service';
import { BreadthRow, contextSnapshot, marketSnapshot, stockSnapshot } from './core/context-snapshot';
import { phaseModel } from './core/phase-model';
import { LADDER, LadderConfig, ladderKey } from './core/ladder-config';
import { accountFor, COST_PER_SIDE, eligibleFrom, STRATEGIES, TRADING_MODE, UNIVERSE } from './lquid.config';

type Ctxs = Map<string, SignalContext>;

/**
 * Internal paper broker (forward test), one sub-account per strategy with
 * identical starting capital and risk rails. Signals are decided after a
 * close and filled at the next session's open; exits are checked against
 * each completed daily bar; nothing fills without that day's bar.
 * Never sends orders anywhere: TRADING_MODE is paper and live is not built.
 */
const LIST_LIMIT = 500;

@Injectable()
export class PaperService {
  constructor(
    private readonly analysis: AnalysisService,
    private readonly news: NewsService,
    private readonly phase: PhaseService,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('Ledger') private readonly ledger: Model<any>,
    @InjectModel('EquitySnapshot') private readonly equity: Model<any>,
  ) {
    if (TRADING_MODE !== 'paper') throw new Error('only paper trading is supported');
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
    return STRATEGIES.find((s) => s.id === id) || null;
  }

  /** Daily strategy or ladder (1h / 4h) account config by id. */
  anyConfig(id: string): { cfg: StrategyConfig | LadderConfig; ladder: boolean; key: string; account: string } | null {
    const d = this.strategy(id);
    if (d) return { cfg: d, ladder: false, key: strategyKey(d), account: accountFor(d) };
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

  /** Advance every strategy's sub-account through every completed session not yet processed. */
  async processAll(expectedDate?: string) {
    const { ctxs, mkt } = await this.buildContexts();
    this.mktSnaps.clear();
    this.series = null;
    const out: Record<string, any> = {};
    for (const cfg of STRATEGIES) out[cfg.id] = await this.processThroughLatest(cfg, ctxs, mkt, expectedDate);
    return out;
  }

  private async processThroughLatest(cfg: StrategyConfig, ctxs: Ctxs, mkt: any, expectedDate?: string) {
    if (!mkt.summary) throw new Error('no market bars');
    const latest: string = mkt.summary.date;
    const account = accountFor(cfg);
    const acct = await this.accounts.findOne({ name: account }).lean<any>();
    if (!acct && expectedDate && latest !== expectedDate) {
      return { processed: [], latest, log: [`not opening ${account} on stale data (latest ${latest}, expected ${expectedDate})`] };
    }
    if (!acct) {
      const eq = cfg.risk.startingEquity;
      await this.accounts.create({ name: account, strategyId: cfg.id, strategyVersion: cfg.version, strategyConfig: cfg, startingEquity: eq, cash: eq, hwm: eq, rules: cfg.risk, startedOn: latest, lastProcessedDate: latest });
      await this.ledger.create({ account, date: latest, kind: 'deposit', amount: eq, cashAfter: eq, memo: `paper account opened; strategy ${strategyKey(cfg)}` });
      await this.equity.updateOne({ account, date: latest }, { $set: { equity: eq, cash: eq, positionsValue: 0, hwm: eq } }, { upsert: true });
      const log = [`${account} opened ${latest} with $${eq}`, ...(await this.generateSignals(cfg, latest, ctxs))];
      return { processed: [], latest, log };
    }
    const dates = mkt.bars.map((b: any) => b.d).filter((d: string) => d > acct.lastProcessedDate && d <= latest);
    const log: string[] = [];
    for (const d of dates) log.push(...(await this.processDay(cfg, d, ctxs)));
    return { processed: dates, latest, log };
  }

  private async processDay(cfg: StrategyConfig, d: string, ctxs: Ctxs) {
    const account = accountFor(cfg);
    const acct = await this.accounts.findOne({ name: account });
    const log: string[] = [];
    let cash: number = acct.cash;
    const open = await this.positions.find({ account, status: 'open' });
    const markValue = () => open.filter((x) => x.status === 'open').reduce((a, x) => a + x.shares * x.lastClose, 0);
    const startEquity = cash + markValue();
    const barOf = (s: string) => {
      const ctx = ctxs.get(s);
      const i = ctx?.idx.get(d);
      return ctx && i != null ? { bar: ctx.bars[i], sig: exitSignalAt(ctx, i, cfg), ctx, i } : null;
    };
    const closePos = async (pos: any, raw: number, reason: string) => {
      const px = raw * (1 - COST_PER_SIDE);
      const st: PositionState = pos.state;
      cash += pos.shares * px;
      if ((st as ManagedState).managed) {
        const ms = st as ManagedState;
        const fills = [...(pos.partials ?? []).map((p: any) => ({ shares: p.shares, price: p.price })), { shares: pos.shares, price: px }];
        const res = managedResult(ms.entry, ms.initialStop, ms.sharesInitial, fills);
        const avgExit = fills.reduce((a, f) => a + f.shares * f.price, 0) / ms.sharesInitial;
        Object.assign(pos, { status: 'closed', exitDate: d, exit: avgExit, finalExit: px, exitReason: reason, pnl: res.pnl, r: res.r, lastClose: px, shares: ms.sharesInitial });
        await this.ledger.create({ account, date: d, kind: 'sell', symbol: pos.symbol, shares: fills[fills.length - 1].shares, price: px, amount: fills[fills.length - 1].shares * px, cashAfter: cash, memo: reason });
        log.push(`${account} ${d} SELL ${fills[fills.length - 1].shares} ${pos.symbol} @ ${px.toFixed(2)} (${reason}; trade ${pos.r.toFixed(2)}R)`);
        return;
      }
      Object.assign(pos, { status: 'closed', exitDate: d, exit: px, exitReason: reason, pnl: pos.shares * (px - pos.entry), r: (px - pos.entry) / (st.entry * cfg.exit.stopLossPct), lastClose: px });
      await this.ledger.create({ account, date: d, kind: 'sell', symbol: pos.symbol, shares: pos.shares, price: px, amount: pos.shares * px, cashAfter: cash, memo: reason });
      log.push(`${account} ${d} SELL ${pos.shares} ${pos.symbol} @ ${px.toFixed(2)} (${reason}, ${pos.r.toFixed(2)}R)`);
    };
    /** Managed positions: apply this bar's events (partial at the target, then possibly a full exit). */
    const stepManagedPos = async (pos: any, x: NonNullable<ReturnType<typeof barOf>>, isEntryBar: boolean) => {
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
          await this.ledger.create({ account, date: d, kind: 'sell', symbol: pos.symbol, shares: e.shares, price: px, amount: e.shares * px, cashAfter: cash, memo: 'target (partial)' });
          log.push(`${account} ${d} SELL ${e.shares} ${pos.symbol} @ ${px.toFixed(2)} (partial at target; stop on the rest → ${st.stop.toFixed(2)})`);
        } else {
          await closePos(pos, e.price, e.reason);
          exit = { reason: e.reason };
        }
      }
      return exit;
    };

    // 1) open positions vs this session's bar
    for (const pos of open) {
      const x = barOf(pos.symbol);
      if (!x) {
        log.push(`${account} ${d} ${pos.symbol}: no bar for this session; not evaluated`);
        continue;
      }
      if (pos.state?.managed) {
        const ex = await stepManagedPos(pos, x, false);
        if (ex) {
          pos.exitNews = await this.newsSnap(pos.symbol, x.ctx, x.i, d);
          pos.exitContext = await this.ctxSnap(x.ctx, x.i, d, ctxs, { event: 'exit', reason: ex.reason });
        } else pos.lastClose = x.bar.c;
        await pos.save();
        continue;
      }
      const st: PositionState = { ...pos.state };
      const ex = stepPosition(st, x.bar, x.sig, cfg.exit, false);
      pos.state = st;
      pos.markModified('state');
      if (ex) {
        await closePos(pos, ex.price, ex.reason);
        pos.exitNews = await this.newsSnap(pos.symbol, x.ctx, x.i, d);
        pos.exitContext = await this.ctxSnap(x.ctx, x.i, d, ctxs, { event: 'exit', reason: ex.reason });
      } else pos.lastClose = x.bar.c;
      await pos.save();
    }

    // 2) pending entries fill at this session's open
    const pending = await this.orders.find({ account, status: 'pending', side: 'buy' }).sort({ score: -1 });
    for (const o of pending) {
      const x = barOf(o.symbol);
      const cancel = async (why: string) => {
        Object.assign(o, { status: 'cancelled', statusReason: why });
        await o.save();
        log.push(`${account} ${d} skip ${o.symbol}: ${why}`);
      };
      if (!x) { await cancel('no bar for this session (stale data)'); continue; }
      if (acct.paused) { await cancel('account paused (drawdown rule)'); continue; }
      if (open.some((q) => q.status === 'open' && q.symbol === o.symbol)) { await cancel('already holding'); continue; }
      if (o.maxEntry != null && x.bar.o > o.maxEntry) { await cancel(`opened ${x.bar.o.toFixed(2)}, above buy zone ${o.maxEntry.toFixed(2)}`); continue; }
      const entry = x.bar.o * (1 + COST_PER_SIDE);
      const managed = cfg.exit.managed;
      if (managed && !(o.plan?.stop > 0)) { await cancel('signal has no stop plan'); continue; }
      // cipher v1.1: the support stop is capped by the 8% rail measured from the actual fill
      const planStop = managed ? (cfg.exit.waveExitLevel != null ? Math.max(o.plan.stop, entry * (1 - cfg.exit.stopLossPct)) : o.plan.stop) : NaN;
      if (managed && x.bar.o <= planStop) { await cancel(`opened ${x.bar.o.toFixed(2)}, at or below the stop ${planStop.toFixed(2)}`); continue; }
      const st: PositionState = managed ? openManaged(entry, 0, { stop: planStop, target: o.plan.target ?? null, atr: o.plan.atr, ...managed }) : openPosition(entry, cfg.exit);
      const riskPerShare = entry - st.stop;
      let shares = Math.floor((startEquity * cfg.risk.riskPerTrade) / riskPerShare);
      shares = Math.min(shares, Math.floor((startEquity * cfg.risk.maxPositionPct) / entry));
      shares = Math.min(shares, Math.floor((cash - startEquity * cfg.risk.minCashReserve) / entry));
      if (shares < 1) { await cancel('no capacity under risk/cash rules'); continue; }
      if ((st as ManagedState).managed) Object.assign(st, { sharesInitial: shares, sharesOpen: shares });
      cash -= shares * entry;
      await this.ledger.create({ account, date: d, kind: 'buy', symbol: o.symbol, shares, price: entry, amount: -shares * entry, cashAfter: cash, memo: `${strategyKey(cfg)} entry` });
      log.push(`${account} ${d} BUY ${shares} ${o.symbol} @ ${entry.toFixed(2)} stop ${st.stop.toFixed(2)}${st.target ? ` target ${st.target.toFixed(2)}${managed ? ' (partial)' : ''}` : ''}`);
      Object.assign(o, { status: 'filled', fillDate: d, fillPrice: entry, shares });
      await o.save();
      const fillContext = await this.ctxSnap(x.ctx, x.i, d, ctxs, { event: 'fill' });
      const pos = new this.positions({ account, symbol: o.symbol, strategyId: cfg.id, strategyVersion: cfg.version, signalDate: o.signalDate, entryDate: d, entry, shares, state: st, lastClose: x.bar.c, status: 'open', notes: o.notes, news: o.news, context: o.context, fillContext });
      if ((st as ManagedState).managed) {
        const ex = await stepManagedPos(pos, x, true);
        if (ex) pos.exitContext = { ...fillContext, event: 'exit', reason: ex.reason };
      } else {
        const ex = stepPosition(st, x.bar, x.sig, cfg.exit, true);
        pos.state = st;
        if (ex) {
          await closePos(pos, ex.price, ex.reason);
          pos.exitContext = { ...fillContext, event: 'exit', reason: ex.reason };
        }
      }
      await pos.save();
      open.push(pos);
    }

    // 3) mark to market + drawdown pause
    const equity = cash + markValue();
    const hwm = Math.max(acct.hwm, equity);
    Object.assign(acct, { cash, hwm, lastProcessedDate: d });
    if (!acct.paused && equity < hwm * (1 - cfg.risk.drawdownPause)) {
      acct.paused = true;
      acct.pauseReason = `equity ${equity.toFixed(0)} is more than ${(cfg.risk.drawdownPause * 100).toFixed(0)}% below the high-water mark ${hwm.toFixed(0)} on ${d}; new entries paused until reviewed`;
      await this.ledger.create({ account, date: d, kind: 'note', memo: acct.pauseReason, cashAfter: cash });
      log.push(acct.pauseReason);
    }
    await acct.save();
    await this.equity.updateOne({ account, date: d }, { $set: { equity, cash, positionsValue: equity - cash, hwm } }, { upsert: true });

    // 4) signals for the next open
    log.push(...(await this.generateSignals(cfg, d, ctxs)));
    return log;
  }

  private async generateSignals(cfg: StrategyConfig, d: string, ctxs: Ctxs) {
    const account = accountFor(cfg);
    const acct = await this.accounts.findOne({ name: account }).lean<any>();
    if (acct?.paused) return [`${account} ${d}: paused, no new signals`];
    const log: string[] = [];
    const held = new Set((await this.positions.find({ account, status: 'open' }, { symbol: 1 }).lean<any[]>()).map((x) => x.symbol));
    const pend = new Set((await this.orders.find({ account, status: 'pending' }, { symbol: 1 }).lean<any[]>()).map((x) => x.symbol));
    for (const [s, ctx] of ctxs) {
      const i = ctx.idx.get(d);
      if (i == null || held.has(s) || pend.has(s)) continue;
      if (d < eligibleFrom(s)) continue; // universe_v1 additions: signals only from their effective session, never retroactive
      const sig = signalAt(ctx, i, cfg);
      if (!sig) continue;
      const news = await this.newsSnap(s, ctx, i, d);
      const context = await this.ctxSnap(ctx, i, d, ctxs, { event: 'signal' });
      const base = { account, symbol: s, side: 'buy', strategyId: cfg.id, strategyVersion: cfg.version, signalDate: d, refPrice: sig.refPrice, pivot: sig.pivot, maxEntry: sig.maxEntry, score: sig.score, notes: sig.notes, news, context, plan: sig.plan ?? null };
      if (cfg.kind === 'pead') {
        // news_v1: PEAD entries are not filtered; only record whether news confirms
        await this.orders.create({ ...base, status: 'pending', notes: [...sig.notes, `news ${news ? (news.positiveConfirm ? 'confirms (positive, no bad category)' : 'does not confirm') : 'unavailable'}`] });
      } else if (news?.veto) {
        await this.orders.create({ ...base, status: 'vetoed', statusReason: `news veto: ${news.vetoReason}` });
        log.push(`${account} ${d} VETO ${s}: ${news.vetoReason}`);
        continue;
      } else {
        await this.orders.create({ ...base, status: 'pending', notes: news ? [...sig.notes, `news: ${news.vetoReason}`] : [...sig.notes, 'news: unavailable'] });
      }
      log.push(`${account} ${d} SIGNAL ${s} close ${sig.refPrice.toFixed(2)}${sig.maxEntry != null ? ` → buy next open if ≤ ${sig.maxEntry.toFixed(2)}` : ' → buy next open'}`);
    }
    return log;
  }

  async resume(id: string) {
    const x = this.anyConfig(id);
    if (!x) return null;
    const account = x.account;
    await this.accounts.updateOne({ name: account }, { $set: { paused: false, pauseReason: null } });
    await this.ledger.create({ account, date: new Date().toISOString().slice(0, 10), kind: 'note', memo: 'drawdown pause cleared by user' });
    return this.summary(id);
  }

  /** Side-by-side, live results only. */
  async compare() {
    const rows = [];
    for (const cfg of [...STRATEGIES, ...LADDER]) {
      const s = await this.summary(cfg.id, true);
      rows.push({
        id: cfg.id,
        rung: (cfg as LadderConfig).rung ?? 'daily',
        key: (cfg as LadderConfig).rung ? ladderKey(cfg as LadderConfig) : strategyKey(cfg as StrategyConfig),
        name: cfg.name,
        short: cfg.short,
        startedOn: s.account?.startedOn ?? null,
        equity: s.account?.equity ?? null,
        returnPct: s.account?.returnPct ?? null,
        maxDrawdown: s.account?.maxDrawdown ?? null,
        paused: s.account?.paused ?? false,
        open: s.open?.length ?? 0,
        pending: s.pending?.length ?? 0,
        pendingOrders: s.pending ?? [],
        openSymbols: (s.open ?? []).map((x: any) => x.symbol),
        scorecard: s.scorecard ?? null,
      });
    }
    return rows;
  }

  /**
   * Combined exposure across every paper account (daily and ladder), record only: the ladder's portfolio caps
   * (15% per stock across rungs, 4% total open risk) are reported here against the combined equity.
   */
  async exposure() {
    const [accts, open] = await Promise.all([this.accounts.find({}).lean<any[]>(), this.positions.find({ status: 'open' }).lean<any[]>()]);
    const eqByAcct = new Map<string, number>();
    for (const a of accts) eqByAcct.set(a.name, a.cash + open.filter((p) => p.account === a.name).reduce((s, p) => s + p.shares * p.lastClose, 0));
    const total = [...eqByAcct.values()].reduce((s, x) => s + x, 0);
    const bySym = new Map<string, { symbol: string; value: number; risk: number; accounts: { account: string; shares: number; value: number; risk: number }[] }>();
    for (const p of open) {
      const v = p.shares * p.lastClose, r = p.shares * Math.max(0, p.entry - (p.state?.stop ?? p.entry));
      const row = bySym.get(p.symbol) ?? { symbol: p.symbol, value: 0, risk: 0, accounts: [] };
      row.value += v;
      row.risk += r;
      row.accounts.push({ account: p.account, shares: p.shares, value: v, risk: r });
      bySym.set(p.symbol, row);
    }
    const rows = [...bySym.values()].map((r) => ({ ...r, pctOfCombined: total ? r.value / total : 0, overCap: total ? r.value / total > 0.15 : false })).sort((a, b) => b.value - a.value);
    const openRisk = rows.reduce((s, r) => s + r.risk, 0);
    return {
      accounts: accts.length,
      combinedEquity: total,
      invested: rows.reduce((s, r) => s + r.value, 0),
      openRisk,
      openRiskPct: total ? openRisk / total : 0,
      limits: { perStockPct: 0.15, totalOpenRiskPct: 0.04, note: 'record only: each account enforces its own caps; these combined limits are reported, not enforced' },
      rows,
    };
  }

  /** Buys blocked by the news veto for one signal date, across all accounts. */
  vetoedOn(signalDate: string) {
    return this.orders.countDocuments({ status: 'vetoed', signalDate });
  }

  async summary(id: string, light = false): Promise<any> {
    const x = this.anyConfig(id);
    if (!x) return null;
    const cfg: any = x.cfg;
    const account = x.account;
    const strategy = { ...cfg, key: x.key, rung: x.ladder ? cfg.rung : 'daily' };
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
      account: { ...acct, strategyConfig: undefined, equity, positionsValue, returnPct: equity / acct.startingEquity - 1, drawdown: 1 - equity / Math.max(acct.hwm, equity), maxDrawdown: maxDD },
      scorecard: scorecard(closed.map((c) => ({ r: c.r, exitDate: c.exitDate }))),
      open: openPos.map((x) => ({ ...x, stop: x.state?.stop, target: x.state?.partialDone ? null : x.state?.target, barsHeld: x.state?.barsHeld, unrealized: x.shares * (x.lastClose - x.entry) + (x.partials ?? []).reduce((a: number, p: any) => a + p.shares * (p.price - x.entry), 0), openR: x.state?.managed ? managedResult(x.entry, x.state.initialStop, x.state.sharesInitial, [...(x.partials ?? []), { shares: x.shares, price: x.lastClose }]).r : (x.lastClose - x.entry) / (x.entry * cfg.exit.stopLossPct) })),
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
}
