import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { ctParts, DayRead, isWeekdayCt, readDay, SBar, SESSION_PARAMS, stepLong, windows } from './core/session';
import { SESSION_ID, SESSION_V1, sizeSession } from './core/session-config';
import { WeightingService } from './weighting.service';
import { addHolding, allocKey, Book, bookEquity, drawdownCheck, PORTFOLIO_ACCOUNT, PORTFOLIO_ALLOC_V1, withPortfolioLock } from './core/portfolio';
import { managedResult, openManaged, ManagedState } from './core/position';
import { PaperService } from './paper.service';
import { atomic } from './jobs/atomic';
import { TRADING_MODE } from './lquid.config';

const TICK_MS = 5 * 60e3;
/** a signal found more than this long after its entry bar opened is recorded as missed (never filled at a stale open) */
const MAX_ENTRY_LAG_MS = 10 * 60e3;
const f2 = (x: number | null | undefined) => (x == null || !isFinite(x) ? 'n/a' : x.toFixed(2));

export interface SessionPassResult { status: 'ok' | 'idle' | 'skipped'; reason?: string; opened: string[]; closed: string[]; reads: Record<string, string> }

/**
 * session_model@1.0.0 (docs/SESSION-MODEL.md): paper only. Weekdays, every 5 minutes from 08:30 to 15:10 CT it reads
 * the free Yahoo 15-minute bars of ES=F and NQ=F, records the day's read (Asia range, London sweep, trigger) per
 * instrument in lq_session_days, opens a long paper position in the shared portfolio when the frozen rule fires, and
 * steps open positions through completed bars (stop, target, flat at 15:00 CT). Sizing and caps are the portfolio's
 * (5% per trade, 20% per strategy, ...). The mirror short is recorded as observed and never traded. Nothing random,
 * nothing fitted, no backtest in the decision.
 */
@Injectable()
export class SessionService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Session');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  /** overridable in tests */
  fetchBars: (symbol: string) => Promise<SBar[]> = (s) => fetch15m(s);

  constructor(
    @InjectModel('SessionDay') private readonly days: Model<any>,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('Ledger') private readonly ledger: Model<any>,
    @Optional() @Inject(WeightingService) private readonly weighting?: WeightingService,
  ) {}

  onModuleInit() {
    if (TRADING_MODE !== 'paper' || process.env.NODE_ENV === 'test' || process.env.LQUID_SCHEDULER === 'off' || process.env.LQUID_SESSION === 'off') return;
    this.timer = setInterval(() => this.pass().catch((e) => this.log.warn(`session: ${e.message}`)), TICK_MS);
    setTimeout(() => this.pass().catch((e) => this.log.warn(`session: ${e.message}`)), 45_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** One pass at `now` (epoch ms). Weekday window 08:30..15:10 CT, or any time an open session position needs closing. */
  async pass(now = Date.now()): Promise<SessionPassResult> {
    const out: SessionPassResult = { status: 'idle', opened: [], closed: [], reads: {} };
    if (this.running) return { ...out, status: 'skipped', reason: 'busy' };
    const P = ctParts(now);
    const mins = P.hour * 60 + P.minute;
    const inWindow = isWeekdayCt(P.date) && mins >= 8 * 60 + 30 && mins <= 15 * 60 + 10;
    const openPos = await this.positions.countDocuments({ account: PORTFOLIO_ACCOUNT, strategyId: SESSION_ID, status: 'open' });
    if (!inWindow && !openPos) return out;
    this.running = true;
    try {
      const bars = new Map<string, SBar[]>();
      for (const s of SESSION_PARAMS.instruments) {
        try { bars.set(s, await this.fetchBars(s)); } catch (e) { this.log.warn(`bars ${s}: ${(e as Error).message}`); }
      }
      if (!bars.size) return { ...out, status: 'skipped', reason: 'no bars (Yahoo error or rate limit)' };
      await withPortfolioLock(() => atomic(this.accounts.db, `session ${P.date} ${P.hm}`, () => this.step(now, P.date, inWindow, bars, out)));
      out.status = 'ok';
      return out;
    } finally {
      this.running = false;
    }
  }

  private async step(now: number, date: string, inWindow: boolean, bars: Map<string, SBar[]>, out: SessionPassResult) {
    const pf = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT });
    if (!pf) return;
    let cash: number = pf.cash;
    // 1) open session positions: step through completed bars; close at stop / target / flat; otherwise just re-mark
    const open: any[] = await this.positions.find({ account: PORTFOLIO_ACCOUNT, strategyId: SESSION_ID, status: 'open' });
    for (const pos of open) {
      const b = (bars.get(pos.symbol) ?? []).filter((x) => x.t + SESSION_PARAMS.barMs <= now);
      const st: ManagedState & { entryT: number; lastT?: number } = pos.state;
      if (!(st?.entryT > 0)) continue; // not written by this service: leave it alone
      const day = ctParts(st.entryT).date;
      const W = windows(day);
      let ex = stepLong({ entryT: st.entryT, stop: st.stop, target: st.target as number }, b, day, st.lastT ?? -1);
      const done = b.filter((x) => x.t >= st.entryT && x.t + SESSION_PARAMS.barMs <= W.flat);
      if (!ex && now >= W.flat + 30 * 60e3 && done.length) ex = { t: done[done.length - 1].t, price: done[done.length - 1].c * (1 - SESSION_PARAMS.costPerSide), reason: 'flat' }; // data missed the 14:45 bar: close at the last completed bar of that day
      if (ex) {
        const px = ex.price;
        const res = managedResult(st.entry, st.initialStop, st.sharesInitial, [{ shares: pos.shares, price: px }]);
        cash += pos.shares * px;
        Object.assign(pos, { status: 'closed', exitDate: day, exit: px, finalExit: px, exitReason: ex.reason === 'flat' ? 'flat 15:00 CT' : ex.reason, pnl: res.pnl, r: res.r, lastClose: px, mark: px, markAt: day, shares: st.sharesInitial });
        pos.state = { ...st, lastT: ex.t };
        pos.markModified?.('state');
        await pos.save();
        await this.ledger.create({ account: PORTFOLIO_ACCOUNT, sleeve: SESSION_ID, date: day, kind: 'sell', symbol: pos.symbol, shares: st.sharesInitial, price: px, amount: st.sharesInitial * px, cashAfter: cash, memo: `${SESSION_V1.short}: ${ex.reason === 'flat' ? 'flat at 15:00 CT' : ex.reason} (${res.r.toFixed(2)}R)`, at: new Date(ex.t + SESSION_PARAMS.barMs) });
        out.closed.push(`${pos.symbol} ${ex.reason} ${res.r.toFixed(2)}R`);
        this.log.log(`session ${day} SELL ${pos.shares} ${pos.symbol} @ ${f2(px)} (${ex.reason}, ${res.r.toFixed(2)}R)`);
      } else if (done.length) {
        const last = done[done.length - 1];
        pos.mark = last.c; pos.lastClose = last.c; pos.markAt = day;
        pos.state = { ...st, lastT: last.t };
        pos.markModified?.('state');
        await pos.save();
      }
    }
    if (cash !== pf.cash) { await this.accounts.updateOne({ name: PORTFOLIO_ACCOUNT }, { $set: { cash } }); pf.cash = cash; }

    // 2) today's read per instrument; open a long when the frozen rule has fired
    if (!inWindow) return;
    for (const sym of SESSION_PARAMS.instruments) {
      const b = bars.get(sym);
      if (!b) continue;
      const r = readDay(b, date, now);
      if (r.status === 'waiting') continue;
      out.reads[sym] = r.status;
      let doc: any = await this.days.findOne({ date, symbol: sym });
      if (doc?.decided) { continue; } // an entry decision was recorded for this instrument-day: final
      const base = { date, symbol: sym, status: r.status, note: r.note, side: r.side, sweep: r.sweep, asia: r.asia, london: r.london, reclaim: r.reclaim, triggerT: r.triggerT, entryT: r.entryT, entry: r.entry, stop: r.stop, target: r.target, rewardRisk: r.rewardRisk, readAt: new Date(now), version: SESSION_V1.version };
      if (r.status !== 'signal') { await this.days.updateOne({ date, symbol: sym }, { $set: base }, { upsert: true }); continue; }
      const decide = async (tradeNote: string, extra: Record<string, any> = {}) => this.days.updateOne({ date, symbol: sym }, { $set: { ...base, decided: true, traded: !!extra.positionId, tradeNote, ...extra } }, { upsert: true });
      if (r.side === 'short') { await decide('observed only: the paper portfolio is long-only, so the short side is not traded in v1'); continue; }
      if (now - r.entryT! > MAX_ENTRY_LAG_MS) { await decide('missed: found more than 10 minutes after the entry bar opened; no stale fill'); continue; }
      if (r.entryT! + SESSION_PARAMS.barMs > windows(date).flat) { await decide('not entered: after the last entry bar'); continue; }
      if (pf.paused) { await decide(`not entered: portfolio paused (${pf.pauseReason ?? 'drawdown rule'})`); continue; }
      const holdings = (await this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }).lean<any[]>()).map(PaperService.holdingOf);
      const resv = (await this.orders.find({ account: PORTFOLIO_ACCOUNT, status: 'pending', 'reserved.shares': { $gt: 0 } }).lean<any[]>()).map(PaperService.reservationOf).filter(Boolean) as any[];
      const book: Book = { equity: 0, cash, holdings: [...holdings, ...resv], paused: false };
      book.equity = bookEquity(cash, book.holdings);
      if (this.weighting) await this.weighting.ready(); // strategy_weighting@1.0.0 (docs/strategy-weighting.md)
      const wt = this.weighting?.record(SESSION_ID, sym);
      const sel = this.weighting?.selection(SESSION_ID, sym, r.rewardRisk); // strict pattern: recorded only, never gates or ranks
      const z = sizeSession(book, sym, r.entry!, r.stop!, wt?.mult);
      if (z.units <= 0) { await decide(`skipped: ${z.skip ?? 'no room'}`, { sizing: { equity: book.equity, binding: z.binding, limits: z.limits } }); continue; }
      const cost = z.units * r.entry!;
      const sizing = { equity: book.equity, binding: z.binding, limits: z.limits, dollars: z.dollars, alloc: allocKey(), ...(wt ? { weight: wt } : {}), ...(sel ? { selection: sel } : {}) };
      const plan = { stop: r.stop!, target: r.target!, atr: 0, partialFrac: 1, trailAtrMult: 0, timeStopBars: 999, maxBars: 999 };
      const st = { ...openManaged(r.entry!, z.units, plan), entryT: r.entryT!, lastT: r.entryT! - 1 };
      const eb = b.find((x) => x.t === r.entryT)!;
      const mark = eb.t + SESSION_PARAMS.barMs <= now ? eb.c : eb.o;
      cash -= cost;
      addHolding(book, { sleeve: SESSION_ID, symbol: sym, cost, value: cost, risk: z.units * Math.max(0, r.entry! - r.stop!), intraday: false }, false);
      const pos = await this.positions.create({ account: PORTFOLIO_ACCOUNT, symbol: sym, strategyId: SESSION_ID, strategyVersion: SESSION_V1.version, signalDate: date, entryDate: date, entry: r.entry, shares: z.units, state: st, lastClose: mark, mark, markAt: date, status: 'open', notes: [r.note, `stop ${f2(r.stop)} (London low) · target ${f2(r.target)} (Asia high) · ${f2(r.rewardRisk)}:1`], sizing, fillSource: 'session-15m' });
      await this.ledger.create({ account: PORTFOLIO_ACCOUNT, sleeve: SESSION_ID, date, kind: 'buy', symbol: sym, shares: z.units, price: r.entry, amount: -cost, cashAfter: cash, memo: `${SESSION_ID}@${SESSION_V1.version} entry at the ${ctParts(r.entryT!).hm} CT bar open; size set by ${z.binding}`, at: new Date(r.entryT!) });
      await this.accounts.updateOne({ name: PORTFOLIO_ACCOUNT }, { $set: { cash } });
      pf.cash = cash;
      await decide(`entered ${z.units} units at ${f2(r.entry)} (${z.binding})`, { positionId: String(pos._id), sizing });
      out.opened.push(`${sym} ${z.units} @ ${f2(r.entry)}`);
      this.log.log(`session ${date} BUY ${z.units} ${sym} @ ${f2(r.entry)} stop ${f2(r.stop)} target ${f2(r.target)} (${z.binding})`);
    }
  }

  /** Read-only view for the app: config, the latest days per instrument, counts and the sleeve's closed trades. */
  async summary(limit = 30) {
    const rows = await this.days.find({}).sort({ date: -1, symbol: 1 }).limit(limit * SESSION_PARAMS.instruments.length).lean<any[]>();
    const all = await this.days.find({}, { status: 1, side: 1, traded: 1, tradeNote: 1 }).lean<any[]>();
    const count = (f: (x: any) => boolean) => all.filter(f).length;
    return {
      id: SESSION_ID, version: SESSION_V1.version, instruments: SESSION_PARAMS.instruments, startedOn: '2026-12-09',
      sessionsCt: { asia: '18:00–01:00 CT (starts the evening before)', london: '01:00–08:30 CT', newYork: '08:30–15:00 CT', trigger: 'closes by 11:00 CT' },
      counts: {
        daysRead: all.length,
        setups: count((x) => x.status === 'signal'),
        longEntered: count((x) => x.traded),
        longSkipped: count((x) => x.status === 'signal' && x.side === 'long' && !x.traded),
        shortObserved: count((x) => x.status === 'signal' && x.side === 'short'),
        noSetup: count((x) => x.status !== 'signal'),
      },
      days: rows,
    };
  }
}

/** Yahoo 15-minute bars (about 5 days, with pre / post and the futures overnight session). A forming bar is returned too: callers use only completed bars. */
export async function fetch15m(symbol: string): Promise<SBar[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=15m&includePrePost=true`;
  const res = await axios.get(url, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
  const r = res.data?.chart?.result?.[0];
  const t: number[] = r?.timestamp ?? [];
  const q = r?.indicators?.quote?.[0];
  const out: SBar[] = [];
  t.forEach((ts, i) => {
    const o = q?.open?.[i], h = q?.high?.[i], l = q?.low?.[i], c = q?.close?.[i];
    if ([o, h, l, c].every((x) => typeof x === 'number' && isFinite(x))) out.push({ t: ts * 1000, o, h, l, c });
  });
  if (!out.length) throw new Error(`no 15m bars for ${symbol}`);
  return out;
}
