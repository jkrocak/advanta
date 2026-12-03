import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { signalAt, SignalContext, strategyKey } from './core/strategies';
import { openPosition, PositionState, stepPosition } from './core/position';
import { scorecard } from './core/scorecard';
import { AnalysisService } from './analysis.service';
import { ACTIVE_STRATEGY, COST_PER_SIDE, TRADING_MODE, UNIVERSE } from './lquid.config';

const ACCOUNT = 'default';
type Ctxs = Map<string, { ctx: SignalContext; idx: Map<string, number> }>;

/**
 * Internal paper broker (forward test). Signals are decided after a close
 * and filled at the next session's open; stops/targets are checked against
 * each completed daily bar; nothing fills without that day's bar.
 * Never sends orders anywhere: TRADING_MODE is paper and live is not built.
 */
@Injectable()
export class PaperService {
  constructor(
    private readonly analysis: AnalysisService,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('Ledger') private readonly ledger: Model<any>,
    @InjectModel('EquitySnapshot') private readonly equity: Model<any>,
  ) {
    if (TRADING_MODE !== 'paper') throw new Error('only paper trading is supported');
  }

  account() {
    return this.accounts.findOne({ name: ACCOUNT }).lean<any>();
  }

  /** Advance through every completed session not yet processed. */
  async processThroughLatest(expectedDate?: string) {
    const mkt = await this.analysis.market();
    if (!mkt.summary) throw new Error('no market bars');
    const latest = mkt.summary.date;
    const ctxs: Ctxs = new Map();
    for (const s of UNIVERSE) {
      const ctx = await this.analysis.context(s, mkt);
      if (ctx) ctxs.set(s, { ctx, idx: new Map(ctx.bars.map((b, i) => [b.d, i])) });
    }
    const acct = await this.account();
    const cfg = ACTIVE_STRATEGY;
    if (!acct && expectedDate && latest !== expectedDate) {
      return { processed: [], latest, log: [`not opening the paper account on stale data (latest ${latest}, expected ${expectedDate})`] };
    }
    if (!acct) {
      const eq = cfg.risk.startingEquity;
      await this.accounts.create({ name: ACCOUNT, strategyId: cfg.id, strategyVersion: cfg.version, strategyConfig: cfg, startingEquity: eq, cash: eq, hwm: eq, rules: cfg.risk, startedOn: latest, lastProcessedDate: latest });
      await this.ledger.create({ account: ACCOUNT, date: latest, kind: 'deposit', amount: eq, cashAfter: eq, memo: `paper account opened; strategy ${strategyKey(cfg)}` });
      await this.equity.updateOne({ account: ACCOUNT, date: latest }, { $set: { equity: eq, cash: eq, positionsValue: 0, hwm: eq } }, { upsert: true });
      const log = [`account opened ${latest} with $${eq}`, ...(await this.generateSignals(latest, ctxs))];
      return { processed: [], latest, log };
    }
    const dates = mkt.bars.map((b) => b.d).filter((d) => d > acct.lastProcessedDate && d <= latest);
    const log: string[] = [];
    for (const d of dates) log.push(...(await this.processDay(d, ctxs)));
    return { processed: dates, latest, log };
  }

  private async processDay(d: string, ctxs: Ctxs) {
    const cfg = ACTIVE_STRATEGY;
    const acct = await this.accounts.findOne({ name: ACCOUNT });
    const log: string[] = [];
    let cash: number = acct.cash;
    const open = await this.positions.find({ account: ACCOUNT, status: 'open' });
    const markValue = () => open.filter((x) => x.status === 'open').reduce((a, x) => a + x.shares * x.lastClose, 0);
    const startEquity = cash + markValue();
    const barOf = (s: string) => {
      const e = ctxs.get(s);
      const i = e?.idx.get(d);
      return e && i != null ? e.ctx.bars[i] : null;
    };
    const closePos = async (pos: any, raw: number, reason: string) => {
      const px = raw * (1 - COST_PER_SIDE);
      const st: PositionState = pos.state;
      const initialRisk = st.entry * cfg.rules.stopLossPct;
      cash += pos.shares * px;
      Object.assign(pos, { status: 'closed', exitDate: d, exit: px, exitReason: reason, pnl: pos.shares * (px - pos.entry), r: (px - pos.entry) / initialRisk, lastClose: px });
      await this.ledger.create({ account: ACCOUNT, date: d, kind: 'sell', symbol: pos.symbol, shares: pos.shares, price: px, amount: pos.shares * px, cashAfter: cash, memo: reason });
      log.push(`${d} SELL ${pos.shares} ${pos.symbol} @ ${px.toFixed(2)} (${reason}, ${pos.r.toFixed(2)}R)`);
    };

    // 1) open positions vs this session's bar
    for (const pos of open) {
      const bar = barOf(pos.symbol);
      if (!bar) {
        log.push(`${d} ${pos.symbol}: no bar for this session; not evaluated`);
        continue;
      }
      const ex = stepPosition(pos.state, bar);
      if (ex) await closePos(pos, ex.price, ex.reason);
      else pos.lastClose = bar.c;
      await pos.save();
    }

    // 2) pending entries fill at this session's open
    const pending = await this.orders.find({ account: ACCOUNT, status: 'pending', side: 'buy' }).sort({ score: -1 });
    for (const o of pending) {
      const bar = barOf(o.symbol);
      const cancel = async (why: string) => {
        Object.assign(o, { status: 'cancelled', statusReason: why });
        await o.save();
        log.push(`${d} skip ${o.symbol}: ${why}`);
      };
      if (!bar) { await cancel('no bar for this session (stale data)'); continue; }
      if (acct.paused) { await cancel('account paused (drawdown rule)'); continue; }
      if (open.some((q) => q.status === 'open' && q.symbol === o.symbol)) { await cancel('already holding'); continue; }
      if (bar.o > o.maxEntry) { await cancel(`opened ${bar.o.toFixed(2)}, above buy zone ${o.maxEntry.toFixed(2)}`); continue; }
      const entry = bar.o * (1 + COST_PER_SIDE);
      const st = openPosition(entry, cfg.rules.stopLossPct, cfg.rules.profitTargetPct);
      const riskPerShare = entry - st.stop;
      let shares = Math.floor((startEquity * cfg.risk.riskPerTrade) / riskPerShare);
      shares = Math.min(shares, Math.floor((startEquity * cfg.risk.maxPositionPct) / entry));
      shares = Math.min(shares, Math.floor((cash - startEquity * cfg.risk.minCashReserve) / entry));
      if (shares < 1) { await cancel('no capacity under risk/cash rules'); continue; }
      cash -= shares * entry;
      await this.ledger.create({ account: ACCOUNT, date: d, kind: 'buy', symbol: o.symbol, shares, price: entry, amount: -shares * entry, cashAfter: cash, memo: `${strategyKey(cfg)} entry` });
      log.push(`${d} BUY ${shares} ${o.symbol} @ ${entry.toFixed(2)} stop ${st.stop.toFixed(2)} target ${st.target.toFixed(2)}`);
      Object.assign(o, { status: 'filled', fillDate: d, fillPrice: entry, shares });
      await o.save();
      const pos = new this.positions({ account: ACCOUNT, symbol: o.symbol, strategyId: cfg.id, strategyVersion: cfg.version, signalDate: o.signalDate, entryDate: d, entry, shares, state: st, lastClose: bar.c, status: 'open', notes: o.notes });
      const ex = stepPosition(st, bar); // same-day stop/target
      if (ex) await closePos(pos, ex.price, ex.reason);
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
      await this.ledger.create({ account: ACCOUNT, date: d, kind: 'note', memo: acct.pauseReason, cashAfter: cash });
      log.push(acct.pauseReason);
    }
    await acct.save();
    await this.equity.updateOne({ account: ACCOUNT, date: d }, { $set: { equity, cash, positionsValue: equity - cash, hwm } }, { upsert: true });

    // 4) signals for the next open
    log.push(...(await this.generateSignals(d, ctxs)));
    return log;
  }

  private async generateSignals(d: string, ctxs: Ctxs) {
    const acct = await this.account();
    if (acct?.paused) return [`${d}: paused, no new signals`];
    const cfg = ACTIVE_STRATEGY;
    const log: string[] = [];
    const held = new Set((await this.positions.find({ account: ACCOUNT, status: 'open' }, { symbol: 1 }).lean<any[]>()).map((x) => x.symbol));
    const pend = new Set((await this.orders.find({ account: ACCOUNT, status: 'pending' }, { symbol: 1 }).lean<any[]>()).map((x) => x.symbol));
    for (const [s, { ctx, idx }] of ctxs) {
      const i = idx.get(d);
      if (i == null || held.has(s) || pend.has(s)) continue;
      const sig = signalAt(ctx, i, cfg);
      if (!sig) continue;
      await this.orders.create({ account: ACCOUNT, symbol: s, side: 'buy', strategyId: cfg.id, strategyVersion: cfg.version, signalDate: d, refPrice: sig.refPrice, pivot: sig.pivot, maxEntry: sig.maxEntry, score: sig.score, notes: sig.notes, status: 'pending' });
      log.push(`${d} SIGNAL ${s} close ${sig.refPrice.toFixed(2)} pivot ${sig.pivot.toFixed(2)} → buy next open if ≤ ${sig.maxEntry.toFixed(2)}`);
    }
    return log;
  }

  async resume() {
    await this.accounts.updateOne({ name: ACCOUNT }, { $set: { paused: false, pauseReason: null } });
    await this.ledger.create({ account: ACCOUNT, date: new Date().toISOString().slice(0, 10), kind: 'note', memo: 'drawdown pause cleared by user' });
    return this.summary();
  }

  async summary() {
    const acct = await this.account();
    if (!acct) return { mode: TRADING_MODE, account: null };
    const [openPos, closed, pending, recentOrders, curve, ledger] = await Promise.all([
      this.positions.find({ account: ACCOUNT, status: 'open' }).lean<any[]>(),
      this.positions.find({ account: ACCOUNT, status: 'closed' }).sort({ exitDate: -1 }).lean<any[]>(),
      this.orders.find({ account: ACCOUNT, status: 'pending' }).lean<any[]>(),
      this.orders.find({ account: ACCOUNT, status: { $ne: 'pending' } }).sort({ updatedAt: -1 }).limit(20).lean<any[]>(),
      this.equity.find({ account: ACCOUNT }).sort({ date: 1 }).lean<any[]>(),
      this.ledger.find({ account: ACCOUNT }).sort({ at: -1 }).limit(50).lean<any[]>(),
    ]);
    const positionsValue = openPos.reduce((a, x) => a + x.shares * x.lastClose, 0);
    const equity = acct.cash + positionsValue;
    let peak = 0, maxDD = 0;
    for (const c of curve) {
      peak = Math.max(peak, c.equity);
      maxDD = Math.max(maxDD, 1 - c.equity / peak);
    }
    const byVersion: Record<string, any> = {};
    for (const v of [...new Set(closed.map((c) => `${c.strategyId}@${c.strategyVersion}`))]) {
      byVersion[v] = scorecard(closed.filter((c) => `${c.strategyId}@${c.strategyVersion}` === v));
    }
    return {
      mode: TRADING_MODE,
      strategy: ACTIVE_STRATEGY,
      account: { ...acct, equity, positionsValue, returnPct: equity / acct.startingEquity - 1, drawdown: 1 - equity / Math.max(acct.hwm, equity), maxDrawdown: maxDD },
      scorecard: { ...scorecard(closed), byVersion },
      open: openPos.map((x) => ({ ...x, stop: x.state?.stop, target: x.state?.target, unrealized: x.shares * (x.lastClose - x.entry), openR: (x.lastClose - x.entry) / (x.entry * ACTIVE_STRATEGY.rules.stopLossPct) })),
      closed: closed.slice(0, 100),
      pending,
      recentOrders,
      equityCurve: curve.map((c) => ({ d: c.date, equity: c.equity })),
      ledger,
    };
  }
}
